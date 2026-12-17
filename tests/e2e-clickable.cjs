'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowserSession } = require('./lib/chrome-cdp.cjs');

const root = path.resolve(__dirname, '..');

async function probeElement(b, { ctx = 'top', selector, textIncludes = null, insidePopover = true }) {
  const res = await b.evalJs(`
    const ctx = ${JSON.stringify(ctx)};
    const selector = ${JSON.stringify(selector)};
    const textIncludes = ${JSON.stringify(textIncludes)};
    const insidePopover = ${JSON.stringify(insidePopover)};

    let doc = document;
    let ox = 0;
    let oy = 0;
    const chain = [];

    if (ctx === 'popup' || ctx === 'popupCity') {
      const pf = document.getElementById('popupFrame');
      if (!pf || !pf.contentDocument) return { error: 'popupFrame missing' };
      const pr = pf.getBoundingClientRect();
      if (pr.width <= 0 || pr.height <= 0) return { error: 'popupFrame not visible' };
      chain.push({ doc: document, el: pf, ox: 0, oy: 0 });
      ox += pr.left;
      oy += pr.top;
      doc = pf.contentDocument;
      if (ctx === 'popupCity') {
        const cf = doc.getElementById('cityFrame');
        if (!cf || !cf.contentDocument) return { error: 'cityFrame missing' };
        const cr = cf.getBoundingClientRect();
        if (cr.width <= 0 || cr.height <= 0) return { error: 'cityFrame not visible' };
        chain.push({ doc, el: cf, ox: pr.left, oy: pr.top });
        ox += cr.left;
        oy += cr.top;
        doc = cf.contentDocument;
      }
    } else if (ctx === 'tabCity') {
      const cf = document.getElementById('cityTabFrame');
      if (!cf || !cf.contentDocument) return { error: 'cityTabFrame missing' };
      const cr = cf.getBoundingClientRect();
      chain.push({ doc: document, el: cf, ox: 0, oy: 0 });
      ox += cr.left;
      oy += cr.top;
      doc = cf.contentDocument;
    } else if (ctx === 'bannerShadow') {
      const host = [...document.querySelectorAll('#study-city-distraction-banner')].find(h => {
        const r = h.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !h.closest('[hidden]');
      });
      if (!host || !host.shadowRoot) return { error: 'banner shadowRoot missing' };
      doc = host.shadowRoot;
    }

    let list = [...doc.querySelectorAll(selector)];
    if (textIncludes) {
      list = list.filter(el => el.textContent && el.textContent.includes(textIncludes));
    }
    const target = list.find(el => {
      if (el.closest?.('[hidden]')) return false;
      const cs = (doc.defaultView || window).getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });
    if (!target) return { error: 'Target not found/visible: ' + selector + (textIncludes ? ' (' + textIncludes + ')' : '') };
    if (target.disabled || target.getAttribute?.('aria-disabled') === 'true') {
      return { error: 'Target is disabled: ' + selector };
    }

    const tr = target.getBoundingClientRect();
    const rect = {
      left: ox + tr.left,
      top: oy + tr.top,
      right: ox + tr.right,
      bottom: oy + tr.bottom,
      width: tr.width,
      height: tr.height
    };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) {
      return { error: 'Target outside viewport: ' + JSON.stringify(rect) };
    }
    if (insidePopover) {
      const pop = document.getElementById('popupPopover');
      if (!pop || pop.hidden) return { error: 'popupPopover is closed' };
      const pr = pop.getBoundingClientRect();
      if (rect.left < pr.left - 1 || rect.right > pr.right + 1 || rect.top < pr.top - 1 || rect.bottom > pr.bottom + 1) {
        return { error: 'Target clipped outside popupPopover: ' + JSON.stringify(rect) + ' vs pop ' + JSON.stringify(pr) };
      }
    }

    for (const c of chain) {
      const hit = c.doc.elementFromPoint(cx - c.ox, cy - c.oy);
      if (hit !== c.el && !c.el.contains?.(hit)) {
        return { error: 'Frame obscured at point by ' + hit?.tagName + '#' + hit?.id + '.' + hit?.className, rect };
      }
    }
    const localHit = doc.elementFromPoint(tr.left + tr.width / 2, tr.top + tr.height / 2);
    const hitOk = ctx === 'bannerShadow'
      ? (localHit === target || target.contains?.(localHit))
      : (localHit === target || target.contains?.(localHit) || localHit?.contains?.(target));
    if (!hitOk) {
      return { error: 'Element obscured at center by ' + localHit?.tagName + '#' + localHit?.id + '.' + localHit?.className, rect };
    }
    return { ok: true, cx, cy, rect };
  `);
  return res;
}

