# Demo comparison viewports — Explain viewport memory and reset

- Added a Comparison viewports stop that selects Desktop and Responsive, returns to the device wall, and reopens Compare sites with both selections kept.
- Added a Reset comparison viewports stop that clicks the real Reset viewports button and keeps both comparison addresses.
- Added natural voice narration for both stops in the extension and hosted-demo builds.
- Explained that viewport choices survive reload within a tab, new tabs start on All devices, and Reset affects only the current tab.
- Fixed: demo actions no longer overwrite saved comparison viewport choices, and leaving the demo restores the prior live selections.
- Updated the step picker, help narration, and documentation for the 48-stop walkthrough.
- Fixed: the start screen in both builds and the Chrome Web Store listing text now say 48 narrated steps, not 46.
- Advanced the extension and plugin versions together to 0.2.3.
- Added browser assertions for both demo scenes, direct jumps, reset, and restoration of saved choices.

---

## Summary

Feature commit: [`8d94d59`](https://github.com/shouvik12/samestate/commit/8d94d59), committed on **2026-12-02 at 02:59:20 +09:00**.

The guided demo now shows the comparison viewport controls through two real UI scenes. It demonstrates view switching and reset without replacing the user's saved viewport choices.

---

## 1. Comparison scenes

**Files:** `extension/app.js`, `docs/app.js`, `extension/tour-features.js`, `docs/tour-features.js`

**What:** Added narrated stops after Compare sites. The first selects Desktop and Responsive and switches views twice; the second resets every column to All devices. Direct jumps prepare the necessary comparison state. Demo setup starts comparison walls on All devices.

**Impact:** Users can see independent viewport choices, retained selections, and reset in the walkthrough and step picker.

## 2. Keep the user's choices

**Files:** `extension/app.js`, `docs/app.js`, `extension/tour-features.js`, `docs/tour-features.js`

**What:** Comparison viewport writes are suppressed while the demo or its cleanup is active. Demo cleanup restores existing column selections or the choices pending restoration after reload.

**Impact:** Skip, step changes, and normal completion leave the user's saved comparison choices available.

## 3. Narration and release metadata

**Files:** `tools/demo-narration.json`, `tools/feature-help.json`, `tools/build-demo-narration.py`, `extension/demo/narration/`, `docs/demo/narration/`, `extension/feature-help-catalog.js`, `docs/feature-help-catalog.js`, `extension/help/narration/`, `docs/help/narration/`, `extension/manifest.json`, `.claude-plugin/plugin.json`, `README.md`, `mcp/README.md`

**What:** Bundled two new demo clips and updated three help clips, manifests, current step counts, usage notes, and synchronized package versions at 0.2.3. Historical release notes keep their original counts.

**Impact:** All 48 stops have matching captions and natural voice narration in both builds.

---

## Testing

- `SMOKE_PACE=0.05 node tests/smoke.mjs`: 71/71 checks passed across all 48 scenes, with zero page errors.
- `node tests/tour-navigation.mjs`: 32/32 checks passed, including both new scenes, a direct jump to Reset, unchanged saved viewport data, and restored live selections after leaving the demo.
- `node tests/tour-voice.mjs`: 25/25 checks passed; all 50 demo MP3 files decode into audible audio and match between builds.
- `node tests/tour-cleanup.mjs`: 16/16 checks passed.
- `node tests/feature-help.mjs`: 55/55 checks passed; all 479 help clips match their descriptions and decode correctly.
- `node tests/compare-viewports.mjs`: all 13 checks passed, including resetting one of two tabs and reloading both.
- Captured and visually checked both new guided-demo scenes in Chrome.
- Verified matching extension/plugin versions at 0.2.3, mirrored scripts, narration manifests, and whitespace checks.
- Verification used local Chrome builds before release.

---

## Files Changed (34 total)

| File | Approximate lines changed | Purpose |
|---|:---:|---|
| `.claude-plugin/plugin.json` | +1 −1 | Synchronized release version |
| `README.md` | +8 −7 | Usage and release documentation |
| `changelogs/CHANGELOG-demo-comparison-viewports.md` | New file | Change details and verification |
| `docs/app.js` | +38 −0 | Demo scenes and preference protection |
| `docs/demo/narration/README.md` | +3 −3 | Usage and release documentation |
| `docs/demo/narration/comparison-viewports.mp3` | New audio | Bundled natural voice narration |
| `docs/demo/narration/manifest.js` | +15 −1 | Narration metadata |
| `docs/demo/narration/reset-comparison-viewports.mp3` | New audio | Bundled natural voice narration |
| `docs/feature-help-catalog.js` | +3 −3 | Current demo help |
| `docs/help/narration/help-3b2801f2d94dc9.mp3` | Binary | Bundled natural voice narration |
| `docs/help/narration/help-58102843ab14c6.mp3` | Binary | Bundled natural voice narration |
| `docs/help/narration/help-697e04fe7df12c.mp3` | Binary | Bundled natural voice narration |
| `docs/help/narration/manifest.js` | +10 −10 | Narration metadata |
| `docs/tour-features.js` | +7 −1 | Step prerequisites and restoration |
| `extension/app.js` | +38 −0 | Demo scenes and preference protection |
| `extension/demo/narration/README.md` | +3 −3 | Usage and release documentation |
| `extension/demo/narration/comparison-viewports.mp3` | New audio | Bundled natural voice narration |
| `extension/demo/narration/manifest.js` | +15 −1 | Narration metadata |
| `extension/demo/narration/reset-comparison-viewports.mp3` | New audio | Bundled natural voice narration |
| `extension/feature-help-catalog.js` | +3 −3 | Current demo help |
| `extension/help/narration/help-3b2801f2d94dc9.mp3` | Binary | Bundled natural voice narration |
| `extension/help/narration/help-58102843ab14c6.mp3` | Binary | Bundled natural voice narration |
| `extension/help/narration/help-697e04fe7df12c.mp3` | Binary | Bundled natural voice narration |
| `extension/help/narration/manifest.js` | +10 −10 | Narration metadata |
| `extension/manifest.json` | +1 −1 | Synchronized release version |
| `extension/tour-features.js` | +7 −1 | Step prerequisites and restoration |
| `mcp/README.md` | +1 −1 | Usage and release documentation |
| `tests/smoke.mjs` | +2 −0 | Browser regression checks |
| `tests/tour-cleanup.mjs` | +1 −1 | Browser regression checks |
| `tests/tour-navigation.mjs` | +11 −0 | Browser regression checks |
| `tests/tour-voice.mjs` | +1 −1 | Browser regression checks |
| `tools/build-demo-narration.py` | +2 −2 | Narration source and build validation |
| `tools/demo-narration.json` | +10 −0 | Narration source and build validation |
| `tools/feature-help.json` | +3 −3 | Narration source and build validation |
