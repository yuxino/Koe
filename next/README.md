<img src="artwork/koe.png" width="120" height="120" alt="Koe">

# Koe Beta

Read a page in two languages, look up a phrase or add a second subtitle line to a video. [Download the published 0.2.6 Beta](https://github.com/yuxino/Koe/releases/tag/v0.2.6-beta). Version 0.2.7 is an unreleased candidate. The [preview source](https://github.com/yuxino/Koe/pull/2) lives under `next/` and runs independently of Koe 1.9.6 and Helper.

On-device translation is free and needs no key or sign-in. Web pages, selections and subtitles share 39 language options. Chrome checks whether your device can translate the chosen pair. The interface uses Simplified Chinese for Chinese browser locales and English otherwise.

## Try it without installing anything

**Web pages.** Download and open [Koe-Reading-0.2.6.html](https://github.com/yuxino/Koe/releases/download/v0.2.6-beta/Koe-Reading-0.2.6.html). Choose **Open bilingual sample** for a hand-written English–Chinese example. Select “field guide” and click **Translate**, or press Alt + J to check the original. **Use Chrome translation** runs the browser model if available.

**0.2.7 candidate.** Run `node scripts/build-feed-demo.cjs` from `next/` and open `dist/Koe-Beta-0.2.7-Feed.html`. Try **New post** or **Change topic** during translation. **Full page** now includes visible button labels and clickable posts. It uses language tags on individual posts when available. Additional packs require a click before download. Unsupported tags stay in the original language. [Test notes](FEED-QA.md)

**Subtitles.** Download and open [Koe-Beta-0.2.6-Try.html](https://github.com/yuxino/Koe/releases/download/v0.2.6-beta/Koe-Beta-0.2.6-Try.html). Click **Open subtitles**, choose **简体中文** as the second track and seek to 2.6 seconds. The six-second silent video and both WebVTT tracks work offline. Neither demo includes the extension toolbar or Azure.

## Try the extension

1. Extract [Koe-Beta-0.2.6.zip](https://github.com/yuxino/Koe/releases/download/v0.2.6-beta/Koe-Beta-0.2.6.zip) into a new folder. Disable any older **Koe Beta**. Keep Koe 1.9.6 and Helper in place. If permitted, enable **Developer mode** in Chrome’s Extensions page and choose **Load unpacked**. Select the folder containing `manifest.json`. Updates are manual and settings do not migrate.
2. Open an article in desktop Chrome and click **Koe Beta → Web page**. Check the languages and choose **Translate page**. Required permissions are `activeTab` and `scripting`.
3. On a video page, enable captions in the player and choose **Subtitles → Open subtitles on this tab**.
   Select the original and optional second subtitle track. **Hide** collapses the controls. **Stop Koe** restores the native track modes. To uninstall, remove only **Koe Beta** from the Extensions page.
4. To try translation, choose a different target language. If prompted, choose **Start translation**. Chrome can ask for confirmation on a new site even when a pack is cached. It may download a pack if needed. A progress indicator alone does not mean the model is ready. Cancelling stops Koe's request. The browser controls any continuing download and its cache. If the browser or language pair is unsupported, use the original tracks.

## Reading controls

- Select text before opening Koe. Choose **Translate just the selection** for up to 2,000 characters or **Translate selected paragraphs** for context. While reading in **Both** or **Original**, select source text and click **Translate** beside it. Press Esc to close the card.
- **Main content** prioritizes the article. **Full page** includes more text such as navigation. You can change the source language. Page scripts can read translations inserted into the page.
- If the site rebuilds the article while you read, Koe tries to keep the same paragraph in view. It needs the same address, paragraph text and structure. If the site replaces a form, Koe cannot recover the discarded draft.
- If translation is interrupted, choose **Retry**. Koe keeps completed paragraphs and asks the browser for a new translator. If the browser requires confirmation, select **Start translation**. You can keep reading the original throughout.
- **Original**, **Both** and **Translation** share the same session. Alt + J switches between the original and the last reading mode. Click the Koe wordmark to minimize. Scroll to translate more. Returning to the original pauses the queue.
- Select an awkward term in a bilingual line, open **Terms**, enter a replacement and apply. Click a correction to undo it. Up to 16 literal replacements apply to translated text in this session. Stopping clears them. The reader remembers your target language and starting mode locally.
- Close the reader to restore the page and leave subtitles running. **Stop Koe** in the popup stops both. Private form fields, code blocks, editors, embedded frames, PDFs, images and shadow trees are outside the reading scope. Inline styling may shift in translation-only mode. A paragraph keeps both languages if word order or missing markers prevent safe link alignment.

See [reading tests](READING-QA.md) and [selection tests](LOOKUP-QA.md) for verification limits.

## Optional Azure selection translation

Choose **Translate a selection with an Azure key** and review the full preview. This option offers 129 language and script choices and requires your own Azure Translator single-service Global key. **Send to Azure** requests access to `api.cognitive.microsofttranslator.com` and sends your selection, language pair and key to Microsoft. Charges may apply. Avoid private text. Cancel cannot undo a sent request. Koe never switches to Azure automatically.

The key is temporary by default. If you opt in, Koe saves it **unencrypted** in this browser after a successful translation. Use **Clear key and revoke access** to remove the key and site permission. [Azure tests](BYOK-QA.md) simulated permissions and responses offline. Live authentication, translations and billing remain unverified.

## Video support

- Choose a second track or start a local translation. Press **Alt + L** (**⌥ L** on Mac) or click **Original only**. Press again to return to your previous view. The button stays next to Koe when you hide settings. The shortcut is separate from the reader’s Alt + J and the stable extension’s Alt + K.
- The shortcut works when the page receives the keystroke. If a player control has focus, click the video image or use the button. While the second line is hidden, Koe keeps the translation session and skips new requests. YouTube’s own CC stays under your control.
- If a video adds another native subtitle track while you watch, select it in **Second subtitle track**. The original selection stays in place.
- Native HTML video captions, including a prior [Wikimedia Commons test](EGO-QA.md). On YouTube, turn on CC and choose its language in Koe. Reopen Koe when you switch videos. Only visible CC in the main player was tested, on two public lectures. This remains experimental.
- Koe clears the overlay when the tab is hidden. When you return, it reads the current line and checks the player position again. After a seek, if YouTube still shows the previous line, the translation may pause for about half a second.
- When the player goes fullscreen, Koe tries to keep the overlay in the player. If the video itself goes fullscreen, the browser draws the selected native tracks. In picture-in-picture, Koe hands the original track back to the browser. The floating window may show no text. Return to the page for both lines.
- No speech recognition, private subtitle APIs, cross-origin player injection or DRM workarounds. No Bilibili or Netflix adapter. Use [Mimi](https://github.com/yuxino/Mimi) for speech recognition.

### Caption changes in the 0.2.7 candidate

- **Pick a video.** If several visible players have captions, select one. Use **Switch** to choose another. Koe can also find some same-origin embeds and open web components. For a blocked embed, open the original video page and enable CC.
- **Translation only.** When you have a second line, choose **Translation only**. If a translation is missing, you still see the original. Alt + L switches between the original and your chosen view.
- **Native tracks.** Stop Koe to release the tracks it changed. Changes you make in the player take priority. If the player reloads the same video in picture-in-picture, Koe can keep the two native tracks when it can still identify both. After a video change, reopen Koe.
- **Visible CC.** On YouTube, Video.js and Plyr, turn on CC first. If Koe can read the active player’s caption text, it leaves the original in place by default. Select **Show original captions in Koe** to put both lines together. If Koe can’t display the original or translation fails, the player keeps its captions.
- **Try the player layouts.** Run `node scripts/build-embedded.cjs` from `next/` and open `dist/Koe-CC-Try.html`. This offline sample uses a silent clip with English and Chinese tracks. See [caption checks](FEED-QA.md#caption-follow-up) and [earlier YouTube checks](BETA-QA.md) for coverage.

## Verification

From `next/`, run `npm run package:preview`, `node scripts/build-reader-demo.cjs` and `node scripts/build-demo.cjs` to build this checkout in `dist/`. Run `npm run fixture` for the [local article](http://127.0.0.1:8774/reading.html) and [video](http://127.0.0.1:8774/).

Run `npm run check` and `npm test`. Browser CI runs `npm ci`, `npx playwright install --with-deps chromium` and `npm run qa`. The distributable ZIP excludes the localhost test permission and test worker. See [beta evidence](BETA-QA.md), [earlier browser QA](QA.md), [research](site/RESEARCH.md) and [中文说明](README_ZH.md).
