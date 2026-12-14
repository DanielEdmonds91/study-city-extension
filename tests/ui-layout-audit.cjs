'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { launchBrowserSession } = require('./lib/chrome-cdp.cjs');

const root = path.resolve(__dirname, '..');

async function auditCurrentScreen(b, screenLabel, { expectedWidth = null, expectCity = false, expectTutorial = false, expectBanner = false } = {}) {
  const report = await b.evalJs(`
    const screenLabel = ${JSON.stringify(screenLabel)};
    const expectedWidth = ${JSON.stringify(expectedWidth)};
    const expectCity = ${JSON.stringify(expectCity)};
    const expectTutorial = ${JSON.stringify(expectTutorial)};
    const expectBanner = ${JSON.stringify(expectBanner)};

    const issues = [];
    const pop = document.getElementById('popupPopover');
    const pf = document.getElementById('popupFrame');
    const pdoc = pf?.contentDocument;
    if (!pop || pop.hidden || !pdoc) {
      return { issues: ['popupPopover is not open during audit of ' + screenLabel] };
    }
    const pr = pop.getBoundingClientRect();
    if (pr.width > 800 || pr.height > 600) {
      issues.push('Popup exceeds Chrome 800x600 cap: ' + pr.width + 'x' + pr.height);
    }
    if (expectedWidth !== null && Math.round(pr.width) !== expectedWidth) {
      issues.push('Unexpected popup width ' + Math.round(pr.width) + 'px !== ' + expectedWidth + 'px');
    }

    const panel = pdoc.getElementById('studyPanel');
    if (panel) {
      if (panel.scrollWidth > panel.clientWidth + 2) {
        issues.push('#studyPanel horizontal overflow: ' + panel.scrollWidth + ' > ' + panel.clientWidth);
      }
      const pcs = pdoc.defaultView.getComputedStyle(panel);
      if (parseFloat(pcs.paddingLeft) < 12 || parseFloat(pcs.paddingTop) < 12) {
        issues.push('#studyPanel outer padding too tight: ' + pcs.paddingLeft + ' / ' + pcs.paddingTop);
      }
    }

    function parseRgb(str) {
      const m = /rgba?\\(\\s*(\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\s*\\)/.exec(str || '');
      if (!m) return null;
      return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
    }
    function compositeBg(el, doc) {
      const r = el.getBoundingClientRect();
      const stack = (r.width > 0 && r.height > 0 && typeof doc.elementsFromPoint === 'function')
        ? doc.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        : [];
      const idx = stack.indexOf(el);
      const chain = [];
      if (idx >= 0) {
        for (let i = idx; i < stack.length; i++) chain.push(stack[i]);
      } else {
        for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) chain.push(cur);
      }
      const layers = [];
      for (const cur of chain) {
        const bg = parseRgb(doc.defaultView.getComputedStyle(cur).backgroundColor);
        if (bg && bg.a > 0.02) layers.push(bg);
      }
      let out = { r: 255, g: 255, b: 255 };
      for (let i = layers.length - 1; i >= 0; i--) {
        const l = layers[i];
        out = {
          r: l.r * l.a + out.r * (1 - l.a),
          g: l.g * l.a + out.g * (1 - l.a),
          b: l.b * l.a + out.b * (1 - l.a)
        };
      }
      return out;
    }
    function lum({ r, g, b }) {
      const f = v => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    }
    function contrast(fg, bg) {
      const l1 = lum(fg), l2 = lum(bg);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    // Audit visible controls & text inside popupDocument
    const visibleControls = [...pdoc.querySelectorAll('button, [role="button"], input, a[data-name]')].filter(el => {
      if (el.closest('[hidden]') || el.closest('[inert]')) return false;
      const cs = pdoc.defaultView.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });

    for (const el of visibleControls) {
      const r = el.getBoundingClientRect();
      const absLeft = pr.left + r.left;
      const absTop = pr.top + r.top;
      const absRight = pr.left + r.right;
      const absBottom = pr.top + r.bottom;
      if (absLeft < pr.left - 1 || absRight > pr.right + 1 || absTop < pr.top - 1 || absBottom > pr.bottom + 1) {
        issues.push('Control clipped outside popup (' + (el.dataset.name || el.className || el.tagName) + '): ' + JSON.stringify(r));
      }
      if (!el.matches('[data-name*="Remove"], .close') && r.height < 28) {
        issues.push('Short hit target height (' + r.height + 'px): ' + (el.textContent.trim() || el.dataset.name));
      }
    }

    const endBtn = panel?.querySelector('[data-name="End-session"]');
    if (endBtn && !endBtn.closest('[hidden]')) {
      const ecs = pdoc.defaultView.getComputedStyle(endBtn);
      if (ecs.display !== 'none' && ecs.visibility !== 'hidden' && !endBtn.classList.contains('sc-hold-end')) {
        issues.push('End-session button missing .sc-hold-end class on ' + screenLabel);
      }
    }

    // Check Onboarding / Ended hero preview & 3-step cards
    if (panel?.querySelector('.onboarding-city-preview')) {
      const prev = panel.querySelector('.onboarding-city-preview').getBoundingClientRect();
      if (prev.width < 260 || prev.height < 200) {
        issues.push('Hero city preview too small (' + Math.round(prev.width) + 'x' + Math.round(prev.height) + ')');
      }
      const stageEl = panel.querySelector('.sc-hero-stage');
      if (stageEl) {
        const sr = stageEl.getBoundingClientRect();
        if (sr.width <= sr.height) {
          issues.push('Hero stage must be landscape (width > height), got ' + Math.round(sr.width) + 'x' + Math.round(sr.height));
        }
      }
      const stepsEl = panel.querySelector('.sc-steps');
      if (stepsEl) {
        const str = stepsEl.getBoundingClientRect();
        if (str.width < panel.clientWidth * 0.8) {
          issues.push('Bottom step strip must span full panel width, got ' + Math.round(str.width) + ' < ' + Math.round(panel.clientWidth * 0.8));
        }
      }
      const ctaWrap = panel.querySelector('.sc-hero-cta');
      const prevSib = ctaWrap?.previousElementSibling;
      if (ctaWrap && prevSib) {
        const gap = ctaWrap.getBoundingClientRect().top - prevSib.getBoundingClientRect().bottom;
        if (gap > 48) {
          issues.push('Hero CTA detached from copy above it (' + Math.round(gap) + 'px > 48px)');
        }
      }
      const cta = panel.querySelector('[data-name="Setup"], [data-name="Restart"]')?.getBoundingClientRect();
      if (cta) {
        const overlapsCta = !(prev.right <= cta.left + 1 || prev.left >= cta.right - 1 || prev.bottom <= cta.top + 1 || prev.top >= cta.bottom - 1);
        if (overlapsCta) {
          issues.push('City preview overlaps primary button');
        }
      }
      const imgs = [...panel.querySelectorAll('[data-name$="illustration"] img')];
      for (const img of imgs) {
        const ir = img.getBoundingClientRect();
        if (ir.width < 20 || ir.height < 20 || !img.complete || img.naturalWidth === 0) {
          issues.push('Onboarding step card icon missing/small: ' + img.src);
        }
      }
    }

    // Check tall Left-Canvas City vs Right Control Rail separation
    if (expectCity) {
      const cf = pdoc.getElementById('cityFrame');
      const rail = panel?.querySelector('.sc-city-rail');
      const actions = panel?.querySelector('[data-name="Break actions"]');
      if (cf) {
        const cr = cf.getBoundingClientRect();
        if (cr.height < 460) {
          issues.push('#cityFrame height too shallow (' + Math.round(cr.height) + 'px < 460px)');
        }
        for (const target of [rail, actions].filter(Boolean)) {
          const tr = target.getBoundingClientRect();
          const overlaps = !(cr.right <= tr.left + 1 || cr.left >= tr.right - 1 || cr.bottom <= tr.top + 1 || cr.top >= tr.bottom - 1);
          if (overlaps) {
            issues.push('#cityFrame overlaps right rail / Break actions');
          }
        }
      }
    }

    // Check Tutorial step 2 plot vs #buildTools overlap & tutorial card inside right rail
    if (expectTutorial) {
      const guideCard = pdoc.getElementById('bricksGuide')?.querySelector('.bricks-guide-card');
      const cf = pdoc.getElementById('cityFrame');
      const bricks = panel?.querySelector('[data-name$="/Bricks"]');
      if (!guideCard) issues.push('Missing .bricks-guide-card in tutorial');
      else {
        const gcr = guideCard.getBoundingClientRect();
        if (gcr.right > pr.width + 1 || gcr.bottom > pr.height + 1) {
          issues.push('Tutorial card outside popup: ' + JSON.stringify(gcr));
        }
        if (cf) {
          const cr = cf.getBoundingClientRect();
          if (gcr.left < cr.right - 1) {
            issues.push('Tutorial card overlaps #cityFrame: ' + gcr.left + ' < ' + cr.right);
          }
        }
        if (bricks) {
          const br = bricks.getBoundingClientRect();
          if (gcr.top < br.bottom + 4) {
            issues.push('Tutorial card too close/overlaps brick counter: ' + gcr.top + ' < ' + (br.bottom + 4));
          }
        }
      }
      const cdoc = cf?.contentDocument;
      const tools = cdoc?.getElementById('buildTools')?.getBoundingClientRect();
      const plot = cf?.contentWindow?.studyCity?.getPlotBounds?.();
      if (tools && plot) {
        if (tools.height > 64) issues.push('Tutorial #buildTools wrapped tall: ' + tools.height + 'px');
        const overlaps = !(plot.top + plot.height <= tools.top || plot.top >= tools.bottom || plot.left + plot.width <= tools.left || plot.left >= tools.right);
        if (overlaps) issues.push('Tutorial starter plot intersects #buildTools');
      }
    }

    // Check stacked/row action button spacing
    const actionWrap = panel?.querySelector('[data-name="V5 actions"], [data-name*="Action groups/"], [data-name="Break actions"]');
    if (actionWrap) {
      const wcs = pdoc.defaultView.getComputedStyle(actionWrap);
      const isRow = (wcs.flexDirection || '').startsWith('row');
      const btns = [...actionWrap.children].filter(c => c.getBoundingClientRect().height > 0 && pdoc.defaultView.getComputedStyle(c).display !== 'none');
      for (let i = 1; i < btns.length; i++) {
        const prev = btns[i - 1].getBoundingClientRect();
        const cur = btns[i].getBoundingClientRect();
        if (isRow && Math.abs(cur.top - prev.top) < 4) {
          if (cur.left - prev.right < 3) {
            issues.push('Tight horizontal action spacing (' + (cur.left - prev.right).toFixed(1) + 'px) between buttons');
          }
        } else if (cur.top - prev.bottom < 3) {
          issues.push('Tight vertical action spacing (' + (cur.top - prev.bottom).toFixed(1) + 'px) between buttons');
        }
      }
    }

    // Font loading & readability/contrast audit
    if (pdoc.fonts?.ready) await pdoc.fonts.ready;
    if (pdoc.fonts && pdoc.fonts.status !== 'loaded') {
      issues.push('Popup fonts not finished loading: ' + pdoc.fonts?.status);
    }
    const textEls = [...pdoc.querySelectorAll('h1,h2,h3,p,button,label,span,a')].filter(el => {
      if (el.closest('[hidden], [inert], .sr-only, [aria-hidden="true"], :disabled, [aria-disabled="true"]')) return false;
      const directText = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue.trim()).join('');
      if (!directText) return false;
      const cs = pdoc.defaultView.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    for (const el of textEls) {
      const cs = pdoc.defaultView.getComputedStyle(el);
      const fsPx = parseFloat(cs.fontSize);
      const fw = parseFloat(cs.fontWeight) || 400;
      if (fsPx < 11.5) issues.push('Tiny font ' + fsPx + 'px on "' + el.textContent.trim().slice(0, 30) + '"');
      const fg = parseRgb(cs.color);
      if (fg && fg.a > 0.5) {
        const bg = compositeBg(el, pdoc);
        const ratio = contrast(fg, bg);
        const minReq = (fsPx >= 18 || (fsPx >= 14 && fw >= 600)) ? 3.0 : 4.3;
        if (ratio < minReq) {
          issues.push('Low contrast ' + ratio.toFixed(2) + ' < ' + minReq + ' on "' + el.textContent.trim().slice(0, 24) + '"');
        }
      }
    }

    if (expectBanner) {
      const host = [...document.querySelectorAll('#study-city-distraction-banner')].find(h => h.getBoundingClientRect().height > 0);
      if (!host?.shadowRoot?.querySelector('.sc-banner')) {
        issues.push('Expected Shadow DOM banner missing');
      }
    }

    return { issues, width: pr.width, height: pr.height };
  `);

  assert.deepEqual(report.issues, [], `[${screenLabel}] Layout audit failures:\n  - ${report.issues.join('\n  - ')}`);
}

