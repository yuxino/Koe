# Koe — native-caption restart preview

Keep the original subtitle. Watch in two languages.

This is the free browser-only restart in [draft PR #2](https://github.com/yuxino/Koe/pull/2), not the old public Koe release. It does not replace the 1.x extension or Helper and has no public store listing.

## What is verified

- Standard HTML5 accessible text tracks: one or two native tracks, synced with playback and seeking; stopping restores native modes.
- Local browser translation: explicit preparation, progress/cancel, and real English→Chinese output in **Ego** on macOS. No paid API, account, microphone, or cloud translation fallback.
- Real external player: Wikimedia Commons' audio-removed public-domain [The Great Train Robbery (1903)](https://commons.wikimedia.org/wiki/File:The_Great_Train_Robbery_(1903)_-_yt.webm). Koe detected its English text track, rendered original plus locally translated Chinese, and stopped normally.
- Actual Ego toolbar authorization and unpacked installation were tested with only activeTab+scripting. The temporary extension was removed afterwards.

Model quality is not perfect; for example, the browser translated the ambiguous word “caption” as “标题” in a synthetic test. Multiple language pairs, YouTube's experimental visible CC adapter, fullscreen/PiP, iframe players and non-native site-specific caption systems need separate verification. Netflix and Bilibili are **not implemented**. Videos without accessible text captions are not supported; use [Mimi](https://github.com/yuxino/Mimi) for audio recognition.

## Try the preview locally

This is a development preview; install it only if you understand unpacked extension testing.

1. Open a Chromium browser's Extensions page, enable Developer mode if already permitted and load the `extension/` folder as an unpacked extension. It intentionally does not replace the legacy Koe identity.
2. From this `next/` directory run `npm run fixture`; visit the printed loopback URL. The short original clip is silent and has two genuine VTT tracks.
3. Click the Koe extension menu, then **Open subtitles on this tab**. Select an original and second track. Play, pause, seek, hide/reopen the settings and stop to restore native subtitles.
4. Select a local target language and click **Prepare local translation**. The browser may need a free language model. When it is unavailable, wait/cancel or continue with the original; no cloud fallback is used.

## Development QA

```sh
npm ci
npx playwright install --with-deps chromium
npm run qa
```

This runs syntax checks, ten unit tests, a real browser website suite across 320/390/1440 px, and independent isolated extension fixture coverage. The automated QA-only localhost permission is **not** part of the distributable manifest. An optional model experiment requires an explicit local opt-in; CI never downloads a translation model. See [QA.md](QA.md) and [EGO-QA.md](EGO-QA.md) for exact evidence and boundaries, and [competitive research](site/RESEARCH.md).

## Preview release boundaries

Keep the existing 1.x release, history, Helper, settings and installer until migration is deliberately planned; never remove existing model files or API credentials automatically. A separate native-only preview ZIP can be packaged with `npm run package:preview` for review, but no old release, updater or official website is changed.

The browser model and video caption availability depend on the device, browser and site. YouTube reads only user-visible CC when no accessible native text track is exposed; it is still experimental and not advertised as verified. No protected media download, hidden DRM tracks, internal caption API or audio capture.

## Brand

Original interpreter artwork and the Koe two-line mark appear in `site/assets/`. No copied character art, third-party audio, or emoji interface icons. The visual website preview is bilingual; the extension UI is still English-only pending localization.
