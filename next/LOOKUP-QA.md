# Reading a phrase in context

## Why there are two actions

On the 0.2.4 reading sample, selecting **field guide** for paragraph translation also translated both surrounding sentences. That is useful for parallel reading. It is a poor fit for looking up a word.

The [Immersive Translate tutorial](https://immersivetranslate.com/zh-Hans/learn/) shows an explicit action beside a selection. [Read Frog](https://www.readfrog.app/en/docs/selection-translation) separates lookup from whole-page translation. [KISS Translator](https://github.com/fishjar/kiss-translator), [Trancy](https://www.trancy.org/) and [Language Reactor](https://www.languagereactor.com/) offer different ways to keep source text in view. The relevant problems are concrete. People need to [copy their selection](https://github.com/fishjar/kiss-translator/issues/1198) and [select words across nested elements](https://github.com/mengxi-ream/read-frog/issues/2385). These references come from public demonstrations, documentation and issue reports. No competitor extensions were installed.

## Reproduce on desktop

1. Open an article and select part of a sentence. In the Koe Beta toolbar choose **Translate just the selection**. The card should quote exactly the selected text. **Translate selected paragraphs** still translates the surrounding paragraph. Touching the end of one paragraph or the start of the next with no selected words should leave both alone.
2. With the reader in Both or Original, drag across a word or adjust a selection with Shift and the arrow keys. The small Translate button starts no model on its own. Click it to translate. Select the output for normal copy, press Escape or click outside to close. Selecting words in bilingual output remains available for Terms. In Translation only, switch back with Alt + J to select source words.
3. Change selection while a lookup is pending. The old result must stay closed. Check a missing pack, explicit confirmation and closing during setup. Check form and editor selections, empty selections and the 2,000-code-point limit. No selection is silently cut short.
4. Open the silent caption sample. Check the second track, Alt + L, a seek and stopping. Page and caption menus use the same [Chrome language list](https://developer.chrome.com/docs/ai/translator-api#supported_languages). Check availability per device and language pair. The interface is English or Simplified Chinese.

## Evidence and scope for 0.2.5

- In Ego Lite on macOS the **Use Chrome translation** path on the standalone reading file translated **open the window** to **打开窗户** with an existing English-to-Simplified-Chinese pack. Dragging, repeated keyboard adjustment, selecting the result and Escape were exercised. A 360-pixel emulated viewport kept the card inside the screen.
- Scripts unpacked from the extension ZIP in an isolated Ego world translated **field guide** to **现场指南** on the local fixture. Selecting between adjacent paragraph endpoints inserted one line in the middle paragraph. No lines or controls remained after Stop. This is separate from automated toolbar coverage in qa-native-reader.cjs.
- qa-reading.cjs uses a controlled translator for deterministic range, keyboard and late-result tests. The offline sample has a small hand-written vocabulary. Neither demonstrates browser model output.
- No additional language packs, real accounts, physical phones, Linux inference, Edge, Firefox or picture-in-picture subtitles were verified in this local run. A green workflow alone does not establish native inference on its runner.
