# Study City — Chrome Extension (MV3)

A 1-for-1 Manifest V3 adaptation of Study City (`study-city`), built to respect real Chrome Extension constraints without changing Daniel's original UI, copy, interactive 6-step City tutorial, or reward animations.

## Links
- **Live Zero-Install Web Testbed:** https://danieledmonds91.github.io/study-city-extension/
- **Repository:** https://github.com/DanielEdmonds91/study-city-extension

## How the Chrome Extension & Testbed Stay Identical
Both Chrome (`src/background.js`) and the GitHub Pages testbed (`src/testbed.js`) execute the exact same shared engine and controller:
- `src/bg-engine.js` — wall-clock sleep-surviving timers, brick minting (`10 × rate` per minute + `250` on session finish), streak progression (`1× -> 2× -> 4× -> 8×`), distraction tracking, toolbar badge state, and distraction banner visibility rules.
- `src/controller.js` — shared orchestrator wiring storage, toolbar badges, desktop notifications, tab focus switching, distraction banners, and live state broadcasts.
- `popup.html` & `src/popup-app.js` — original Figma panels, copy, 6-step City tutorial, and reward animations adapted cleanly to `400×600` (panels) and `720×600` (City view).
- `city.html` & `src/city-tab-sync.js` — same isometric city builder either embedded in the `720×600` popup or expanded into its own full browser tab (`city.html?tab=1`).
- `src/content-banner.js` — Shadow DOM distraction banner injected onto active non-study web pages.

## Chrome MV3 Constraints Handled
- **Popup size limit (`<= 800×600`):** Narrow panels render at `400×600`; the City & interactive tutorial expand to `720×600`.
- **Popup auto-close on blur:** All timers and brick accumulation live in the background controller using wall-clock timestamps and `chrome.alarms`, while the toolbar badge displays live countdowns/alerts.
- **No inline JS/event handlers:** Strict MV3 CSP compliance across `popup.html`, `city.html`, `index.html`, and `src/ext/design-templates.js`.

## Load Unpacked in Chrome
1. Run `npm run build` (generates `dist/extension`).
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `dist/extension` (or the repository root).

## Development & Tests
```bash
npm test      # Runs bg-engine, parity, manifest-mv3, and popup-limits suites
npm run build # Builds dist/pages and dist/extension and verifies MV3 assets
```
