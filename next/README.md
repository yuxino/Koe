# Koe 2.0 restart — isolated prototype

**Status:** standalone, original MV3 code, not yet merged into yuxino/Koe or published. It does not replace your existing 1.9.6 installations. The old project remains intact and can continue to be tagged as a legacy version. The prototype requires no Helper, no transcription model, account, API key, or cloud translation provider.

## What works in this prototype

- Explicit click-to-activate permission: only `activeTab` and `scripting`; no broad host permission, storage, audio capture, native messaging, request interception, or network rule changes.
- Standard HTML5 video: choose existing accessible subtitle tracks and display one or two, while following the player clock. Selected native caption modes are restored on stop. There is no extraction/export and no attempt to access media or hidden DRM tracks.
- Experimental YouTube DOM adapter: when a user already has CC enabled and no native tracks are exposed, it reads only visible caption text inside the active player and places a local translation above the existing captions. User manually identifies the active caption's language. The adapter never calls internal APIs, derives signatures, captures credentials, or downloads a video/subtitle file. It is synthetic-fixture-tested only, not tested against live YouTube.
- Optional Chrome built-in Translator API (desktop Chrome 138 and newer, subject to browser and device support). The user chooses source and target, triggers model preparation, sees progress or meaningful unavailable/error state. No silent fallback to cloud. A language model may download first.
- Session-only bounded cache, stale result protection, no queue backlog, no telemetry or data upload. Captions are inserted as plain text into a closed Shadow DOM. Stop releases resources.

## Test locally

1. Unzip; open Chrome's Extensions settings, use Developer mode, and load the `extension/` folder as an unpacked prototype.
2. Run `python3 -m http.server 8770 --bind 127.0.0.1` from the extracted project folder, then open `http://127.0.0.1:8770/fixture/`. Use the supplied **silent, original** test clip. Don't run the old Helper.
3. Click Koe → Open subtitles on this tab, choose English original and Chinese second track. Play, seek, pause, and stop. Check text sync, no duplicate native caption, correct restoration.
4. Test local translation with one track and a supported language pair. The real browser may report unavailable. That is an explicit limit, not a bug to hide.
5. Experiment with YouTube using content you own or lawfully access; turn on native CC. Test route changes, seeking, video fullscreen, site subtitle switches, and title changes. The experimental adapter must not be advertised as live verified until tested.
6. Run `node --test tests/core.test.js`.

## Verification

Nine Node tests pass: native track/video selection, text-only cue rendering, track restoration, language normalization, unsupported translation, request dedup/cache/disposal, stale model initialization, synchronous translation errors, YouTube synthetic visible-caption behavior. Syntax checks pass. The runtime's Chromium launcher exists but its actual binary is missing, so real browser MV3 installation, availability and rendering were **not** verified here. Cross-origin iframe, true video fullscreen (as distinct from a fullscreen containing div), PiP and sites with non-text/bitmap captions are not yet supported. A site may expose a track but decline to make its cues accessible. Respect that boundary. A site's own subtitle control can change modes after activation, so production integration needs additional interaction tests and better notification of changed tracks.

## Suggested release plan

Keep 1.9.6 as a legacy tag, not deleted. Create a dedicated `restart/native-captions` branch from current main. Compare actual repo source and allow-list packaging; use the standalone prototype as code to merge, preserving copyright/third-party notices and existing release history. The new manifest intentionally has no fixed key, so unpacked testing won't replace a real installed Koe extension. For release, migrate to the original extension identity if it is safe/owned and reviewed. Warn users that old Helper remains installed; provide explicit optional cleanup instructions, never delete users' model files or API key without consent. Archive the old installer/Helper sources after the new direction passes tests. Separate native track functionality from speech recognition: when a site lacks captions, direct the user to Mimi with a clear explanatory message rather than duplicating speech recognition.

### Priority sites / acceptance criteria

| Priority | Adapter | Status |
| --- | --- | --- |
| 1 | HTML5 TextTrack (Vimeo/ordinary website players when accessible) | Prototype implemented, nine Node core tests include native behavior; actual browser integration not yet tested |
| 1 | YouTube (visible CC only) | Experimental prototype, synthetic-node test; live site verification pending |
| 2 | Bilibili (visible CC or documented/authorized official subtitle track access only) | Implement after site-specific fixture; don't read cookies or sign undocumented requests |
| 3 | Netflix (use user's already visible current-title subtitle layer where legally accessible) | Research and real user-authorized title tests before claiming support; no DRM/credential bypass |
| Later | Prime Video/other sites | Separate adapter and independent verification; don't promise universal subtitle availability |

Prefer actual official track pairing when multiple source tracks are technically accessible; otherwise translate original visible caption locally on explicit user request (never scrape hidden data). For general videos without textual subtitles, say unsupported. Test fast seeking, multiple videos, fullscreen, playback speed, source remount, language changes, long lines, RTL, translation lag, cancellation, disabled local model, extension reload, non-web pages and site permission revocation. Add locale files instead of hardcoded English before release; the prototype's UI is deliberately English only. Reduce motion, maintain keyboard navigation and accessible labels.

### Source research and product position

- [DuetSub](https://github.com/semantic-craft/duetsub): official tracks first; choose two available languages. It claims multiple services; Koe must independently verify its own adapters.
- [Sublens](https://getsublens.com/): free/no sign-in, word lookup and language learning. Koe should be viewing-first rather than clone study features.
- [BilingualTube](https://github.com/rxliuli/bilingualtube): official translations before provider fallback; GPL-3.0. Review licensing before incorporating any third-party implementation; this prototype uses original implementation only.
- [NekoCap](https://www.nekocap.com/): community-caption network; avoid trying to reproduce a hosting/moderation platform in v1.
- [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api), [Chrome AI API support for extensions](https://developer.chrome.com/docs/ai/built-in-apis): supports extension contexts, per-language availability check, user-initiated model download. Real hardware eligibility must be tested.
- [YouTube captions help](https://support.google.com/youtube/answer/100078): user selects existing captions. [Example of a visible caption DOM approach](https://github.com/JunCodera1/dual-transcript-ytb-extensions), selectors used as compatibility research only, no source copied.
- [Netflix language availability](https://help.netflix.com/en/node/101798): subtitle options vary by title and location. Avoid unsupported claims.

### Visual direction

Original brand concept: **Koe / 声 — Keep the original. Read it your way.** Warm off-white, lilac and dark ink; high-contrast subtitles with very subtle shadows rather than a conspicuous frosted panel. Keep animation away from the reading area. Use genuine SVG icons, never emoji.

Mascot direction (not yet illustrated): an original, friendly adult interpreter character with short ink-purple hair, pale lavender scarf made from two parallel ribbon shapes, a small rectangular pair-of-caption-lines hair clip, teal/lavender accents, and a relaxed reading expression. Companion symbol uses two parallel caption lines in a speech-shaped SVG; works without a mascot and remains readable as a favicon. Avoid copied franchise/IP silhouettes, cosplay or existing mascot art. The recreated character should be a memorable site/download illustration, not an intrusive floating pet over the video. Prototype popup already uses the original SVG line symbol.