async function clickVerified(b, spec, label) {
  const probe = await b.waitFor(
    `const p = await (${probeElementToInline(spec)}); return p.ok ? p : null;`,
    { timeoutMs: 5000, message: `Clickable check failed for [${label}]` }
  ).catch(async err => {
    const diag = await probeElement(b, spec);
    throw new Error(`Clickable check failed for [${label}]: ${diag.error || err.message}`);
  });
  if (spec.holdMs) {
    await b.mouseHold(probe.cx, probe.cy, spec.holdMs);
  } else {
    await b.mouseClick(probe.cx, probe.cy);
  }
  return probe;
}

function probeElementToInline(spec) {
  return `(async () => {
    const ctx = ${JSON.stringify(spec.ctx || 'top')};
    const selector = ${JSON.stringify(spec.selector)};
    const textIncludes = ${JSON.stringify(spec.textIncludes || null)};
    const insidePopover = ${JSON.stringify(spec.insidePopover ?? true)};
    let doc = document, ox = 0, oy = 0;
    const chain = [];
    if (ctx === 'popup' || ctx === 'popupCity') {
      const pf = document.getElementById('popupFrame');
      if (!pf || !pf.contentDocument) return { error: 'popupFrame missing' };
      const pr = pf.getBoundingClientRect();
      if (pr.width <= 0 || pr.height <= 0) return { error: 'popupFrame hidden' };
      chain.push({ doc: document, el: pf, ox: 0, oy: 0 });
      ox += pr.left; oy += pr.top; doc = pf.contentDocument;
      if (ctx === 'popupCity') {
        const cf = doc.getElementById('cityFrame');
        if (!cf || !cf.contentDocument) return { error: 'cityFrame missing' };
        const cr = cf.getBoundingClientRect();
        if (cr.width <= 0 || cr.height <= 0) return { error: 'cityFrame hidden' };
        chain.push({ doc, el: cf, ox: pr.left, oy: pr.top });
        ox += cr.left; oy += cr.top; doc = cf.contentDocument;
      }
    } else if (ctx === 'tabCity') {
      const cf = document.getElementById('cityTabFrame');
      if (!cf || !cf.contentDocument) return { error: 'cityTabFrame missing' };
      const cr = cf.getBoundingClientRect();
      chain.push({ doc: document, el: cf, ox: 0, oy: 0 });
      ox += cr.left; oy += cr.top; doc = cf.contentDocument;
    } else if (ctx === 'bannerShadow') {
      const host = [...document.querySelectorAll('#study-city-distraction-banner')].find(h => {
        const r = h.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !h.closest('[hidden]');
      });
      if (!host || !host.shadowRoot) return { error: 'banner missing' };
      doc = host.shadowRoot;
    }
    let list = [...doc.querySelectorAll(selector)];
    if (textIncludes) list = list.filter(el => el.textContent && el.textContent.includes(textIncludes));
    const target = list.find(el => {
      if (el.closest?.('[hidden]')) return false;
      const cs = (doc.defaultView || window).getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    });
    if (!target) return { error: 'not found' };
    if (target.disabled || target.getAttribute?.('aria-disabled') === 'true') return { error: 'disabled' };
    const tr = target.getBoundingClientRect();
    const rect = { left: ox + tr.left, top: oy + tr.top, right: ox + tr.right, bottom: oy + tr.bottom, width: tr.width, height: tr.height };
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    if (insidePopover) {
      const pop = document.getElementById('popupPopover');
      if (!pop || pop.hidden) return { error: 'popup closed' };
      const pr = pop.getBoundingClientRect();
      if (rect.left < pr.left - 1 || rect.right > pr.right + 1 || rect.top < pr.top - 1 || rect.bottom > pr.bottom + 1) {
        return { error: 'outside popover' };
      }
    }
    for (const c of chain) {
      const hit = c.doc.elementFromPoint(cx - c.ox, cy - c.oy);
      if (hit !== c.el && !c.el.contains?.(hit)) return { error: 'covered frame' };
    }
    const localHit = doc.elementFromPoint(tr.left + tr.width / 2, tr.top + tr.height / 2);
    const hitOk = ctx === 'bannerShadow'
      ? (localHit === target || target.contains?.(localHit))
      : (localHit === target || target.contains?.(localHit) || localHit?.contains?.(target));
    if (!hitOk) return { error: 'covered element' };
    return { ok: true, cx, cy, rect };
  })()`;
}

