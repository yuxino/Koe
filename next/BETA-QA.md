# Koe Beta 0.1.3 · 2026-12-25

## Returning to a tab in 0.1.3

In Ego Lite on macOS, ran the unchanged `core.js` and `content.js` from the extracted 0.1.3 ZIP in an isolated world on the two public MIT watch pages linked below. Used the normal panel controls, visible English CC and the browser’s cached Chinese translator. Switched to a second tab and triggered a seek from the test harness when the video document was hidden. Recorded the overlay state on visibility changes, the first animation frame on return and line changes. This run exercises tab switching and the packaged scripts. The installed toolbar test below was on 0.1.2.

| Public lecture | Hidden seek | First frame after returning | Next translated line |
| --- | --- | --- | --- |
| 1 | 106 → 126 seconds | No old line | New Chinese text |
| 2 | 104 → 126 seconds | No old line | New Chinese text |

In an intermediate build, lecture 2 briefly displayed the cached 104-second translation again at 126 seconds. YouTube can finish a seek before it replaces the old caption nodes. Koe now checks the current CC on return. If it matches the previous CC, Koe allows 500 ms of visible time for a change before accepting an unchanged line. Longer delays can still look like a genuine repeat. Hidden tabs do not need to keep translating.

The session tests cover stalled animation frames, late replies, a temporarily empty CC node, repeated hiding, seeking within the same line and restoring focus during native-only fullscreen or PiP. These tests do not establish behavior on every site, a frozen browser process or a native PiP window’s text rendering.

## Installed 0.1.2 on YouTube

In a foreground Ego Lite window on macOS, loaded the extracted `Koe-Beta-0.1.2.zip` with only `activeTab` and `scripting`. Used the toolbar on the public watch page, chose English CC and Simplified Chinese, and started translation with a cached language pack. The following observations use the actual extension, without a test worker or page script injection by the test harness.

