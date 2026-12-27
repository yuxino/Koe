# Real Ego browser acceptance — 2026-12-25

Environment: user-authorized macOS Ego browser, temporary unpacked extension from the native-caption draft, actual toolbar UI rather than QA-only host permissions. Existing browser profile and other extensions were not modified; the pre-existing developer mode remained unchanged. Tests used only explicitly opened test tabs, with no paid API or account.

## Native and model
- Separate local browser page: clicked the real Translator API button on an original synthetic sentence. Availability initially downloadable; actual output was “我正在学习一门新语言。”, not mock. The browser downloaded/prepared its own model.
- The extension appeared under the browser's requested-access menu. Clicking its actual action, then Open subtitles on this tab, showed “Koe is open.” This confirms the production activeTab route, not the test-only host grant.
- Original silent garden clip with accessible English/Chinese VTT: chose both tracks, played, paused and saw the first and final cue pairs.
- Chose local Chinese, clicked Prepare local translation. Browser indicated “Local translation ready.” Native second-track selection explicitly changed to None. Actual output for “Koe keeps the original caption visible.” was “Koe 保持原始标题可见。”; semantic ambiguity was visible, not silently repaired or misrepresented. Actual slider click to 3.0 seconds changed the original to “I am learning a new language.” and the local result to “我正在学习一门新语言。”
- Stop local translation retained the original but removed model output; Stop Koe removed the overlay and restored the native English caption.

## Real external captioned page
- [Krazy Kat Bugologist (1916), silent OGV](https://commons.wikimedia.org/wiki/File:Krazy_Kat_Bugologist_1916_silent.ogv): file description confirms audio removed, twelve captions listed. Ego preview could not play that Ogg/Theora file; no claim of compatibility.
- [The Great Train Robbery (1903), WebM](https://commons.wikimedia.org/wiki/File:The_Great_Train_Robbery_(1903)_-_yt.webm): the file history shows the current version deleted an unlicensed audio track; public-domain marking and English subtitle listing were checked. Only the current audio-removed Commons version was opened, never the original YouTube source.
- Clicked the actual Wikimedia player and Koe toolbar action. Koe identified its English (en) track. Selected local Chinese; actual model preparation completed. Clicked play and received visible [Film is silent throughout] cue and model output 【影片无声无息】, then paused at 0:12. Screenshot visually inspected: original and translated lines were above the player progress bar and buttons; no overlay blocking media controls in this test. The same cue remains through the film, so this external sample does not prove multi-cue seeking (tested separately on the garden).
- Stopped Koe; overlay disappeared. Temporary extension was uninstalled, verified by searching Koe in extension management and observing no results. Test tabs and both loopback servers were closed. Browser-managed model caches were not deleted or inspected.

No YouTube, Bilibili, Netflix, broad multilingual coverage, or general compatibility claim is warranted. No store publication, legacy release changes or site deployment were made. Source evidence: the actual user-facing UI accessibility states and screenshots in the acceptance session; earlier silent operation recordings and automated reproducible tests remain available separately.
