# Plugin Preview Size — Wait for Screens to Have a Size Before Measuring

- Fixed: just after a cold start, plugin checks could measure 0×0 previews and report "0 issues" on a page that has some
- New `waitForSizes()` in `mcp/chrome.mjs`: after the previews connect, wait until each one reports a width and height above zero
- If a size does not arrive within 20 seconds, the call ends with "Chrome did not lay out the previews in time, so they could not be measured. Run the tool again."
- New `frameOf()` helper finds one screen's DevTools session; `selectors()` now uses it too
- `tests/mcp.mjs`: new check that holds back a preview's size for three seconds and expects it to be measured at 375×812

---

## Summary
This is the cause of the "Login URL completion" check that kept failing on GitHub Actions. Sign-in worked, but the first windowed run on a fresh machine was sometimes scanned before its previews had a size.

---

## 1. Previews are measured only once they have a size
**Files:** `mcp/chrome.mjs`
**What:** Chrome can load a page in a preview frame before it passes the frame its size. The page is connected and ready, but its viewport is 0×0, so every element measures 0×0 and counts as hidden. `open()` now asks each ready preview for its viewport size and waits until it is above zero.
**Impact:** Reports no longer leave out findings because Chrome was still starting. If the previews never get a size, the caller sees an error, not a clean report.

---

## Testing
- `node tests/mcp.mjs` on macOS with Chrome 159: **40/40**, once as is and once in a copy changed to run the login flow headless
- The new check fails on the previous code, which measures 0×0
- GitHub Actions before the fix: the login check failed on the first run on 4 of 8 fresh machines, with both previews recorded at 0×0
- GitHub Actions with the fix: **40/40** on 16 of 16 fresh machines. In 11 login calls the previews took 1.4 to 4.8 seconds to get a size
- Not covered: the extension used by hand. Its own scans do not have this wait

---

## Files Changed (5 total)

| File | Lines Changed | Type |
|------|:---:|------|
| `mcp/chrome.mjs` | +25 −4 | Wait for preview sizes |
| `tests/mcp.mjs` | +11 −0 | New check |
| `changelogs/CHANGELOG-plugin-preview-size.md` | new | This changelog |
| `changelogs/CHANGELOG-plugin-chrome-session.md` | +1 −1 | Points to the cause found here |
| `README.md` | +1 | Release note |