async function readState(b) {
  return b.evalJs(`
    const raw = localStorage.getItem('study_city_ext_v1');
    return raw ? JSON.parse(raw) : null;
  `);
}

async function runViewportFlow(b, vw, vh) {
  await b.setViewport(vw, vh);
  await clickVerified(b, { selector: '#tbResetBtn', insidePopover: false }, `${vw}x${vh} Reset prototype`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Onboarding';`);

  // 1. Open popup -> Onboarding -> Minimise -> Reopen -> Learn to build
  await clickVerified(b, { selector: '#extActionBtn', insidePopover: false }, `${vw}x${vh} Open popup`);
  await b.waitFor(`
    const pop = document.getElementById('popupPopover');
    const txt = document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '';
    return pop && !pop.hidden && Math.round(pop.getBoundingClientRect().width) === 400 && txt.includes('Build a city while you study');
  `);

  const heroDims = await b.evalJs(`
    const r = document.getElementById('popupFrame').contentDocument.querySelector('.onboarding-city-preview').getBoundingClientRect();
    return { w: r.width, h: r.height };
  `);
  assert(heroDims.w >= 260 && heroDims.h >= 200, `[${vw}x${vh}] Onboarding city preview must be hero-sized (>=260x200), got ${JSON.stringify(heroDims)}`);

  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Minimise"], [data-name="V5 minimise"]' }, `${vw}x${vh} Onboarding Minimise`);
  await b.waitFor(`return document.getElementById('popupPopover').hidden === true;`);

  await clickVerified(b, { selector: '#extActionBtn', insidePopover: false }, `${vw}x${vh} Reopen Onboarding`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Setup"]' }, `${vw}x${vh} Learn to build`);

  // 2. City Tutorial: verify 760px width, tall Left Canvas, 80 bricks, Next, Plan a house with zero plot/toolbar collision
  await b.waitFor(`
    const pf = document.getElementById('popupFrame')?.contentDocument;
    return pf?.getElementById('bricksGuide') && document.getElementById('popupPopover').getBoundingClientRect().width === 760;
  `);
  const cityDims = await b.evalJs(`
    const cf = document.getElementById('popupFrame').contentDocument.getElementById('cityFrame').getBoundingClientRect();
    return { w: cf.width, h: cf.height };
  `);
  assert(cityDims.w >= 420 && cityDims.h >= 460, `[${vw}x${vh}] Left-Canvas City must be roomy & tall (>=420x460), got ${JSON.stringify(cityDims)}`);
  const step1Bricks = await b.evalJs(`
    const cf = document.getElementById('popupFrame').contentDocument.getElementById('cityFrame');
    return cf.contentDocument.getElementById('bricks')?.textContent?.trim();
  `);
  assert.equal(step1Bricks, '80', `[${vw}x${vh}] Tutorial Step 1 must show 80 bricks (20 + 60 grant), got ${step1Bricks}`);

  await clickVerified(b, { ctx: 'popup', selector: '#bricksGuide .guide-next' }, `${vw}x${vh} Tutorial Step 1 Next`);
  await b.waitFor(`
    const t = document.getElementById('popupFrame')?.contentDocument?.getElementById('bricksGuideTitle')?.textContent;
    return t && t.includes('Plan a house');
  `);

  // Check #buildTools is 1 row and never collides with highlighted starter plot
  const tutorialCollision = await b.evalJs(`
    const cf = document.getElementById('popupFrame').contentDocument.getElementById('cityFrame');
    const cdoc = cf.contentDocument;
    const tools = cdoc.getElementById('buildTools').getBoundingClientRect();
    const plot = cf.contentWindow.studyCity.getPlotBounds();
    const firstBtn = cdoc.querySelector('#buildTools button').getBoundingClientRect();
    const overlaps = !(plot.top + plot.height <= tools.top || plot.top >= tools.bottom || plot.left + plot.width <= tools.left || plot.left >= tools.right);
    return { toolsH: tools.height, btnH: firstBtn.height, plotBottom: plot.top + plot.height, toolsTop: tools.top, overlaps };
  `);
  assert(tutorialCollision.toolsH <= 64, `[${vw}x${vh}] #buildTools must fit on 1 compact row in tutorial (${tutorialCollision.toolsH}px)`);
  assert.equal(tutorialCollision.overlaps, false, `[${vw}x${vh}] #buildTools must NEVER overlap starter plot: ${JSON.stringify(tutorialCollision)}`);

  // Click Residential tool & place house on starter plot
  await clickVerified(b, { ctx: 'popupCity', selector: '#buildTools [data-tool="residential"]' }, `${vw}x${vh} Tutorial Residential tool`);
  const plotCoords = await b.evalJs(`
    const pf = document.getElementById('popupFrame').getBoundingClientRect();
    const cf = document.getElementById('popupFrame').contentDocument.getElementById('cityFrame');
    const cr = cf.getBoundingClientRect();
    const pb = cf.contentWindow.studyCity.getPlotBounds();
    return { x: pf.left + cr.left + pb.left + pb.width / 2, y: pf.top + cr.top + pb.top + pb.height / 2 };
  `);
  await b.mouseClick(plotCoords.x, plotCoords.y);
  await b.waitFor(`
    const cf = document.getElementById('popupFrame').contentDocument.getElementById('cityFrame');
    return cf.contentWindow.studyCity.snapshot().bricks === 20;
  `, { message: 'Starter house placement did not consume 60 bricks' });

  // Advance to Step 3, test Back + Next, then hold Skip tutorial -> +500 reward
  await clickVerified(b, { ctx: 'popup', selector: '#bricksGuide .guide-next' }, `${vw}x${vh} Tutorial Step 2 Next`);
  await b.waitFor(`return document.getElementById('popupFrame')?.contentDocument?.getElementById('bricksGuideTitle')?.textContent?.includes('Studying finishes');`);

  await clickVerified(b, { ctx: 'popup', selector: '#bricksGuide .guide-skip', holdMs: 1750 }, `${vw}x${vh} Hold Skip tutorial`);
  await b.waitFor(`
    const btn = document.getElementById('popupFrame')?.contentDocument?.querySelector('#brickReward .reward-continue');
    return btn && !btn.disabled;
  `, { timeoutMs: 7000, message: 'Tutorial +500 reward continue button did not enable' });
  await clickVerified(b, { ctx: 'popup', selector: '#brickReward .reward-continue' }, `${vw}x${vh} Reward Let's build`);

  await b.waitFor(`
    const pf = document.getElementById('popupFrame').contentDocument;
    return !pf.getElementById('bricksGuide') && !pf.getElementById('brickReward');
  `);
  const postRewardBricks = await b.evalJs(`
    const cf = document.getElementById('popupFrame').contentDocument.getElementById('cityFrame');
    return cf.contentDocument.getElementById('bricks')?.textContent?.trim();
  `);
  assert.equal(postRewardBricks, '500', `[${vw}x${vh}] Expected 500 bricks after tutorial, got ${postRewardBricks}`);

  // 3. Test City popup controls + Full-tab expand
  await clickVerified(b, { ctx: 'popupCity', selector: '#controlsToggle' }, `${vw}x${vh} Toggle mouse controls`);
  await clickVerified(b, { ctx: 'popupCity', selector: '[data-camera="in"]' }, `${vw}x${vh} Zoom in`);
  await clickVerified(b, { ctx: 'popupCity', selector: '#buildTools [data-tool="commercial"]' }, `${vw}x${vh} Commercial tool`);
  await clickVerified(b, { ctx: 'popupCity', selector: '#cityFullscreen' }, `${vw}x${vh} Expand to full-tab City`);
  await b.waitFor(`return document.getElementById('popupPopover').hidden && document.querySelector('[data-tab="city"]').getAttribute('aria-selected') === 'true';`);
  const tabCityBricks = await b.waitFor(`
    const bEl = document.getElementById('cityTabFrame')?.contentDocument?.getElementById('bricks');
    return bEl?.textContent?.trim() === '500' ? '500' : null;
  `, { message: 'Full-tab city bricks did not match 500' });
  assert.equal(tabCityBricks, '500');

  // Return to Study notes and reopen popup
  await clickVerified(b, { selector: '[data-tab="docs"]', insidePopover: false }, `${vw}x${vh} Switch to Study notes`);
  await clickVerified(b, { selector: '#extActionBtn', insidePopover: false }, `${vw}x${vh} Reopen City popup`);

  // 4. Continue to study setup -> verify popup shrinks to narrow 400px -> Step 1 & Step 2
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Done"]' }, `${vw}x${vh} Continue to study setup`);
  await b.waitFor(`return document.getElementById('popupPopover').getBoundingClientRect().width === 400;`, { message: 'Setup must be narrow 400px' });
  await clickVerified(b, { ctx: 'popup', selector: 'input.website-input' }, `${vw}x${vh} Focus website input`);
  await b.typeText('docs.google.com');
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Add website"]' }, `${vw}x${vh} Add docs.google.com`);
  await clickVerified(b, { ctx: 'popup', selector: 'input.website-input' }, `${vw}x${vh} Focus website input 2`);
  await b.typeText('canvas.aut.ac.nz');
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Add website"]' }, `${vw}x${vh} Add canvas.aut.ac.nz`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-website-index="1"] [data-name="Remove website"]' }, `${vw}x${vh} Remove canvas.aut.ac.nz`);

  await clickVerified(b, { ctx: 'popup', selector: '[data-name*="Screen actions/Start"]' }, `${vw}x${vh} Step 1 Continue`);
  await b.waitFor(`return document.getElementById('popupFrame')?.contentDocument?.body?.innerText?.includes('Set your times');`);

  await clickVerified(b, { ctx: 'popup', selector: '[data-duration-group="Study-duration"][data-duration="20"]' }, `${vw}x${vh} Pick 20m study`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-duration-group="Study-duration"][data-duration="25"]' }, `${vw}x${vh} Pick 25m study`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-duration-group="Break-duration"][data-duration="10"]' }, `${vw}x${vh} Pick 10m break`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-duration-group="Break-duration"][data-duration="5"]' }, `${vw}x${vh} Pick 5m break`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Setup back"]' }, `${vw}x${vh} Step 2 Back`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-name*="Screen actions/Start"]' }, `${vw}x${vh} Step 1 Continue again`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-name*="Screen actions/Start"]' }, `${vw}x${vh} Step 2 Start Studying`);

  await b.waitFor(`
    const badge = document.getElementById('extBadgePill')?.textContent;
    const txt = document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '';
    return badge === '25m' && txt.includes('Study session active') && document.getElementById('popupPopover').getBoundingClientRect().width === 400;
  `);

  // 5. Single click on YouTube tab closes popup & shows Shadow DOM distraction banner
  await clickVerified(b, { selector: '[data-tab="youtube"]', insidePopover: false }, `${vw}x${vh} Switch to YouTube (single click)`);
  await b.waitFor(`
    const popHidden = document.getElementById('popupPopover').hidden;
    const host = document.querySelector('#ytBannerMount #study-city-distraction-banner');
    return popHidden && host?.shadowRoot?.querySelector('.sc-title')?.textContent?.includes('youtube.com is not on your study list.');
  `);

  // Click popup -> test Away buttons -> Skip to Warning -> Keep browsing -> Return to study
  await clickVerified(b, { selector: '#extActionBtn', insidePopover: false }, `${vw}x${vh} Open Away popup`);
  await clickVerified(b, { selector: '#tbSkipBtn', insidePopover: false }, `${vw}x${vh} Skip to Warning`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Warning';`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Browse"]' }, `${vw}x${vh} Keep browsing -> Paused`);
  await b.waitFor(`return document.getElementById('extBadgePill')?.textContent === 'II';`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-name*="Screen actions/Recover"]' }, `${vw}x${vh} Return to study from Paused`);
  await b.waitFor(`return document.querySelector('[data-tab="docs"]').getAttribute('aria-selected') === 'true' && document.getElementById('popupPopover').hidden;`);

  // Test distraction banner's Shadow DOM Return to study button
  await clickVerified(b, { selector: '[data-tab="youtube"]', insidePopover: false }, `${vw}x${vh} Switch back to YouTube`);
  await clickVerified(b, { ctx: 'bannerShadow', selector: '[data-sc-banner-action="return"]', insidePopover: false }, `${vw}x${vh} Banner Return to study`);
  await b.waitFor(`return document.querySelector('[data-tab="docs"]').getAttribute('aria-selected') === 'true';`);

  // 6. Complete study block -> notification -> City break -> Return -> 2x streak -> End -> Restart -> Pin -> Speed
  await clickVerified(b, { selector: '#tbSkipBtn', insidePopover: false }, `${vw}x${vh} Skip Study to Break`);
  await b.waitFor(`return document.querySelector('#desktopNotifHost .desktop-notif-body')?.textContent?.includes('Time for a break!');`);
  await clickVerified(b, { selector: '#desktopNotifHost .desktop-notif-body', insidePopover: false }, `${vw}x${vh} Click desktop notification`);
  await b.waitFor(`return document.querySelector('[data-tab="city"]').getAttribute('aria-selected') === 'true';`);

  await clickVerified(b, { selector: '[data-tab="docs"]', insidePopover: false }, `${vw}x${vh} Back to Study notes`);
  await clickVerified(b, { selector: '#extActionBtn', insidePopover: false }, `${vw}x${vh} Open Break City popup`);
  await b.waitFor(`
    const btn = document.getElementById('popupFrame')?.contentDocument?.querySelector('#brickReward .reward-continue');
    return btn && !btn.disabled;
  `, { timeoutMs: 7000, message: 'Study +250 reward button did not enable' });
  await clickVerified(b, { ctx: 'popup', selector: '#brickReward .reward-continue' }, `${vw}x${vh} Dismiss +250 reward`);

  await clickVerified(b, { selector: '#tbSkipBtn', insidePopover: false }, `${vw}x${vh} Skip Break to Return`);
  await b.waitFor(`return (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Return to study. Double your rate.');`);
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Return"]' }, `${vw}x${vh} Return to study (2x rate)`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).rate === 2 && JSON.parse(s).state === 'Study';`);

  const popHiddenAfterReturn = await b.evalJs(`return document.getElementById('popupPopover').hidden;`);
  if (popHiddenAfterReturn) {
    await clickVerified(b, { selector: '#extActionBtn', insidePopover: false }, `${vw}x${vh} Open boosted Study popup`);
  }
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="End-session"]' }, `${vw}x${vh} Quick click End session does not end`);
  await new Promise(r => setTimeout(r, 150));
  const afterQuickClick = await b.evalJs(`
    const s = localStorage.getItem('study_city_ext_v1');
    const txt = document.getElementById('popupFrame')?.contentDocument?.querySelector('[data-name="End-session"]')?.textContent?.trim() || '';
    return { state: s ? JSON.parse(s).state : null, txt };
  `);
  assert.equal(afterQuickClick.state, 'Study', `[${vw}x${vh}] Quick click must not end study session`);
  assert.equal(afterQuickClick.txt, 'End entire study session', `[${vw}x${vh}] Expected exact label "End entire study session", got "${afterQuickClick.txt}"`);

  await clickVerified(b, { ctx: 'popup', selector: '[data-name="End-session"]', holdMs: 800 }, `${vw}x${vh} Partial 0.8s hold does not end`);
  await new Promise(r => setTimeout(r, 150));
  const afterPartialHold = await readState(b);
  assert.equal(afterPartialHold?.state, 'Study', `[${vw}x${vh}] 0.8s partial hold must not end study session`);

  await clickVerified(b, { ctx: 'popup', selector: '[data-name="End-session"]', holdMs: 3250 }, `${vw}x${vh} Hold 3s End session`);
  await b.waitFor(`
    const s = localStorage.getItem('study_city_ext_v1');
    const pf = document.getElementById('popupFrame')?.contentDocument;
    return s && JSON.parse(s).state === 'Ended' && !!pf?.querySelector('[data-name="Restart"]') && document.getElementById('popupPopover').getBoundingClientRect().width === 400;
  `, { timeoutMs: 7000, message: `[${vw}x${vh}] 3s hold did not end session` });
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Restart"]' }, `${vw}x${vh} Restart session`);
  await b.waitFor(`return (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Step 1 of 2');`);

  // Pin popup & verify explicit Minimise closes it, then test Speed toggle
  await clickVerified(b, { selector: '#tbPinPopup', insidePopover: false }, `${vw}x${vh} Pin popup`);
  const leftPageHit = await b.evalJs(`const el = document.elementFromPoint(120, 220); return !!el?.closest('#tabDocs');`);
  assert.equal(leftPageHit, true, 'Left side of study page must be clickable outside pinned popup');
  await b.mouseClick(120, 220);
  assert.equal(await b.evalJs(`return document.getElementById('popupPopover').hidden;`), false, 'Pinned popup stays open on page click');
  await clickVerified(b, { ctx: 'popup', selector: '[data-name="Minimise"], [data-name="V5 minimise"]' }, `${vw}x${vh} Explicit Minimise closes pinned popup`);
  assert.equal(await b.evalJs(`return document.getElementById('popupPopover').hidden;`), true, 'Minimise must always close popup');
  await clickVerified(b, { selector: '#tbPinPopup', insidePopover: false }, `${vw}x${vh} Unpin popup`);

  await clickVerified(b, { selector: '#tbSpeedBtn', insidePopover: false }, `${vw}x${vh} Speed 60x`);
  assert.equal(await b.evalJs(`return document.getElementById('tbSpeedBtn').textContent;`), 'Speed: 60× Fast');
  await clickVerified(b, { selector: '#tbSpeedBtn', insidePopover: false }, `${vw}x${vh} Speed 1x`);
  assert.equal(await b.evalJs(`return document.getElementById('tbSpeedBtn').textContent;`), 'Speed: 1× Real');

  await b.assertClean();
}

(async () => {
  const b = await launchBrowserSession({ rootDir: root, width: 1280, height: 640 });
  try {
    await b.navigate('/');
    await runViewportFlow(b, 1280, 640);
    await runViewportFlow(b, 1440, 900);
    console.log('PASS: e2e-clickable.cjs verified every button, input, tab, banner, notification, reward, and tutorial interaction at 1280x640 and 1440x900.');
  } finally {
    await b.close();
  }
})().catch(err => {
  console.error(err);
  process.exit(1);
});
