# Compare sites viewport memory

Feature commit: [`b7d7f8b`](https://github.com/shouvik12/samestate/commit/b7d7f8b), committed on **2026-12-02 at 02:17:59 +09:00**.

- Remembered each comparison column's viewport in the current browser tab, including after reload.
- Started new and duplicated tabs with All devices.
- Added Reset viewports beside Add site to reset every open comparison column.
- Added the reset button's help text and bundled narration.
- Advanced the extension and plugin versions to 0.2.2 together.
- Added browser checks for tab isolation, reloads, reset, extra columns, and unavailable storage.

---

## Summary

Compare sites resumes the current tab's viewport choices after reload and provides a single button to return every column to All devices.

## 1. Remember viewports within a tab

**Files** `extension/app.js`, `docs/app.js`

**What changed** Viewport preset IDs are saved in session storage. A reload restores each column's selection and the number of columns. New and duplicated tabs discard inherited viewport choices. Removed or invalid device IDs fall back to All devices, and blocked storage leaves the controls usable.

**Impact** Switching views and refreshing keeps the selected comparison sizes. Each new tab starts with the default viewports.

## 2. Reset all comparison viewports

**Files** `extension/app.html`, `docs/index.html`, `extension/app.js`, `docs/app.js`, `extension/feature-help-catalog.js`, `docs/feature-help-catalog.js`

**What changed** Added Reset viewports beside Add site. It selects All devices in every open column and saves those choices for the current tab.

**Impact** Users can return two or more columns to the same default before comparing another pair.

## 3. Help, release metadata, and verification

**Files** `tools/feature-help.json`, `extension/help/narration/manifest.js`, `docs/help/narration/manifest.js`, `extension/help/narration/help-abb31657a3fd50.mp3`, `docs/help/narration/help-abb31657a3fd50.mp3`, `extension/manifest.json`, `.claude-plugin/plugin.json`, `README.md`, `mcp/README.md`, `tests/compare-viewports.mjs`, `.github/workflows/smoke-test.yml`

**What changed** Bundled a matching voice explanation for the reset button, documented the behavior, and synchronized both package versions at 0.2.2. Added a CI acceptance test that drives the hosted build and unpacked extension in Chrome.

**Impact** The new control is discoverable through the app's existing help, and the release includes the plugin's bundled extension.

---

## Testing

- All 13 comparison viewport checks passed in Chrome, including two tabs with different viewport pairs, resetting one, and reloading both to verify the other pair is preserved.
- All 55 voiced-help checks passed, including the new explanation and its audio.
- All 69 guided-demo smoke checks passed with zero page errors.
- Verified reloads from both views, independent tabs, opener-copied storage, duplicated extension tabs, three-column reset, fixed presets, closed columns, invalid stored data, and blocked session storage.
- Verified reset keeps the loaded preview frames and comparison addresses.

---

## Files changed

| Files | Approximate lines changed | Purpose |
|---|---:|---|
| `extension/app.js`, `docs/app.js` | +47 −4 each | Tab memory and reset |
| `extension/app.html`, `docs/index.html` | +1 each | Reset button |
| `extension/feature-help-catalog.js`, `docs/feature-help-catalog.js` | +1 each | Help explanation |
| `tools/feature-help.json` | +6 | Narration source |
| `extension/help/narration/manifest.js`, `docs/help/narration/manifest.js` | +9 −1 each | Narration manifest |
| `extension/help/narration/help-abb31657a3fd50.mp3`, `docs/help/narration/help-abb31657a3fd50.mp3` | New audio | Finished help clip |
| `extension/manifest.json`, `.claude-plugin/plugin.json` | +1 −1 each | Release version |
| `tests/compare-viewports.mjs` | +215 | Browser regression checks |
| `.github/workflows/smoke-test.yml` | +3 | Run viewport checks in CI |
| `README.md`, `mcp/README.md` | +5 −2 | Usage and release notes |
| `changelogs/CHANGELOG-compare-viewport-memory.md` | +68 | Change details |
