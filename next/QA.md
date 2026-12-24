# Koe native subtitle restart — Mac QA, 2026-12-25
Source base: yuxino/Koe main 8a4e4e7c8172339d4c2576b650e29109176405a1.
Chrome 159 on macOS, isolated headless Playwright profile; normal Chrome/Ego profile untouched. No external media retrieval or external translation calls.
- PASS website English and Chinese at 320, 390 and 1440 px: no horizontal overflow or page errors, keyboard selects Original only/Dual, play, pause, seek to 2.6 seconds correctly displays actual VTT cues. Full-page screenshots at each size. The first server implementation lacked HTTP range responses; corrected QA server, then verified seek. No app workaround.
- PASS exact production MV3 manifest load in separate testing Chromium, popup title and permissions (activeTab+scripting; no host permissions). Headless cannot verify real toolbar gesture authorization.
- PASS actual unmodified scripting flow and closed-shadow UI with QA-only copy granting loopback host access; two native tracks, seek, text render, hide/reopen, restore track modes on stop. Visual screenshot identified control overlap, fixed subtitle anchoring upward and enlarged secondary text, retested and re-inspected. QA-only manifest is not distributable.
- PASS 9 Node core tests. In isolated Chromium extension content context, Translator API exists; English→Chinese availability was downloadable, invalid target zz-invalid was unavailable. No model downloaded and no text translated, no claim of supported local language pairs beyond availability signal. No YouTube live site validation, no Netflix/Bilibili implementation.
- Release gate: manual toolbar gesture on isolated Chrome profile, model support/error validation, actual site-specific verification using authorized silent material, final official site deployment path and independent CI review. Do not tag, merge or deploy until passed. Preserve existing production root and legacy installer.

## Repeatable preview CI
From next/:
```
npm ci
npx playwright install --with-deps chromium
npm run qa
```
Use Linux CI for this browser-only test suite (syntax, nine core unit tests, actual site and extension browser fixture). On an existing macOS installation, CHROME_TEST may point to a dedicated Chrome-for-Testing binary. Tests use temporary isolated Chromium profiles and never modify the daily Chrome/Ego profile. Translation availability is observed without downloading a model. A QA-only localhost host grant does not validate the real toolbar gesture. Online YouTube/Bilibili/Netflix support remains outside the tested scope.

The prior legacy macOS CI job was cancelled before assigning a runner or executing a step. The native-caption preview now has an independent Ubuntu job; the existing production workflow is unchanged.

The first independent run reached the Linux runner and installed npm dependencies but Playwright 1.59.1 cannot provision Chromium on ubuntu-latest (26.04). Pin Ubuntu 24.04 rather than bypass browser provisioning or skip tests.
