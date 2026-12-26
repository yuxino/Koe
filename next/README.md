<img src="artwork/koe.png" width="120" height="120" alt="Koe">

# Koe Beta 0.2.4

Read web pages in two languages and watch video with a second caption track or a local translation. The [draft](https://github.com/yuxino/Koe/pull/2) lives under `next/` and runs independently of Koe 1.9.6 and Helper.

## Try it without installing anything

**Web pages.** Run `node scripts/build-reader-demo.cjs` and open `dist/Koe-Reading-0.2.4.html`. Choose **Open bilingual sample** for a hand-written English–Chinese example. Change an observation, add a note and press Alt + J to check the original. **Use Chrome translation** runs the browser model if available. Both routes use the extension's reading code.

**Subtitles.** Run `node scripts/build-demo.cjs` and open `dist/Koe-Beta-Try.html`. The file contains the same caption scripts as the extension, an original six-second silent video and two WebVTT tracks. Click **Open subtitles**, choose **简体中文** as the second track and seek to 2.6 seconds. Both tracks work offline. This file does not test the browser toolbar or access to other sites.

## Try the extension

1. Run `npm run package:preview`. Extract `dist/Koe-Beta-0.2.4.zip` into a new folder. In a Chromium browser that permits unpacked extensions, load the folder containing `manifest.json`. Keep any existing Koe installation and its files separate.
2. Open an article in desktop Chrome and click **Koe Beta → Web page**. Check the languages and choose **Translate page**. For a local example, run `npm run fixture` and open [the reading fixture](http://127.0.0.1:8774/reading.html). Only `activeTab` and `scripting` are requested.
3. For video, open the printed loopback URL and choose **Subtitles → Open subtitles on this tab**.
   Select the original and optional second subtitle track. **Hide** collapses the controls. **Stop Koe** restores the native track modes. To uninstall, remove only **Koe Beta** from the Extensions page.
4. To try translation, choose a different target language. If prompted, choose **Start translation**. Chrome can ask for confirmation on a new site even when a pack is cached. It may download a pack if needed. A progress indicator alone does not mean the model is ready. Cancelling stops Koe's request. The browser controls any continuing download and its cache. If the browser or language pair is unsupported, use the original tracks.

No paid API, sign-in, microphone, audio recording or remote translation service. Model quality varies. The browser once translated “caption” as “标题” in our test. The panel and popup use Simplified Chinese for Chinese browser locales and English otherwise.

## Reading controls

- **Main content** prioritizes the article. **Full page** includes more text such as navigation. Select text before opening Koe to translate just the surrounding paragraphs. The page language is a hint and can be changed.
- If the site rebuilds the article while you read, Koe tries to keep the same paragraph in view. It needs the same address, paragraph text and structure. If the site replaces a form, Koe cannot recover the discarded draft.
- If translation is interrupted, choose **Retry**. Koe keeps completed paragraphs and asks the browser for a new translator. If the browser requires confirmation, select **Start translation**. You can keep reading the original throughout.
- **Original**, **Both** and **Translation** share the same session. Alt + J switches between the original and the last reading mode. Click the Koe wordmark to minimize. Scroll to translate more. Returning to the original pauses the queue.
- Select an awkward term in a bilingual line, open **Terms**, enter a replacement and apply. Click a correction to undo it. Up to 16 literal replacements apply to translated text in this session. Stopping clears them. Only the target and starting mode are saved locally.
- Close the reader to restore the page and leave subtitles running. **Stop Koe** in the popup stops both. Private form fields, code blocks, editors, embedded frames, PDFs, images and shadow trees are outside the reading scope. Inline styling may shift in translation-only mode. A paragraph keeps both languages if word order or missing markers prevent safe link alignment.

See [the competitor study and reading tests](READING-QA.md) for the model and browser verification limits.

## Video support

- Choose a second track or start a local translation. Press **Alt + L** (**⌥ L** on Mac) or click **Original only**. Press again or click **Show both** to check the current line. The button stays next to Koe when you hide settings. The shortcut is separate from the reader’s Alt + J and the stable extension’s Alt + K.
- The shortcut works when the page receives the keystroke. If a player control has focus, click the video image or use the button. While the second line is hidden, Koe keeps the translation session and skips new requests. YouTube’s own CC stays under your control.
- If a video adds another native subtitle track while you watch, select it in **Second subtitle track**. The original selection stays in place.
- Native HTML video captions, including a prior [Wikimedia Commons test](EGO-QA.md). On YouTube, turn on CC and choose its language in Koe. Reopen Koe when you switch videos. Only visible CC in the main player was tested, on two public lectures. This remains experimental.
- Koe clears the overlay when the tab is hidden. When you return, it reads the current line and checks the player position again. After a seek, if YouTube still shows the previous line, the translation may pause for about half a second.
- Player-container fullscreen keeps the overlay. Video-only fullscreen hands the selected native tracks back to the browser. Standard picture-in-picture hands back the original track. The browser decides what it displays. Return to normal view to resume local translation.
- No speech recognition, private subtitle APIs, cross-origin player injection or DRM workarounds. No Bilibili or Netflix adapter. Use [Mimi](https://github.com/yuxino/Mimi) for speech recognition.

## Verification

From `next/`, run `npm run check` and `npm test`. The existing browser CI runs `npm ci`, `npx playwright install --with-deps chromium` and `npm run qa`. It uses an isolated localhost-only test permission for injection. The distributable ZIP excludes that permission and any test worker. See [beta evidence](BETA-QA.md), [earlier browser QA](QA.md), [research](site/RESEARCH.md) and [中文说明](README_ZH.md).

This candidate has no store listing, automatic upgrade or migration. The legacy release, updater and public site remain unchanged.