- [MIT 18.06, lecture 1](https://www.youtube.com/watch?v=J7DzL2_Na80). Chinese lines changed during playback at 221–227 seconds. Three quick forward steps on the player slider took playback to 242 seconds. The next sample had no translation, then a different line appeared at 243 seconds. With CC off, both the player text and translation cleared. Turning CC back on restored both.
- Followed the suggested link to [lecture 2](https://www.youtube.com/watch?v=QVKj3LADCnA) in the same tab. The old panel and translation were gone and YouTube CC remained on. Reopening Koe from the toolbar produced Chinese text. One run had no translated line at the sampled positions after two seeks. The test window was subsequently found behind another window. With the lecture in front, repeated seeks cleared the old line, new translations appeared at 100 and 117 seconds and the text continued changing. Stopping Koe removed the panel and left CC on. Background playback is unverified.
- Removed the temporary extension and verified that the extensions page had no match for Koe. The offline HTML also displayed both native tracks after seeking and restored their modes on stop.

Sampling via macOS accessibility does not establish the precise timing of an outstanding translation request. The delayed-response tests below cover that race deterministically. These two lectures do not establish site-wide support. No video, audio or transcript is redistributed.

## Earlier 0.1.1 device checks

Tested in Ego Lite on macOS. The original project clip has no audio. Online observations in the 0.1.1 run were made with the player paused. Browser settings and other extensions were left in place.

### Installed candidate

- Loaded the unpacked contents of the separate ZIP with developer mode already enabled. The toolbar requested access for the current site. Clicking **Open subtitles on this tab** opened the panel on a loopback page. The distributed manifest has only `activeTab` and `scripting`. No test worker, persistent site grant or legacy key.
- Selected the English and Simplified Chinese tracks, then played and paused. Both lines appeared. Selecting Japanese and confirming the browser's language pack yielded two different translations on this original clip. At the middle cue, “I am learning a new language.” became “私は新しい言語を学んでいます。” Stopping translation and Koe left the original visible.
- Removed Koe Beta from Ego. The extension manager returned no matches for Koe after removal. Browser-managed language resources were retained.

### Fullscreen and picture-in-picture

The background task tab denied fullscreen. Retested in a foreground Ego window with the installed candidate. The loopback harness recorded player size, track modes, active cue counts and the element at the panel position at 2.6 seconds. A first attempt at video-only fullscreen used a popover. Even with the popover open, hit testing returned the video and both native tracks were hidden. The candidate now returns those tracks to the player.

| Mode | Observed while active | On return |
| --- | --- | --- |
| Fullscreen player container | 1512 × 949. The host moved inside the container and the panel was the hit target. Both native tracks stayed hidden. | Host returned to the document. |
| Fullscreen video element | Both native tracks were showing with one active cue each. The video owned the display. | Both tracks hidden again and the panel was the hit target. |
| Standard video PiP | The browser entered PiP and the English track was showing. | The overlay resumed and displayed both English and Chinese. |

These checks establish handoff and recovery. They do not verify native glyph placement in fullscreen or any text inside the separate PiP window. The local translation overlay is suspended during video-only fullscreen and standard PiP.

### Script-level tests

- Opened the self-contained HTML from disk and used its controls to read two real VTT tracks. No extension installation or server is needed for that example.
- Ego initially reported English to Japanese as downloadable. Selecting Japanese showed an explicit download button. During setup the native second track remained available. After confirmation the browser reported available and produced Japanese text. This tested a fresh language pair on a device that already had English to Chinese. It does not measure a clean browser's first-ever download, size or bandwidth.
- With the Translator API hidden only in an isolated test world, the panel explained the limitation and kept both native lines. This is an injected absence test, not a result from a second browser. A real invalid target returned unavailable. Unit tests also cover creation failure, cancellation, retry, stale callbacks and avoiding unintended downloads.
- [MIT OpenCourseWare, Gilbert Strang, 18.06, lecture 1](https://www.youtube.com/watch?v=J7DzL2_Na80&t=70s) ([CC BY-NC-SA terms](https://ocw.mit.edu/pages/privacy-and-terms-of-use/)). On the public watch page there were no native text tracks and two visible CC segments. The original panel failed a Trusted Types check in the isolated test world. The new DOM-based panel opened, left the English CC in place and produced different local Chinese lines at 70 and 126 seconds. The translated line ended eight pixels above the visible CC in both observations. No footage, audio or transcripts are redistributed.
- This was an isolated-world run of the extension scripts, separate from the real toolbar check on loopback. No ad was observed at either sample. Ads, CC off and missing CC have simulated regressions only. No broad compatibility, continuous playback, live streams, iframe, Netflix or Bilibili claim.

The previous [Ego session](EGO-QA.md) covers Wikimedia Commons. [Earlier automated QA](QA.md) is historical. No production update, website deployment or store publication.

## 0.1.2 regression coverage

The toolbar and favicon use a close crop of the Koe portrait. The popup, offline demo and preview site use the full icon with the lowercase wordmark. The package test checks the four PNG dimensions and compares the preview assets with the extension.

Five deterministic regressions use a delayed translation response and the shipped content script. They cover a seek in progress, a cue changing just after the seek, switching CC off and back on, a reused player with a different YouTube watch ID, and leaving the page. All five reproduced an obsolete line being written to the overlay before the fix. The new session checks the visible cue before accepting a reply and ends on navigation to a different video. Reopen Koe for that video.

The 0.1.1 device and language pack observations above are historical. Repeating a test on a cached pair does not measure a fresh download.

## 0.2.4 · Compare a subtitle without reopening settings

[Read Frog issue #1979](https://github.com/mengxi-ream/read-frog/issues/1979) describes a learner repeatedly opening settings to hide the translation on YouTube. In the released 0.2.3 sample, **Hide** only closed settings. Both lines stayed visible, and Alt + J was reserved for page reading. Removing the second track or stopping translation meant setting it up again.

On 2026-12-26 we tested the standalone file and the unpacked scripts in a separate Ego Lite task tab on macOS. The English-to-Chinese model was already available. No daily extension was replaced. Alt + L leaves the stable extension’s Alt + K, the reader’s Alt + J and YouTube’s C alone. There is no browser-wide shortcut registration.

- **Native tracks.** In the six-second original clip, hide the second line while playing the first cue. The next English cue arrives alone. Reveal Chinese, hide it again, and reveal the third line without pausing. While paused at 2.6 seconds, hiding and restoring the line kept the top of the English text at 518.48 CSS pixels. With settings folded, seek to 4.8 seconds and restore the current Chinese cue. Reverse the language order and seek back to 0.9 seconds. Stopping restores English to showing and Chinese to disabled.
- **Local translation.** Hide the translation, seek from 0.8 to 2.5 seconds, compare, then repeat at 4.6 seconds and return to the first cue. The browser produced different Chinese lines. The model still mistranslated “caption” as “标题” in the last sentence. Delayed success and failure, skipped requests, reuse of a translated cue and stop during a request are separate deterministic tests.
- **[MIT lecture on YouTube](https://www.youtube.com/watch?v=J7DzL2_Na80).** With visible CC already enabled, hide at 192.2 seconds and seek to 198. The translation stayed hidden until requested, then changed to a different Chinese line. Clicking the video resumed playback. Alt + L hid and restored the line during playback at about 198.6 and 201.7 seconds. After seeking back to 159 seconds, the translation changed again. CC remained enabled throughout and after stop. No ad appeared at the sampled points. These observations use isolated scripts on a public watch page. They do not establish general YouTube compatibility.
- **Input and layout.** In a local article beside the video, each shortcut affected only its own translation. A focused test field kept its value and selection. Repeat, IME and extra modifiers were exercised with synthetic key events. In a 360 × 740 desktop viewport, the panel moved below the clip and the folded button worked with Enter and Space.

The shortcut needs a key event delivered to the page. In Ego, focus on a built-in media control could keep key events inside the browser. Click the video image or use the button beside Koe. These checks do not cover a physical IME, other devices, Edge, Firefox, Linux native translation or text inside a picture-in-picture window.
