# Koe Beta 0.2.7 candidate checks

Tests on macOS in Ego Lite, 2026-12-27. The installed 0.2.6 Beta was left in place. No new model download was confirmed. No provider key or paid service was used.

## Reproduce

In `next/`, run `node scripts/build-feed-demo.cjs`. Open `dist/Koe-Beta-0.2.7-Feed.html` and choose **Translate on device**. This runs the reader scripts on the synthetic three-column feed. It needs a browser with the Translator API. Only the browser can prepare the necessary packs. The file has no model substitute, external API or extension toolbar.

1. Check Home, Bookmarks, the clickable train post and Reply. Press Reply and type a sample draft in the search field. Switch between bilingual, translation and original. The field and insertion point should survive.
2. Choose New post, then Change topic. Scroll to the new item. Check for duplicate lines or the old bridge translation. Press Alt + J twice and stop.
3. For a toolbar check, use `npm run fixture` and open [the feed](http://127.0.0.1:8774/feed.html) in a test profile with the packaged candidate. Choose English → Simplified Chinese, Full page, Both. Main content should leave navigation and the sidebar alone.

## What was observed

- **Installed action.** The 0.2.6 toolbar in an isolated foreground test window exposed a 164 × 479 point web area to macOS Accessibility. Even English was clipped. The candidate requests a 392 CSS pixel layout before fitting the available width. We tested the packaged popup HTML, CSS and scripts in an offline page with a synthetic tab and selection. Widths included 164, 196, 280, 320, 342 and 392 CSS pixels. At 150% CSS zoom on 392 px, the language controls stacked. The preview simulates tab access and does not measure the candidate's native Ego action window.
- **Full page.** On the same fixture at loopback, isolated-world scripts from the 0.2.6 archive produced seven blocks, including a combined navigation line and Spanish passed to an English model. The candidate produced 18 English-to-Chinese lines for the 18 English samples, with individual links, controls, sidebar and display-contents text. The unit counts use different segmentation. This measures coverage, not translation quality. For example the on-device model rendered Home as 家.
- **Browser comparison.** On the same synthetic fixture the browser's built-in Translate button was used to select Simplified Chinese. The accessibility tree showed Chinese for the same 18 English samples, including Home as 首页. It also changed synthetic form and editor text. Koe skipped those areas. Neither the installed Koe popup nor the native menu was used on a personal page.
- **Language routing.** English, Japanese and Spanish were checked once each in a session. Japanese 受付終了 and Spanish were left visible pending pack confirmation. No native Japanese or Spanish output is claimed. The automated browser test uses a mock translator to assert the exact source tags, rejection of scripted consent, explicit download, cache reuse and unchanged model output.
- **Scrolling and navigation.** The feed was extended to 50 posts and scrolled to the last one. A recycled node went through en, ja, es, zh and en. A same-tab URL and main-content swap showed the new text. Stopping left no reader lines or markers. An unrelated search field kept its synthetic draft, focus and caret. Main content mode skipped sidebar, navigation and controls.
- **Public pages.** The [W3C article](https://www.w3.org/International/questions/qa-html-language-declarations.en.html) produced a Chinese heading and kept its opted-out language links. On [Wikipedia](https://www.wikipedia.org/), the candidate retained an unsupported Persian tag instead of routing it to English. Seven other languages needed browser confirmation. No private timeline was accessed.
- **Video.** The same eleven offline track-switch and media-replacement scenarios ran against both versions in Ego, using a browser adapter for the independent verifier. The old scripts failed single-track switch, dual-track switch and source replacement. The candidate passed all eleven. Player-specific browser tests use a real local video with simulated Video.js and Plyr markup. They do not establish live-site compatibility or picture-in-picture subtitle visibility.

The candidate requests the existing activeTab and scripting permissions. The optional Azure host is unchanged. Page reading and captions never use the optional selection provider.

## Caption follow-up

The eleven checks above covered the initial feed build. A separate check on that build found that reloading media with a retained subtitle track could leave the original hidden. The fix checks track identity and respects a player that switches languages or turns captions off.

On macOS, the local Ego Lite fixture used the scripts from the caption review build at `3bd2485`. Thirteen picture-in-picture cases covered plain video, same-origin frames, open shadow roots and script-created tracks. The same-video cases kept the two selected native tracks on return. Changing the source or the player's CC choice ended the previous session. The fixture used a silent clip, local subtitle files and the browser's picture-in-picture API.

Later tests cover choosing the second track while already in picture-in-picture, before or after a same-video reload. Run `node --test tests/player-caption.test.js` for these simulated player cases, including replaced tracks and cues. The browser suite in `qa-caption-adapters.cjs` also exercises a reload when the browser allows picture-in-picture.

These checks do not verify the installed Ego toolbar, native macOS fullscreen controls or text inside a system floating window. They do not establish support for every site, cross-origin players or a site that draws captions into the video pixels.
