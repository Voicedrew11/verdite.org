# Listing a mod on verdite.org

Instructions for a modder's AI coding assistant, or the modder. Work in the mod's own GitHub repo. Don't push,
publish a release or change settings on GitHub without asking the modder first.

The page for people is https://verdite.org/mods/add/. The schema at
https://verdite.org/schema/verdite-mods-1.json has the exact limits and the allowed values; when it and this file
disagree, the schema wins.

## 1. Add verdite-mods.json

Put it at the root of the repo's default branch. One repo can list several mods.

```json
{
  "$schema": "https://verdite.org/schema/verdite-mods-1.json",
  "mods": [
    {
      "id": "my-mod",
      "game": "holyland",
      "summary": "One line saying what the mod does.",
      "about": "Longer text for the mod's page.\n\nA blank line starts a new paragraph.",
      "categories": ["gameplay"],
      "screenshots": [{ "file": "screenshots/main.png", "caption": "What it shows" }],
      "download": "my-mod-*.zip"
    }
  ]
}
```

- `id`: the page's address, `/mods/<game>/<id>/`. Lower-case letters, digits and dashes. Use the mod's folder
  name if it has one.
- `game`: the port the mod is for. `holyland`, `verdite1` or `zeptar`.
- `summary`: one line. Required. Write it from what the mod actually does; ask the modder if you can't tell.
- `about` (optional): longer description, blank lines between paragraphs.
- `categories` (optional): up to 3 of `gameplay`, `content`, `graphics`, `audio`, `interface`, `translation`,
  `fixes`, `tools`.
- `name` (optional): taken from the mod's `mod.json` when left out.
- `screenshots` (optional): up to 8 PNG, JPEG or WebP files committed in the repo, 8 MB each at most. Paths are
  relative to the repo root.
- `download` (optional): which release file is the mod, `*` matching anything. Only needed when a release has
  more than one zip. For Zeptar the file ends in `.stmod` instead.

## 2. Make the release zip

Each GitHub release needs a zip that holds exactly one folder, the mod's, with everything inside it, as players
put it in the game's mods folder. For Holyland:

```
my-mod-1.0.zip
└── my-mod/
    ├── mod.json      (optional: name, settings, keys, plugin)
    └── files/ ...
```

For Verdite1:

```
my-mod-1.0.zip
└── my-mod/
    ├── mod.json      (id, name, version, author, api_version, menu)
    ├── main.lua
    └── assets/ ...   (optional: files that replace the disc's)
```

It needs a `mod.json` or a `main.lua` directly in the folder, even when it only replaces files.

For Zeptar, the release file is the `.stmod` that Verdot's Make Mod writes (a zip with that ending):

```
my-mod.stmod
└── my-mod/
    ├── mod.json      (required: "game": "zeptar", and name, version, script, settings, needs)
    ├── files/ ...    (changes to the disc's files, as .delta)
    └── scripts/ ...
```

- The folder's name must not start with `.` or `_`.
- Holyland: a `.dll`, `.so`, `.dylib` or `.exe` in it, or a `plugin` in `mod.json`, marks the mod as containing
  code. That is allowed; the site says so on the mod's page.
- Verdite1: no `.dll`, `.so`, `.dylib` or `.exe`; at most 4096 files and 64 MB unpacked; and when `mod.json` has an
  `id`, the folder must have that exact name.
- Zeptar: scripts (`.gd`) or a plugin mark the mod as containing code. Never include files copied from the disc: a
  `.delta` holds only the differences.
- A repo with several mods: one release for each, tagged `<id>-<version>` (`my-mod-1.2`; the page then says 1.2), and a
  `download` for each that matches only its own file (`my-mod*.zip`).
- Pre-releases and drafts are not listed.

If the repo has no way to build this zip, offer to add a GitHub Actions workflow that builds it and attaches it
to each published release.

## 3. Connect the repo (the modder does this)

The repo must be public. The modder installs the Verdite Mods app on it:
https://github.com/apps/verdite-mods/installations/new. The app can only read the repos they pick.

The site checks connected repos about every half hour. A Verdite member approves a modder's first mod; later
releases go up on their own. https://verdite.org/mods/status/ shows what was found in the repo and any problems.

When you're done, tell the modder what you changed and remind them of this step.
