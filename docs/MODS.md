# Mods on verdite.org

Modders keep their mods in their own GitHub repos. The site lists them from there, with no server of
our own: GitHub runs the sync and Cloudflare serves the static pages, both on free plans.

## How it fits together

1. A modder adds `verdite-mods.json` to the root of their repo (format: `/mods/add/`, schema:
   `public/schema/verdite-mods-1.json`, checked by `tools/mod-sync/manifest.ts`) and publishes a GitHub release
   with a zip holding one folder, the mod's.
2. They install the **Verdite Mods** GitHub App on the repo (`site.modsApp` in `src/data/site.ts`). That is the
   sign-in: GitHub hosts it, and the app can only read the repos they pick.
3. Every 30 minutes, `.github/workflows/mod-sync.yml` runs `tools/mod-sync/sync.ts`. For each repo with the app it
   reads `verdite-mods.json` at the default branch's newest commit, picks each mod's newest release with a matching
   zip, downloads it once, checks GitHub's SHA-256, and hands the zip to its game's format (below), which checks
   the packing, reads the game's own `mod.json` and says whether it holds code.
4. The result goes in `src/data/mods.generated.json`. When it changed, the workflow commits it, and the push makes
   Cloudflare rebuild the site: `/mods/`, `/mods/<game>/` (categories, search, sort), `/mods/<game>/<id>/`,
   `/mods/status/`, the launcher feeds `/mods.json` and `/mods/<game>/mods.json`, and each mod's signed
   `entry.json` (below). The schema modders' editors
   use, `/schema/verdite-mods-1.json`, is built from the same limits and game list the sync checks with.
   Screenshots are fetched from the modder's repo at the pinned commit and resized during the build.

## Categories

A mod picks up to three from the fixed list in `src/data/mod-categories.ts` (`"categories"` in its manifest). The
schema, the sync's checks, the add page and the port lists' filters all read that table; to add a category, add a
row. Never rename an id: mods using it would drop off at the next sync. Manifests from before categories had free
`"tags"`; any of those that are category ids still count, so old repos keep their place until they switch.

## Ports and formats

`src/data/mod-games.ts` lists the ports that take mods: where each keeps its mods folder, how a mod is turned on,
and its format. Each format is a checker in `tools/mod-sync/formats/`:

