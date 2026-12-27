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

## Follow-up product QA (2026-12-25)
- Source switching had a real duplicate-caption edge case: restoring the former native default could leave it showing under Koe. Hide currently showing native captions when applying selections, then restore only modes Koe changed. Isolated browser now verifies the original-only switch, both track modes hidden while Koe is active, and native restoration. Captionless video returns an explicit unsupported result.
- Actual local model preparation was initiated by a genuine mouse gesture in a dedicated Chrome-for-Testing profile. API reported English→Chinese downloadable, but after 90 seconds it remained in preparation with no progress or output. No claim of working model translation. The new cancel button uses AbortSignal per the [Translator API draft](https://webmachinelearning.github.io/translation-api/), preserves native subtitles, and ignores stale progress. Genuine start/cancel gesture and a new unit regression both passed. Browser-controlled model downloads may continue independently; the extension's pending model request is aborted.
- Improved the original silent QA fixture using the existing original garden artwork. Actual 1280×720 operation recording (8.96 sec) contains only a video stream; visually inspected frames at 1.7s, 3.4s and 6.8s show dual mode, Chinese-only mode, and hidden settings. Recording and screenshots are kept outside source commits.
- Full npm QA rerun: ten unit tests, bilingual site UX and browser fixture tests all passed. Optional flags for local experiments: KOE_TEST_CANCEL=1; KOE_TEST_MODEL=1 (explicit model preparation, bounded to 90 seconds; not CI); KOE_RECORD_VIDEO=1 (requires Playwright's FFmpeg recorder; output is silent).
- No target website support claim: no independently confirmed authorized silent CC sample for YouTube was available; Bilibili and Netflix remain unimplemented. Actual toolbar permission and model output still gate formal release.

## Visitor-navigation follow-up
The 320px/390px header previously hid secondary navigation entirely. Added a compact mobile menu, with keyboard focus/Escape and selection/outside-click dismissal. Language switches now preserve known section anchors (#demo, #privacy, #faq, #main), and the keyboard skip link focuses main.
On isolated Chrome at 320, 390, and 1440 px, clicked the main CTA, physical slider at about 2.55 seconds and verified VTT, desktop/mobile how-it-works and FAQ navigation, each of five FAQ disclosures, footer demo and language links, language/hash preservation, home brand, and GitHub CTA. External destination was intercepted in QA to verify the exact outgoing URL without fetching third-party content. No overflow or page errors. Mobile menu screenshot was reviewed.

## Real user-browser update
The exact Ego toolbar gesture, real local EN→ZH output and an online Wikimedia Commons native-caption player passed. See EGO-QA.md (including actual machine translation errors, media limitations and removal of the temporary installation). A separate preview ZIP packaging command and original toolbar icon are now provided; no release/publish.
