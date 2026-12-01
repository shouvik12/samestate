# App version label — Keep the visible release in sync

- Added a compact v0.2.3 label beside Samestate in the app header and hosted demo.
- Added an accessible Version label and theme-aware styling for the version number.
- Made the extension manifest the release version source for the plugin and both visible app labels.
- Added `node tools/check-versions.mjs --write` to synchronize the plugin and labels after a version increase.
- Extended the existing CI release check to reject stale or missing app version labels.
- Documented the release update command in CONTRIBUTING.md.

---

## Summary

Feature commit: [`8d94d59`](https://github.com/shouvik12/samestate/commit/8d94d59), committed on **2026-12-02 at 02:59:20 +09:00**.

Users can see the release they are running in the app header. The version synchronization command and existing CI check keep the extension, plugin, and hosted demo consistent.

---

## 1. Visible release

**Files:** `extension/app.html`, `docs/index.html`, `extension/app.css`, `docs/app.css`

**What:** Added a small version label inside the Samestate brand link, with an accessible label and colors from the active theme.

**Impact:** The app and demo show their version without opening settings. This release uses version 0.2.3 alongside the demo update.

## 2. Synchronized release metadata

**Files:** `tools/check-versions.mjs`, `.github/workflows/smoke-test.yml`, `CONTRIBUTING.md`, `README.md`

**What:** The version checker validates the label in both app headers against the extension manifest and plugin. Its `--write` option updates the plugin and both app labels from the extension manifest. The existing CI workflow runs the checker without modifying files.

**Impact:** A later release cannot silently leave an old or missing version in the app or demo.

---

## Testing

- The final full walkthrough passes 71/71 checks across all 48 scenes with zero page errors after adding the version label.
- Verified v0.2.3 in the real unpacked extension and local hosted-demo build at 1600, 1280, and 1024px window widths.
- Verified the extension's visible version matches `chrome.runtime.getManifest().version`.
- Checked the accessible label and that the version fits inside the brand without overlapping the following control.
- Captured and visually checked both builds' headers in light and dark modes.
- Verified the checker rejects mismatched plugin versions, stale labels in either build, missing labels, and duplicate labels using isolated fixtures.
- Verified `--write` synchronizes the plugin and both labels while preserving the rest of the app HTML.
- The release check passes against `origin/main`; mirrored CSS and whitespace checks pass.
- The UI label and synchronization behavior were verified locally before release.

---

## Files Changed

| Files | Approximate lines changed | Purpose |
|---|:---:|---|
| `extension/app.html`, `docs/index.html` | +1 −1 each | Visible, accessible version |
| `extension/app.css`, `docs/app.css` | +1 each | Version styling |
| `tools/check-versions.mjs` | +24 −4 | Synchronize and validate versions |
| `.github/workflows/smoke-test.yml` | +1 −1 | CI check description |
| `CONTRIBUTING.md` | +11 −1 | Release instructions and current demo count |
| `README.md` | +3 | Usage and release note |
| `changelogs/CHANGELOG-app-version-label.md` | New file | Change details |
