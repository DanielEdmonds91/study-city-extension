# Study City — Chrome Extension (Post-University Edition)

A fast-iterable Chrome Extension (**Manifest V3**) built cleanly around Chrome's real extension constraints — paired with an instant **Live Web Testbed** on GitHub Pages so every change can be tested in your browser with a single refresh.

> Looking for the original university capstone submission prototype? See [`DanielEdmonds91/study-city`](https://github.com/DanielEdmonds91/study-city).

---

## Try It Instantly (Zero Install)

👉 **Live Web Testbed:** https://danieledmonds91.github.io/study-city-extension/

Inside the live testbed:
- Click the **Study City icon** in the top-right toolbar to open the real **380×560 Chrome Popup** (click anywhere outside it to see Chrome's real auto-close behavior, or check **Pin popup** while testing).
- Switch between **Study notes** (`docs.google.com`), **Canvas LMS** (`canvas.aut.ac.nz`), **YouTube** (`youtube.com`), and **Your City** (`city.html`).
- Toggle **Speed: 60× Fast** or click **Skip phase** in the bottom bar to fast-forward timers, earn bricks, trigger Shadow DOM distraction banners on YouTube, and watch desktop notifications fire.

---

## How It Embraces Real Chrome MV3 Constraints

| Real Chrome Limit | How Study City Extension Handles It |
| --- | --- |
| **Popups max out at `800×600`** | Clean native popup (`380×560px max`) in [`popup.html`](popup.html) holds setup, countdown timers, and quick actions without scroll-cramped panels. |
| **Popups close when you click away** | Heavy interaction—building plots, choosing terrain, roads, and zoom—moves into a full browser tab at [`city.html`](city.html). |
| **Extensions can't pop themselves open** | Uses a live **Toolbar Icon Badge** (`25m`, `5:00`, `!`, `⏸`), **Desktop Notifications**, and a **Shadow DOM banner** (`src/content-banner.js`) injected onto distraction sites. |
| **Service workers sleep after ~30s** | [`src/engine.js`](src/engine.js) calculates bricks and countdown transitions from saved wall-clock timestamps (`lastTickAt`) synced by `chrome.alarms`. |
| **Strict MV3 Content Security Policy** | Zero inline `<script>` tags, zero `eval()`, and zero inline `on*` event attributes across all pages. |

---

## Install the Real Extension in Chrome (`chrome://extensions`)

1. Either download the **`study-city-extension` artifact** from the latest green [GitHub Actions CI run](https://github.com/DanielEdmonds91/study-city-extension/actions) (and unzip it), **or** run locally:
   ```bash
   git clone https://github.com/DanielEdmonds91/study-city-extension.git
   cd study-city-extension
   npm run build
   ```
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select either the unzipped folder (or `dist/extension` if built locally).

---

## Development

```bash
npm test    # Run engine, MV3 manifest/CSP, and popup constraint tests
npm run build  # Build dist/pages (GitHub Pages) and dist/extension (Chrome MV3 bundle)
```