async function auditViewport(b, vw, vh) {
  await b.setViewport(vw, vh);
  await b.evalJs(`document.getElementById('tbResetBtn').click();`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Onboarding';`);
  await b.evalJs(`if (document.getElementById('popupPopover').hidden) document.getElementById('extActionBtn').click();`);
  await b.waitFor(`return !document.getElementById('popupPopover').hidden && (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Build a city');`);

  await auditCurrentScreen(b, `${vw}x${vh} Onboarding`, { expectedWidth: 760 });

  // Learn to build -> Tutorial Step 1 -> Step 2
  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name="Setup"]').click();`);
  await b.waitFor(`return document.getElementById('popupFrame')?.contentDocument?.getElementById('bricksGuide');`);
  await auditCurrentScreen(b, `${vw}x${vh} Tutorial Step 1 Bricks`, { expectedWidth: 760, expectTutorial: true });

  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('#bricksGuide .guide-next').click();`);
  await b.waitFor(`return document.getElementById('popupFrame')?.contentDocument?.getElementById('bricksGuideTitle')?.textContent?.includes('Plan a house');`);
  await new Promise(r => setTimeout(r, 150));
  await auditCurrentScreen(b, `${vw}x${vh} Tutorial Step 2 Plan a house`, { expectedWidth: 760, expectTutorial: true });

  // Skip hold -> Reward -> Post-tutorial City
  const skipRect = await b.evalJs(`
    const pr = document.getElementById('popupFrame').getBoundingClientRect();
    const r = document.getElementById('popupFrame').contentDocument.querySelector('#bricksGuide .guide-skip').getBoundingClientRect();
    return { x: pr.left + r.left + r.width / 2, y: pr.top + r.top + r.height / 2 };
  `);
  await b.mouseHold(skipRect.x, skipRect.y, 1750);
  await b.waitFor(`const btn = document.getElementById('popupFrame')?.contentDocument?.querySelector('#brickReward .reward-continue'); return btn && !btn.disabled;`, { timeoutMs: 7000 });
  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('#brickReward .reward-continue').click();`);
  await b.waitFor(`return !document.getElementById('popupFrame')?.contentDocument?.getElementById('bricksGuide') && !document.getElementById('popupFrame')?.contentDocument?.getElementById('brickReward');`);
  await auditCurrentScreen(b, `${vw}x${vh} Post-tutorial City`, { expectedWidth: 760, expectCity: true });

  // Setup Step 1 -> Step 2 -> Study
  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name="Done"]').click();`);
  await b.waitFor(`return (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Step 1 of 2') && document.getElementById('popupPopover').getBoundingClientRect().width === 400;`);
  await auditCurrentScreen(b, `${vw}x${vh} Setup Step 1`, { expectedWidth: 400 });

  await b.evalJs(`
    const pd = document.getElementById('popupFrame').contentDocument;
    const inp = pd.querySelector('input.website-input');
    inp.value = 'docs.google.com';
    pd.querySelector('[data-name="Add website"]').click();
  `);
  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name*="Screen actions/Start"]').click();`);
  await b.waitFor(`return (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Set your times');`);
  await auditCurrentScreen(b, `${vw}x${vh} Setup Step 2`, { expectedWidth: 400 });

  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name*="Screen actions/Start"]').click();`);
  await b.waitFor(`return (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Study session active');`);
  await auditCurrentScreen(b, `${vw}x${vh} Active Study`, { expectedWidth: 400 });

  // YouTube tab -> Banner + Away -> Warning -> Paused
  await b.evalJs(`document.querySelector('[data-tab="youtube"]').click();`);
  await b.waitFor(`return document.querySelector('#ytBannerMount #study-city-distraction-banner');`);
  await b.evalJs(`document.getElementById('extActionBtn').click();`);
  await b.waitFor(`return !document.getElementById('popupPopover').hidden && (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Study paused');`);
  await auditCurrentScreen(b, `${vw}x${vh} Away screen`, { expectedWidth: 400, expectBanner: true });

  await b.evalJs(`document.getElementById('tbSkipBtn').click();`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Warning';`);
  await auditCurrentScreen(b, `${vw}x${vh} Warning screen`, { expectedWidth: 400, expectBanner: true });

  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name="Browse"]').click();`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Paused';`);
  await auditCurrentScreen(b, `${vw}x${vh} Paused screen`, { expectedWidth: 400 });

  // Recover -> Study -> Skip to Break -> City Break -> Return -> Ended
  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name*="Screen actions/Recover"]').click();`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Study';`);
  await b.evalJs(`document.getElementById('tbSkipBtn').click();`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'City' && JSON.parse(s).cityFrom === 'Break';`);
  await b.evalJs(`document.getElementById('extActionBtn').click();`);
  await b.waitFor(`const btn = document.getElementById('popupFrame')?.contentDocument?.querySelector('#brickReward .reward-continue'); return btn && !btn.disabled;`, { timeoutMs: 7000 });
  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('#brickReward .reward-continue').click();`);
  await b.waitFor(`return !document.getElementById('popupFrame')?.contentDocument?.getElementById('brickReward') && document.getElementById('popupPopover').getBoundingClientRect().width === 760;`);
  await auditCurrentScreen(b, `${vw}x${vh} City Break screen`, { expectedWidth: 760, expectCity: true });

  await b.evalJs(`document.getElementById('tbSkipBtn').click();`);
  await b.waitFor(`return (document.getElementById('popupFrame')?.contentDocument?.body?.innerText || '').includes('Return to study. Double your rate.') && document.getElementById('popupPopover').getBoundingClientRect().width === 400;`);
  await auditCurrentScreen(b, `${vw}x${vh} Return takeover screen`, { expectedWidth: 400 });

  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name="Return"]').click();`);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Study';`);
  await b.evalJs(`if (document.getElementById('popupPopover').hidden) document.getElementById('extActionBtn').click();`);
  await b.waitFor(`return !document.getElementById('popupPopover').hidden;`);
  await b.evalJs(`document.getElementById('popupFrame').contentDocument.querySelector('[data-name="End-session"]').click();`);
  await new Promise(r => setTimeout(r, 150));
  const stillStudying = await b.evalJs(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Study';`);
  assert.equal(stillStudying, true, `[${vw}x${vh}] Quick .click() on End-session must not end session`);
  const endRect = await b.evalJs(`
    const pr = document.getElementById('popupFrame').getBoundingClientRect();
    const r = document.getElementById('popupFrame').contentDocument.querySelector('[data-name="End-session"]').getBoundingClientRect();
    return { x: pr.left + r.left + r.width / 2, y: pr.top + r.top + r.height / 2 };
  `);
  await b.mouseHold(endRect.x, endRect.y, 3250);
  await b.waitFor(`const s = localStorage.getItem('study_city_ext_v1'); return s && JSON.parse(s).state === 'Ended' && !!document.getElementById('popupFrame')?.contentDocument?.querySelector('[data-name="Restart"]') && document.getElementById('popupPopover').getBoundingClientRect().width === 760;`, { timeoutMs: 7000 });
  await auditCurrentScreen(b, `${vw}x${vh} Ended screen`, { expectedWidth: 760 });

  await b.assertClean();
}

(async () => {
  const b = await launchBrowserSession({ rootDir: root, width: 1280, height: 640 });
  try {
    await b.navigate('/');
    await auditViewport(b, 1280, 640);
    await auditViewport(b, 1440, 900);
    console.log('PASS: ui-layout-audit.cjs verified spacing, zero clipping/overlap, contrast, and typography across all 13 screens at 1280x640 and 1440x900.');
  } finally {
    await b.close();
  }
})().catch(err => {
  console.error(err);
  process.exit(1);
});
