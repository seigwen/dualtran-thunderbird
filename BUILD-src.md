# Source-code submission — DualTran for Thunderbird 0.3.24

This archive accompanies the listed add-on **DualTran - Email Translation**
(version 0.3.24) submitted to addons.thunderbird.net. It contains the complete,
unminified source of the add-on — including the previously external
`dualtran` translation core, now vendored as a local package — plus everything
needed to reproduce the submitted package.

## Source of record

- Repository: https://github.com/seigwen/dualtran-thunderbird
- Tag: `v0.3.24` (this archive is `git archive v0.3.24`)
- The extension's public catalogue is built from `_locales/**` (38 locales,
  42 keys each).

## What was submitted

The submitted package is the **content of `dist/`** after `npm run build`
(files at the archive root, no top-level folder). The 93 entries include:

| File | Role |
|---|---|
| `manifest.json` | MV2 mail-extension manifest (gecko id `dualtran@seigwen.dev`) |
| `background.js` | persistent background page: script registration, message routing, translation engine (minified build output) |
| `messageDisplay/content.js` | reading-pane content script |
| `compose/content.js` | compose-window content script |
| `options/settings.html`, `options/options.js`, `options/catalog.js`, `options/languages.js` | settings page |
| `_locales/<38 codes>/messages.json` | UI strings |
| `icons/16|32|64|128.png` | icons |

## Bundled / vendored dependencies (ATN review item)

`package.json` declares the translation engine as a **local package**:

```json
"dependencies": { "dualtran": "file:vendor/dualtran-core" }
```

`vendor/dualtran-core/` is included in this archive and contains the
non-minified source of the engine (`src/core/**`, 21 modules) plus a small
`index.mjs` that re-exports its public surface. It is a source copy of
`src/core` from the DualTran extension repository (MPL-2.0), pinned in
`vendor/dualtran-core/PROVENANCE.md` to the upstream commit. There is no
`dualtran@1.0.0` download from the npm registry in the dependency graph;
`package-lock.json` records the `file:` link.

Other build-time dependencies come from npm per `package-lock.json`:

- runtime: `@ai-sdk/*` provider packages, `ai`, `common-tags`,
  `eventsource-parser` — bundled into `background.js` at build time;
- build/test only: `esbuild`, `vitest`, `jsdom`, `playwright`.

## Build environment requirements

- **OS**: Linux x86_64 (developed/verified on Ubuntu, kernel 6.8); any
  Linux/macOS/Windows with Node.js ≥ 22 works.
- **Node.js**: v22.x. **npm**: 10.x (bundled with Node 22).
- **Network**: access to https://registry.npmjs.org for the dependencies above.

## Step-by-step build (produces the submitted package)

```bash
npm ci
npm run build
npm run verify            # tests + rebuild + dist guards + i18n + e2e + conformance
cd dist && zip -r ../dualtran-thunderbird-0.3.24.zip .
```

Notes:

- Do **not** set `DT_SMOKE` / `DT_PROBE`; both are test-only build switches and
  default to off.
- `npm run verify` in 0.3.24: 164 unit/integration tests (14 files), dist artifact
  guards, `[locale-kit] 37 locales complete (42 keys each)`, `8/8` e2e scenarios,
  host conformance `PASS dualtran-thunderbird: 44 languages, 14 providers,
  38 locales (spec 2.1.0)`.

### What the build script does (`scripts/build.mjs`)

1. **`dist/background.js`** — esbuild (`format: iife`, `target: firefox128`,
   minify) bundles `src/background.src.js`, which imports the vendored core
   from `dualtran` and the local modules `src/engine.js`, `src/settings.js`,
   `src/background.js`. The core's Node-only file-cache module is replaced with
   the stubs under `scripts/stubs/` via esbuild `alias` (the extension never
   uses it).
2. **`dist/messageDisplay/content.js`** and **`dist/compose/content.js`** —
   self-contained IIFE bundles of the two content entry points, which import
   the shared dual-span DOM logic from `src/shared/dualSpan.mjs`.
3. **Static copies** — `manifest.json`, `src/options/`, `_locales/`, `icons/`
   are copied into `dist/` unchanged.

## Changes in 0.3.24 (ATN review response)

1. **Unused compatibility alias removed.** `options/options.html` is no longer
   packaged. `options/settings.html` is the only settings page and the only
   `options_ui.page`. The alias was kept in 0.3.23 so a profile that still held
   the old URL in `extensions.json` could open settings; ATN rejected 0.3.23
   because the unreferenced file looks unused (`[XPI] options/options.html`).
   The page itself is unchanged, and `tests/dist/guards.mjs` now fails the build
   if `options/options.html` ever reappears in `dist/`.
2. **Dark-theme support.** The options page follows `prefers-color-scheme`, and
   translated blocks lift their blue/violet toward white on dark mail themes so
   they stay legible on Thunderbird's `#1c1b22` background.

## Changes in 0.3.23 (ATN review response)

1. **Plaintext endpoints refused.** A user-entered custom base URL must be an
   absolute `https:` URL. `http:`, `ws:`, `ftp:` and bare hosts are rejected in
   `src/engine.js` **before** `streamChat` is called, so the API key and
   message text are never sent over an unencrypted channel
   (`src/shared/endpoint.mjs`, tests in `tests/engine.test.js`). The options
   page reports the same refusal.
2. **Unused permission removed.** `messagesRead` is gone; the add-on reads the
   rendered message DOM through its `messagesModify` display script.
3. **Dependency source shipped.** The `dualtran` core is now
   `file:vendor/dualtran-core` with full non-minified source in this archive.
4. **Broad host grant removed.** `<all_urls>` is replaced by the two hosts every
   install needs (`translate.googleapis.com`, `models.dev`) plus an
   **optional** `https://*/*` grant. Nothing broad is granted at install.
   The options page now shows an explicit **Grant network access** button;
   `permissions.request()` is called directly from its click handler (the only
   gesture Thunderbird honours for this prompt), and the button disappears once
   the grant resolves. The page was renamed to `options/settings.html` so an
   upgraded profile cannot keep serving the pre-0.3.13 page from the host cache.
   (0.3.24 drops the `options/options.html` alias that 0.3.23 still shipped.)

## Reproducibility checks

- sha256 of the build artifacts as they appear in the submitted package:
  - `background.js` → `ec66938b945d719f0fbc3c25851cfbf12c2b6c1b50743c05832b3c25b66b282c`
  - `messageDisplay/content.js` → `8b41a1a7db8aeabdfdbb950e805870c2501c17f5dff8666d7cfd08355094d642`
  - `compose/content.js` → `19c27c8798dfc353aa350e2106ae1ef84c1a4cb79fc4c774caa7db81d4eb4601`
- CI runs `npm run verify` on every push:
  https://github.com/seigwen/dualtran-thunderbird/actions

## Notes for the reviewer

- The reading-pane and compose UIs are registered with the Thunderbird MV2
  APIs `messageDisplayScripts.register` and `composeScripts.register`; the
  content bundles inject a floating button that inserts bilingual
  (original + translation) blocks.
- Translation flows: Google (default, no account) or a user-configured
  OpenAI-compatible provider (BYOK). Requests go directly from the add-on to
  the selected service; there is no developer server (see `PRIVACY.md`).
- The custom endpoint field is optional. When empty, the provider's own
  (https) endpoint is used. When set, only `https:` is accepted.
