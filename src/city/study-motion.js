'use strict';

globalThis.StudyCityControllers ??= {};
// Live adaptation of the approved Study City brick animation. This is a visual
// cadence (one particle/second × combo), not the economy's bricks/minute clock.
// Earnings and the balance remain exclusively owned by study-session.js.
globalThis.StudyCityControllers.studyMotion = function ({
  s, isStudyPage = () => true, isResetting = () => false,
  document = globalThis.document,
  now = () => globalThis.performance.now(),
  requestFrame = callback => globalThis.requestAnimationFrame(callback),
  cancelFrame = id => globalThis.cancelAnimationFrame(id)
}) {
  const WIDTH = 160, HEIGHT = 108, SCALE = 44 / 196, FLIGHT_Y = .16;
  const ORIGIN = {x: 80, y: 65};
  const BRICK = 'M1.13477 11.3566L23.1348 0.556641L45.1348 11.3566L23.1348 22.1566L1.13477 11.3566ZM1.13477 14.9566L21.3748 25.3966V36.5566L1.13477 25.7566V14.9566ZM24.8948 25.3966L45.1348 14.9566V25.7566L24.8948 36.5566V25.3966Z';
  const path = typeof Path2D === 'function' ? new Path2D(BRICK) : null;
  const media = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const clamp = x => Math.min(1, Math.max(0, x));
  const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const mix = (a, b, t) => a + (b - a) * t;
  const bez = (a, b, c, d, t) => {const k = 1 - t; return k*k*k*a + 3*k*k*t*b + 3*k*t*t*c + t*t*t*d;};
  const noise = n => {const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v);};
  let artwork = null, ctx = null, frameId = null, lastTime = null, phase = 0;
  let events = [], latest = null, index = 0, running = false, listening = false;
  const rate = () => Number.isFinite(s.rate) && s.rate > 0 ? s.rate : 0;
  const active = () => !!artwork && s.state === 'Study' && s.panelOpen && s.studyLeft > 0 &&
    isStudyPage() && !isResetting() && !document?.hidden && !media?.matches && rate() > 0;

  function brick(x, y, w, rotation = 0, alpha = 1, sx = 1, sy = 1) {
    if (!ctx || !path || alpha <= 0) return;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(rotation); ctx.scale(sx, sy);
    ctx.scale(w / 47, w / 47); ctx.translate(-23.5, -19);
    ctx.fillStyle = '#9A4D0F'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
    ctx.fill(path); ctx.stroke(path); ctx.restore();
  }
  function paint(time) {
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    events = events.filter(event => time - event.time < event.life);
    for (const event of events) {
      const age = (time - event.time) / 1000, u = clamp(age / (event.life / 1000));
      const n = noise(event.index * 11), side = event.index % 2 === 0 ? 1 : -1;
      const dx = side * (210 + 140 * n) * SCALE;
      const endY = ORIGIN.y - (65 + 190 * noise(event.index * 9 + 4)) * FLIGHT_Y;
      const x = bez(ORIGIN.x + side * 8 * SCALE, ORIGIN.x + side * 50 * SCALE, ORIGIN.x + dx * .8, ORIGIN.x + dx, u);
      const y = bez(ORIGIN.y - 32 * FLIGHT_Y, ORIGIN.y - (340 + 45 * n) * FLIGHT_Y, ORIGIN.y - (370 + 45 * n) * FLIGHT_Y, endY, u);
      const alpha = smooth(age / .07) * (1 - smooth((u - .48) / .52));
      const width = (76 + 10 * noise(event.index * 5)) * SCALE * mix(.76, 1, smooth(u / .18)) * mix(1, .94, u);
      brick(x, y, width, side * (.02 + .12 * u) + .05 * Math.sin(u * Math.PI * 2 + n), alpha);
    }
    // The very same event launches ONE particle and ONE single-peaked bounce.
    // Its duration is shorter than its interval, even at the live 8× maximum.
    let lift = 0, amplitude = 0;
    if (latest) {
      const u = (time - latest.time) / latest.bounceDuration;
      if (u >= 0 && u < 1) lift = Math.sin(Math.PI * u) ** 2;
      amplitude = (12 + 10 * Math.min(1, 1 / latest.rate)) * SCALE;
    }
    brick(ORIGIN.x, ORIGIN.y - amplitude * lift, 44, 0, 1, 1 - .028 * lift, 1 + .035 * lift);
  }
  function stop() {
    if (frameId !== null) cancelFrame(frameId);
    frameId = null; running = false; lastTime = null; phase = 0;
    events = []; latest = null;
    paint(now());
  }
  function frame(time) {
    frameId = null;
    if (!active() || artwork.isConnected === false) { stop(); return; }
    const elapsed = Math.max(0, time - lastTime);
    lastTime = time;
    // Never repay hidden time or stalled frames as a burst. Normal frames carry
    // fractional progress across arbitrary (including fractional) live rates.
    if (elapsed <= 250) {
      phase += elapsed / 1000 * rate();
      if (phase >= 1 - 1e-9) {
        phase = Math.max(0, phase - Math.floor(phase + 1e-9));
        const event = {time, rate: rate(), index: index++, life: (2.15 + .22 * noise((index - 1) * 7)) * 1000};
        event.bounceDuration = Math.min(620, 900 / event.rate);
        events.push(event); latest = event;
      }
    } else phase = 0;
    paint(time);
    frameId = requestFrame(frame);
  }
  function update() {
    if (!active()) { stop(); return; }
    if (running) return;
    running = true; lastTime = now();
    frameId = requestFrame(frame);
  }
  function listen(enabled) {
    if (enabled === listening) return;
    listening = enabled;
    const method = enabled ? 'addEventListener' : 'removeEventListener';
    document?.[method]?.('visibilitychange', update);
    media?.[method]?.('change', update);
  }
  function mount(panel, surface) {
    stop(); listen(false); artwork?.remove(); artwork = null; ctx = null;
    // Remove the old fixed Figma payout for every study-panel variant.
    surface.querySelector('[data-node-id="4104:12372"]')?.remove();
    if (s.state !== 'Study') return;
    const host = panel?.querySelector('[data-name$="/Earning now"]');
    if (!host || !document) return;
    artwork = document.createElement('canvas');
    artwork.className = 'study-earning-art';
    artwork.setAttribute('aria-hidden', 'true');
    artwork.setAttribute('data-brick-animation', 'continuous-v2');
    const density = Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));
    artwork.width = WIDTH * density; artwork.height = HEIGHT * density;
    ctx = artwork.getContext('2d', {alpha: true});
    ctx?.scale(density, density);
    host.append(artwork); phase = 0; index = 0;
    paint(now()); listen(true); update();
  }
  function destroy() {
    stop(); listen(false); artwork?.remove(); artwork = null; ctx = null;
  }
  return {mount, update, destroy};
};
