# Koe Website — design & native-captions preview
An isolated, bilingual website prototype. This is not the deployed official website or a released extension.

## Preview
From this directory run:
```
python3 -m http.server 8771 --bind 127.0.0.1
```
Open http://127.0.0.1:8771/ (English), /zh/ (Chinese). The website is dependency-free HTML, CSS and JS. Run `python3 build_site.py` to regenerate the two localized HTML files.

The original transparent mascot PNG and optimized WebP are included. The garden artwork, six-second silent H.264 example and example VTT cues are original. No font/CDN/audio requests are required. The demo switches original/dual modes, plays/seeks a sample with genuine native tracks, and calls the shared caption core. It does not simulate an online translation request or pretend that support extends beyond the development preview.

## Before release
Verify screens in a real isolated Chrome profile: desktop 1440×900 and 1024×768, mobile 390×844 and 320×568, keyboard/tab focus, prefer-reduced-motion, Chinese/English switch, controls, cues at 0/2/4 seconds, pause, seeking, player resize. Verify actual extension installation and local Translator model on a supported desktop Chrome and real site adapters; the current site deliberately has no install button or store publishing claim. Remove noindex/robots blocking, verify official domain and canonical/hreflang/sitemap, add a confirmed store link only when appropriate, then deploy via established official project workflow. No current publication was performed.

Read RESEARCH.md for findings and the boundaries of direct visual evidence.

## Verified in isolated build
- Both HTML pages: local links/assets/anchors, unique IDs, heading, SEO and schema, alternate language links, track count, image labels and button closure passed static checks.
- Node syntax check and 9 native-caption-core unit tests passed. FFprobe reports only H.264 video, no audio stream.
- Browser runtime and visual QA initially blocked in cloud; subsequently passed local Chrome 159 at 320/390/1440 with real VTT, playback, pause, seek and keyboard actions. See ../QA.md. Production extension gesture and live sites remain unverified.

Actual Ego user-browser toolbar and model tests passed, including a real Wikimedia Commons native-caption player. See ../EGO-QA.md; YouTube/Bilibili/Netflix compatibility is not verified. Preview source CTA goes to draft PR #2 rather than stale legacy install.
