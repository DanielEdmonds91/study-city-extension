'use strict';

const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8'
};

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/opt/google/chrome/chrome'
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync('which', [name], { encoding: 'utf8' }).trim();
      if (resolved) return resolved;
    } catch {}
  }
  throw new Error('Could not find Chrome/Chromium binary (set CHROME_BIN to override).');
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl === '/' ? 'index.html' : decodeURIComponent(cleanUrl).replace(/^\/+/, '');
      const target = path.resolve(rootDir, rel);
      if (!target.startsWith(rootDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.readFile(target, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not found');
          return;
        }
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store'
        });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, origin: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    const handlers = new Map();

    ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method && handlers.has(msg.method)) {
        for (const fn of handlers.get(msg.method)) {
          try { fn(msg.params); } catch {}
        }
      }
    });

    ws.addEventListener('error', err => reject(err));
    ws.addEventListener('open', () => {
      resolve({
        ws,
        send(method, params = {}) {
          const id = ++seq;
          return new Promise((res, rej) => {
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        on(method, fn) {
          if (!handlers.has(method)) handlers.set(method, []);
          handlers.get(method).push(fn);
        },
        close() {
          try { ws.close(); } catch {}
        }
      });
    });
  });
}

async function launchBrowserSession({ rootDir, width = 1440, height = 900 }) {
  const { server, origin } = await startStaticServer(rootDir);
  const chromeBin = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'study-city-cdp-'));

  const useGroup = process.platform !== 'win32';
  const proc = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    `--window-size=${width},${height}`,
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'], detached: useGroup });

  let cdp = null;
  try {
    const devToolsPort = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for DevTools port. stderr: ${buf}`)), 30000);
      proc.stderr.on('data', chunk => {
        buf += chunk.toString('utf8');
        const m = buf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
        if (m) {
          clearTimeout(timer);
          resolve(Number(m[1]));
        }
      });
      proc.once('exit', code => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited early (${code}). stderr: ${buf}`));
      });
    });

    let pageTarget = null;
    for (let i = 0; i < 60; i++) {
      const targets = await (await fetch(`http://127.0.0.1:${devToolsPort}/json/list`)).json();
      pageTarget = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
      if (pageTarget) break;
      await new Promise(r => setTimeout(r, 100));
    }
    if (!pageTarget) throw new Error('No page DevTools target found');

    cdp = await connectCdp(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    const pageErrors = [];
    const consoleErrors = [];
    const httpErrors = [];

    cdp.on('Runtime.exceptionThrown', p => {
      const desc = p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'Uncaught exception';
      pageErrors.push(desc);
    });
    cdp.on('Runtime.consoleAPICalled', p => {
      if (p.type === 'error') {
        const text = (p.args || []).map(a => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(text);
      }
    });
    cdp.on('Network.responseReceived', p => {
      const st = p.response?.status;
      if (st >= 400 && !p.response?.url?.includes('favicon.ico')) {
        httpErrors.push(`${st} ${p.response?.url}`);
      }
    });

    async function setViewport(w, h) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: false
      });
      await new Promise(r => setTimeout(r, 80));
    }

    async function evalJs(fnBody) {
      const res = await cdp.send('Runtime.evaluate', {
        expression: `(async () => { ${fnBody} })()`,
        awaitPromise: true,
        returnByValue: true
      });
      if (res.exceptionDetails) {
        const errText = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'JS eval error';
        throw new Error(errText);
      }
      return res.result?.value;
    }

    async function navigate(urlPath = '/') {
      const fullUrl = urlPath.startsWith('http') ? urlPath : `${origin}${urlPath}`;
      const loadPromise = new Promise(res => {
        const timer = setTimeout(res, 6000);
        cdp.on('Page.loadEventFired', () => {
          clearTimeout(timer);
          res();
        });
      });
      await cdp.send('Page.navigate', { url: fullUrl });
      await loadPromise;
      await new Promise(r => setTimeout(r, 250));
    }

    async function waitFor(fnBody, { timeoutMs = 6000, message = 'Condition timed out' } = {}) {
      const start = Date.now();
      let lastVal;
      while (Date.now() - start < timeoutMs) {
        lastVal = await evalJs(fnBody);
        if (lastVal) return lastVal;
        await new Promise(r => setTimeout(r, 50));
      }
      throw new Error(`${message} (last value: ${JSON.stringify(lastVal)})`);
    }

    async function mouseClick(x, y) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await new Promise(r => setTimeout(r, 60));
    }

    async function mouseHold(x, y, holdMs = 1700) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await new Promise(r => setTimeout(r, holdMs));
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await new Promise(r => setTimeout(r, 120));
    }

    async function typeText(text) {
      await cdp.send('Input.insertText', { text });
      await new Promise(r => setTimeout(r, 40));
    }

    async function screenshot(outPath) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
      return outPath;
    }

    async function assertClean() {
      assert.deepEqual(httpErrors, [], `Expected 0 HTTP >=400 errors, got: ${httpErrors.join(', ')}`);
      assert.deepEqual(pageErrors, [], `Expected 0 uncaught JS errors, got: ${pageErrors.join(', ')}`);
      assert.deepEqual(consoleErrors, [], `Expected 0 console errors, got: ${consoleErrors.join(', ')}`);
      const brokenImgs = await evalJs(`
        const broken = [];
        function scanDoc(doc, label) {
          if (!doc) return;
          for (const img of doc.querySelectorAll('img')) {
            const st = getComputedStyle(img);
            if (st.display === 'none' || st.visibility === 'hidden') continue;
            if (img.closest('[hidden]')) continue;
            if (!img.complete || img.naturalWidth === 0) broken.push(label + ':' + img.getAttribute('src'));
          }
          for (const fr of doc.querySelectorAll('iframe')) {
            try { scanDoc(fr.contentDocument, label + '>' + (fr.id || 'iframe')); } catch {}
          }
        }
        scanDoc(document, 'top');
        return broken;
      `);
      assert.deepEqual(brokenImgs, [], `All visible <img> elements must load cleanly: ${brokenImgs.join(', ')}`);
    }

    await setViewport(width, height);

    async function cleanShutdown() {
      try { await Promise.race([cdp?.send('Browser.close'), new Promise(r => setTimeout(r, 600))]); } catch {}
      cdp?.close();
      const exited = (proc.exitCode === null && proc.signalCode === null)
        ? new Promise(res => proc.once('exit', res))
        : Promise.resolve();
      if (proc.exitCode === null && proc.signalCode === null) {
        try {
          if (useGroup && proc.pid) process.kill(-proc.pid, 'SIGTERM');
          else proc.kill('SIGTERM');
        } catch {}
        await Promise.race([exited, new Promise(r => setTimeout(r, 600))]);
        if (proc.exitCode === null && proc.signalCode === null) {
          try {
            if (useGroup && proc.pid) process.kill(-proc.pid, 'SIGKILL');
            else proc.kill('SIGKILL');
          } catch {}
          await Promise.race([exited, new Promise(r => setTimeout(r, 400))]);
        }
      } else if (useGroup && proc.pid) {
        try { process.kill(-proc.pid, 'SIGKILL'); } catch {}
      }
      await new Promise(r => server.close(r));
      for (let i = 0; i < 10; i++) {
        try {
          fs.rmSync(userDataDir, { recursive: true, force: true });
          break;
        } catch {
          await new Promise(r => setTimeout(r, 60));
        }
      }
    }

    return {
      origin,
      setViewport,
      navigate,
      evalJs,
      waitFor,
      mouseClick,
      mouseHold,
      typeText,
      screenshot,
      assertClean,
      getErrors: () => ({ pageErrors: [...pageErrors], consoleErrors: [...consoleErrors], httpErrors: [...httpErrors] }),
      close: cleanShutdown
    };
  } catch (err) {
    cdp?.close();
    try { proc.kill('SIGKILL'); } catch {}
    await new Promise(r => server.close(r));
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }); } catch {}
    throw err;
  }
}

module.exports = { launchBrowserSession };
