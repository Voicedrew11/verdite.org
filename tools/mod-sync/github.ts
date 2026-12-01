// What the mod sync asks GitHub, as the Verdite Mods app: which repos it is
// installed on, and each repo's files and releases. Only what the sync uses.

import { createSign } from "node:crypto";

const API = "https://api.github.com";

export interface Repo {
  full_name: string;
  owner: string;
  private: boolean;
  archived: boolean;
  default_branch: string;
}

export interface ReleaseAsset {
  id: number;
  name: string;
  url: string;
  size_bytes: number;
  updated_at: string;
  /** Hex, from GitHub's "sha256:..." digest; "" for older uploads without one. */
  sha256: string;
}

export interface Release {
  tag: string;
  published: string;
  page: string;
  assets: ReleaseAsset[];
}

/** A GitHub client with one token. */
export class GitHub {
  readonly #token: string;

  constructor(token: string) {
    this.#token = token;
  }

  async json(path: string, init: RequestInit = {}): Promise<unknown> {
    const res = await fetch(`${API}${path}`, { ...init, headers: { ...this.#headers(), ...init.headers } });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
    return res.json();
  }

  /** A file's text at a commit, or null when there is no such file. */
  async fileText(repo: string, path: string, ref: string, maxBytes: number): Promise<string | null> {
    const res = await fetch(`${API}/repos/${repo}/contents/${encodePath(path)}?ref=${ref}`, {
      headers: { ...this.#headers(), Accept: "application/vnd.github.raw+json" },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${repo}/${path}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error(`${path} is larger than ${maxBytes} bytes`);
    return new TextDecoder().decode(bytes);
  }

  /** A file's size at a commit, or null when there is no such file. */
  async fileSize(repo: string, path: string, ref: string): Promise<number | null> {
    const res = await fetch(`${API}/repos/${repo}/contents/${encodePath(path)}?ref=${ref}`, { headers: this.#headers() });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${repo}/${path}`);
    const json = (await res.json()) as { type?: string; size?: number };
    return json.type === "file" ? Number(json.size) || 0 : null;
  }

  /**
   * A GET that sends the ETag from last time: "same" when nothing changed.
   * GitHub doesn't count such answers against the rate limit, so an unchanged
   * repo costs nothing to check.
   */
  async ifChanged(path: string, etag: string): Promise<{ json: unknown; etag: string } | "same"> {
    const headers = etag ? { ...this.#headers(), "If-None-Match": etag } : this.#headers();
    const res = await fetch(`${API}${path}`, { headers });
    if (res.status === 304) return "same";
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}`);
    return { json: await res.json(), etag: res.headers.get("etag") ?? "" };
  }

  /** The branch's newest commit, or "same" when it hasn't moved. */
  async headCommit(repo: string, branch: string, etag: string): Promise<{ sha: string; etag: string } | "same"> {
    const answer = await this.ifChanged(`/repos/${repo}/commits/${encodeURIComponent(branch)}`, etag);
    if (answer === "same") return answer;
    const sha = (answer.json as { sha?: unknown }).sha;
    if (typeof sha !== "string") throw new Error(`no commit for ${repo}@${branch}`);
    return { sha, etag: answer.etag };
  }

  /** Published releases, newest first (drafts and pre-releases left out), or "same". */
  async releases(repo: string, etag: string): Promise<{ releases: Release[]; etag: string } | "same"> {
    const answer = await this.ifChanged(`/repos/${repo}/releases?per_page=30`, etag);
    if (answer === "same") return answer;
    if (!Array.isArray(answer.json)) throw new Error("unexpected answer for releases");
    const releases = answer.json
      .filter((r) => !r.draft && !r.prerelease && typeof r.tag_name === "string" && Array.isArray(r.assets))
      .map((r) => ({
        tag: r.tag_name,
        published: String(r.published_at ?? ""),
        page: String(r.html_url ?? ""),
        assets: r.assets.map((a: Record<string, unknown>) => ({
          id: Number(a.id),
          name: String(a.name),
          url: String(a.browser_download_url),
          size_bytes: Number(a.size) || 0,
          updated_at: String(a.updated_at ?? ""),
          sha256: typeof a.digest === "string" && a.digest.startsWith("sha256:") ? a.digest.slice(7) : "",
        })),
      }));
    return { releases, etag: answer.etag };
  }

  /** Every release file's name and download count, over all non-draft releases (newest 1000). */
  async releaseDownloads(repo: string): Promise<{ name: string; downloads: number }[]> {
    const files: { name: string; downloads: number }[] = [];
    for (let page = 1; page <= 10; page++) {
      const json = await this.json(`/repos/${repo}/releases?per_page=100&page=${page}`);
      if (!Array.isArray(json)) throw new Error("unexpected answer for releases");
      for (const r of json) {
        if (r.draft || !Array.isArray(r.assets)) continue;
        for (const a of r.assets) files.push({ name: String(a.name), downloads: Number(a.download_count) || 0 });
      }
      if (json.length < 100) break;
    }
    return files;
  }

  /** A public release asset's bytes, refusing more than maxBytes. */
  async download(url: string, maxBytes: number): Promise<Uint8Array> {
    const res = await fetch(url, { headers: { "User-Agent": "verdite-mod-sync" } });
    if (!res.ok || !res.body) throw new Error(`download answered ${res.status}`);
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
      total += chunk.length;
      if (total > maxBytes) throw new Error(`download is larger than ${maxBytes} bytes`);
      chunks.push(chunk);
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    return bytes;
  }

  #headers(): Record<string, string> {
    return {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${this.#token}`,
      "User-Agent": "verdite-mod-sync",
      "X-GitHub-Api-Version": "2022-11-28",
    };
  }
}

/** Every repo the app is installed on, each with a client holding its installation's token. */
export async function installedRepos(appId: string, privateKeyPem: string): Promise<{ repo: Repo; github: GitHub }[]> {
  const app = new GitHub(appJwt(appId, privateKeyPem));
  const installations = await pages(app, "/app/installations", (j) => j as Record<string, unknown>[]);
  const found: { repo: Repo; github: GitHub }[] = [];
  for (const inst of installations) {
    const token = (await app.json(`/app/installations/${inst.id}/access_tokens`, { method: "POST" })) as { token?: string };
    if (typeof token.token !== "string") throw new Error(`no token for installation ${inst.id}`);
    const github = new GitHub(token.token);
    const repos = await pages(github, "/installation/repositories", (j) => (j as { repositories: Record<string, unknown>[] }).repositories);
    for (const r of repos) {
      found.push({
        github,
        repo: {
          full_name: String(r.full_name),
          owner: String((r.owner as { login?: string } | undefined)?.login ?? ""),
          private: Boolean(r.private),
          archived: Boolean(r.archived),
          default_branch: String(r.default_branch ?? "main"),
        },
      });
    }
  }
  return found;
}

async function pages<T>(github: GitHub, path: string, items: (json: unknown) => T[]): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= 50; page++) {
    const batch = items(await github.json(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`));
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

/** The app's own token: a JWT signed with its private key, good for 9 minutes. */
function appJwt(appId: string, privateKeyPem: string): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iat: now - 60, exp: now + 540, iss: appId })}`;
  const signature = createSign("RSA-SHA256").update(body).sign(privateKeyPem).toString("base64url");
  return `${body}.${signature}`;
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}