- `holyland`: the zip holds one folder (the mod's), with an optional `mod.json` (settings, keys, plugin). Code is a
  plugin, `.dll`/`.so`. See `docs/port/MODS.md` and `MODDING.md` in holyland.

- `verdite1`: the zip holds one folder with a `mod.json` or `main.lua`. Lua only, in the game's sandbox, so it never
  "contains code"; its pages show `scripts` from `mod-games.ts` instead. The limits are the game's own
  (`libverdite/src/mod_archive.cpp` in verdite1; keep them alike). See `docs/MODDING.md` there.

- `zeptar`: the release file is a `.stmod`, a zip holding one folder with a `mod.json`; players put it in the mods
  folder as it is, and the game unpacks it. Scripts and plugins count as code: neither is sandboxed. The limits are the
  game's own (`port/mods/mod_package.cpp` in zeptar; keep them alike). See `docs/MODS.md` there.

The other ports show "Coming soon" on `/mods/` until they're added. Verdite2 and 3 already load C# mods
(`RecompOne.Runtime/Modding/ModLoader.cs`): `mod.json` with an `id`, a zip with it at the root or one folder
holding it, and `dependencies`; the listing already has `install_as`, `game_mod_id` and `requires` for that.

To open mods for another port, add its entry to `mod-games.ts`; if its mods are packed differently, add a format
file and its name in `formats/index.ts`. Pages, the schema and the feeds follow from the table.

## Many mods

- A repo whose branch and releases haven't changed is skipped: the sync sends GitHub the ETags from last time, and
  "not modified" answers don't count against GitHub's rate limit. Six repos are read at once.
- A download is checked once; its result is kept in the listing (`checked`) under its asset id and upload time.
- Turn on **Build cache** for the Worker (Cloudflare dashboard → Workers & Pages → verdite-org → Settings → Build →
  Build cache). It keeps Astro's resized screenshots (`node_modules/.astro`) between builds, so each picture is
  fetched and resized once, not on every build. Cloudflare drops cache entries 7 days after they're made, so the
  pictures are redone about weekly.
- Each port's list page holds every card and filters them in the browser: fine up to a few thousand mods. Past
  that, split it into pages.

## Download counts

`.github/workflows/mod-stats.yml` runs `tools/mod-sync/stats.ts` once a day. For each listed mod it adds up GitHub's
download counts of every release file matching the mod's `download` pattern, over all its releases, and adds the day
to `src/data/mod-downloads.json` (31 days kept). "Most popular" sorts by the change over those days: downloads in
about the last 30 days. Mod pages show the all-time total too. GitHub counts every download, including automated
ones and re-downloads; it's the same number GitHub shows on the release.

## Installing from a mod's page

A port whose launcher installs mods has a `link_scheme` in `mod-games.ts` (Holyland: `holyland`; Zeptar: `zeptar`; Verdite1's,
`verdite1`, goes in once a release that takes the links is out). Its mod pages
then show **Install**, a link to `<scheme>://install/<id>`, with the zip as a second button and the by-hand steps
kept. The launcher, given that link:

1. fetches `https://verdite.org/mods/<game>/<id>/entry.json` (the mod's entry, the same fields as the feeds'
   entries: `src/data/mod-entry.ts`) and `entry.json.sig`;
2. checks the signature against the mod list key compiled into it: Ed25519 over entry.json's exact bytes, written
   as 128 hex digits and a line end, as Holyland's own release signatures (`tools/release_sign.sh` there);
3. checks `game` is its own, downloads `download.url`, checks its size and `sha256`, and installs it as a dropped
   package is installed (the page saying what it is and whether it holds code, then Install or Cancel).

The signing is `tools/mod-sync/sign.ts`, run by `mod-sync.yml` after the sync; the signatures are kept in
`src/data/mod-entries.signed.json`. Ed25519 signs the same entry the same way, so an unchanged listing commits
nothing. An entry changed since the last signing is served unsigned, never with an old signature, so a launcher
refuses it until the next run (at most 30 minutes). Without the key the step only warns.

The mod list key is its own key, not Holyland's release key: it vouches for the listing, not for a Holyland
release. To make it (once):

    openssl genpkey -algorithm ed25519 -out mod-list-key.pem
    MOD_LIST_SIGNING_KEY="$(cat mod-list-key.pem)" node tools/mod-sync/sign.ts public-key   # 64 hex digits

Add the whole `.pem` as the `MOD_LIST_SIGNING_KEY` secret in this repo, give the 64 hex digits to each launcher, and
keep the `.pem` offline. A new key means new launchers: ones built before it refuse every entry.

The current key's public half (made 2026-11-30):

    28e42a4cdc831779bdd298305d95bdb9e6bed99fe0b3177ea15e4d2609328e67

## Approving and hiding (src/data/mod-rules.json)

The sync opens an issue labelled `mod-approval` for each new account ("Mod approval: <owner>"). Comment on it:

- `/approve`: the account goes in `approved_owners`, the issue closes, and the sync runs, so their mods show within
  minutes. Later releases publish on their own.
- `/decline`: the account goes in `declined_owners`. Its repos show as hidden on `/mods/status/` and it isn't asked
  about again. `/approve` on the same issue later undoes it.

`.github/workflows/mod-approval.yml` does this, and only for people with write access to this repo. Editing the file
by hand works too, and also runs the sync straight away. The third list, `hidden_repos`, takes single `owner/name`
repos off the site, whoever owns them.

Before approving, look at the repo: whether the mods are what they say, and, for a mod with code (`.dll`/`.so`),
that its source is there. The site doesn't read the code; approving says Verdite trusts the account.

If GitHub doesn't answer for a repo, its earlier listing is kept. If a repo breaks its manifest or a release,
its mods drop off and `/mods/status/` says why.

## Setting up the app (once)

On GitHub: Settings → Developer settings → GitHub Apps → New GitHub App, owned by the Verdite account:

- Name **Verdite Mods** (its URL slug must match `site.modsApp`, `verdite-mods`)
- Homepage `https://verdite.org/mods/`; Setup URL `https://verdite.org/mods/status/`
- Webhook: off (untick Active)
- Repository permissions: **Contents: Read-only** (Metadata: Read-only comes with it). Nothing else.
- Where can it be installed: **Any account**

Then generate a private key, and in this repo's Settings → Secrets and variables → Actions add `MOD_APP_ID` (the
app's ID) and `MOD_APP_KEY` (the whole `.pem` file). For install links, also `MOD_LIST_SIGNING_KEY` (above).

## Working on it

    npm test               # the sync's checks (tools/mod-sync/mod-sync.test.ts)
    MOD_APP_ID=... MOD_APP_KEY="$(cat key.pem)" npm run mods:sync
