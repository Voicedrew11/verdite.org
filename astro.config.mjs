// @ts-check
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://verdite.org",
  trailingSlash: "ignore",
  build: { format: "directory" },
  // Mod screenshots, pinned to a commit, are fetched and resized at build time.
  image: { domains: ["raw.githubusercontent.com"] },
});
