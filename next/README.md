<img src="artwork/koe.png" width="120" height="120" alt="Koe">

# Koe Beta 0.1.3

Read the original captions with a second track or an on-device translation. The [draft](https://github.com/yuxino/Koe/pull/2) lives under `next/` and runs independently of Koe 1.9.6 and Helper.

## Try it without installing anything

Run `node scripts/build-demo.cjs` and open `dist/Koe-Beta-Try.html`. The file contains the same caption scripts as the extension, an original six-second silent video and two WebVTT tracks. Click **Open subtitles**, choose **简体中文** as the second track and seek to 2.6 seconds. Both tracks work offline. This file does not test the browser toolbar or access to other sites.

## Try the extension

1. Run `npm run package:preview`. Extract `dist/Koe-Beta-0.1.3.zip` into a new folder. In a Chromium browser that permits unpacked extensions, load the folder containing `manifest.json`. Keep any existing Koe installation and its files separate.
2. Run `npm run fixture`, open the printed loopback URL and click **Koe Beta** in the browser toolbar. Choose **Open subtitles on this tab**. The extension requests only `activeTab` and `scripting`.
3. Select the original and optional second subtitle track. **Hide** collapses the controls. **Stop Koe** restores the native track modes. To uninstall, remove only **Koe Beta** from the Extensions page.
4. To try translation, choose a different target language. The browser checks for a language pack first. A missing pack requires **Download and translate**. Cancelling stops Koe's request. The browser controls any continuing download and its cache. If the browser or language pair is unsupported, use the original tracks.

No paid API, sign-in, microphone, audio recording or remote translation service. Model quality varies. The browser once translated “caption” as “标题” in our test. The panel and popup use Simplified Chinese for Chinese browser locales and English otherwise.

## Where it works

- Native HTML video captions, including a prior [Wikimedia Commons test](EGO-QA.md). On YouTube, turn on CC and choose its language in Koe. Reopen Koe when you switch videos. Only visible CC in the main player was tested, on two public lectures. This remains experimental.
- Koe clears the overlay when the tab is hidden. When you return, it reads the current line and checks the player position again. After a seek, if YouTube still shows the previous line, the translation may pause for about half a second.
- Player-container fullscreen keeps the overlay. Video-only fullscreen hands the selected native tracks back to the browser. Standard picture-in-picture hands back the original track. The browser decides what it displays. Return to normal view to resume local translation.
- No speech recognition, private subtitle APIs, cross-origin player injection or DRM workarounds. No Bilibili or Netflix adapter. Use [Mimi](https://github.com/yuxino/Mimi) for speech recognition.

## Verification

From `next/`, run `npm run check` and `npm test`. The existing browser CI runs `npm ci`, `npx playwright install --with-deps chromium` and `npm run qa`. It uses an isolated localhost-only test permission for injection. The distributable ZIP excludes that permission and any test worker. See [beta evidence](BETA-QA.md), [earlier browser QA](QA.md), [research](site/RESEARCH.md) and [中文说明](README_ZH.md).

This candidate has no store listing, automatic upgrade or migration. The legacy release, updater and public site remain unchanged.
