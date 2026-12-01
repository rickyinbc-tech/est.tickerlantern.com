// Meeting toolkit in a real browser: card controls, the client/advisor switch,
// the meeting builder, Present mode, the one-page recap, both languages,
// phone and tablet widths, and offline use.
//
//   npm run build && npm run preview          (serves dist on http://127.0.0.1:8764)
//   node tests/browser_meeting.mjs http://127.0.0.1:8764
//
// Needs Playwright (`npm i -D playwright` once, or set PLAYWRIGHT_DIR to a
// node_modules folder that has it) and Chrome or Chromium. CHROME_PATH picks
// a specific browser. Not part of `npm test`, which needs no browser.
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const origin = (process.argv[2] || 'http://127.0.0.1:8764').replace(/\/$/, '');
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire((process.env.PLAYWRIGHT_DIR || '/opt/npm-tools/node_modules') + '/')('playwright')); }
const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--no-sandbox'] });
let failed = 0;
const check = (label, ok, detail = '') => { console.log((ok ? 'PASS: ' : 'FAIL: ') + label + (ok || !detail ? '' : '  → ' + detail)); if (!ok) failed++; };
const text = (page, selector) => page.locator(selector).first().innerText();

async function open(context, path, wait = 250) {
  const page = await context.newPage(), problems = [];
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|inline style/.test(m.text())) problems.push(m.text()); });
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(wait);
  page.problems = problems;
  return page;
}

// ---- A card on a tablet in landscape ------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const page = await open(context, '/conversations/keep-it-in-a-gic');
  const before = await text(page, '[data-out="take"]');
  check('GIC card opens with its takeaway and chart', /\$50,000/.test(before) && await page.locator('.ml-chart svg').count() === 1);
  check('the chart fits above the fold beside the takeaway', await page.evaluate(() => { const c = document.querySelector('.ml-chart svg').getBoundingClientRect(), t = document.querySelector('.ml-take').getBoundingClientRect(); return c.top < innerHeight && c.bottom <= innerHeight + 4 && t.left > c.right - 4; }));
  check('body text is at least 18px and controls are at least 44px tall', await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-out="take"]')).fontSize) >= 18 && [...document.querySelectorAll('.ml-tools button, .ml-tools a, .ml-controls button, .tl-nav a, .tl-present')].every(b => b.getBoundingClientRect().height >= 43.5)));
  await page.fill('#in-gic-amount', '80000'); await page.locator('#in-gic-amount').blur();
  await page.locator('#in-gic-years').evaluate(node => { node.value = '10'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(200);
  const after = await text(page, '[data-out="take"]');
  check('changing the amount and years rewrites the takeaway', /\$80,000/.test(after) && /10 years/.test(after) && after !== before, after.slice(0, 90));
  check('the address carries only the changed numbers', new URL(page.url()).search === '?amount=80000&years=10', page.url());
  check('the amount field shows thousands separators', await page.inputValue('#in-gic-amount') === '80,000');
  await page.locator('[data-act="numbers"]').click();
  check('"See the numbers" opens the data table', await page.locator('#in-gic-numbers table').isVisible());
  check('advisor notes start hidden', await page.locator('[data-advisor]').first().isHidden());
  await page.locator('[data-view="advisor"]').click();
  check('Advisor view shows talking points', await page.locator('[data-advisor]').first().isVisible() && (await text(page, '[data-advisor]')).length > 200);
  await page.locator('[data-view="client"]').click();
  check('Client view hides them again', await page.locator('[data-advisor]').first().isHidden());
  // Language switch keeps the numbers.
  await page.locator('a.tl-lang').click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(200);
  const zh = await text(page, '[data-out="take"]');
  check('the Chinese edition opens at the same card with the same numbers', page.url().includes('/zh/conversations/keep-it-in-a-gic?amount=80000&years=10') && /\$80,000/.test(zh) && /[一-鿿]/.test(zh), page.url());
  await page.locator('a.tl-lang').click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(200);
  await page.locator('button[type="reset"]').click(); await page.waitForTimeout(200);
  check('Reset returns to the starting numbers and a clean address', (await text(page, '[data-out="take"]')) === before && new URL(page.url()).search === '');
  // Add to meeting, then the builder.
  await page.locator('[data-act="add"]').click();
  await page.goto(origin + '/conversations/markets-dropped', { waitUntil: 'networkidle' });
  await page.locator('[data-act="add"]').click();
  await page.goto(origin + '/meeting', { waitUntil: 'networkidle' }); await page.waitForTimeout(200);
  check('the meeting builder lists both cards in order', await page.locator('[data-agenda] li').count() === 2 && /GIC/.test(await text(page, '[data-agenda] li')));
  check('the agenda is kept in this browser only, as two card names', await page.evaluate(() => localStorage.getItem('tl-agenda')) === 'gic,drop');
  check('no script errors on the card or the builder', page.problems.length === 0, page.problems.join(' | '));
  await context.close();
}

// ---- Two taps from the home page to the "should I sell?" chart, in both languages ----
for (const [lang, path, words] of [['English', '/', /Should I sell/], ['Chinese', '/zh/', /賣出|沽/]]) {
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 } }), page = await open(context, path);
  await page.locator('a.ml-q', { hasText: words }).first().click();
  await page.waitForLoadState('networkidle');
  check(`${lang}: one tap from the home page reaches the falls-and-recoveries chart`, /markets-dropped/.test(page.url()) && await page.locator('.ml-chart svg').isVisible() && await page.locator('.ml-badge--historical').first().isVisible());
  await page.locator('[data-act="present"]').click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(300);
  check(`${lang}: the second tap puts it full screen in Present mode`, /\/present\?c=drop/.test(page.url()) && await page.locator('.ml-pstage svg').isVisible());
  await context.close();
}

// ---- Present mode ---------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 } });
  const page = await open(context, '/present?c=drop,gic~amount=80000,cpp', 400);
  check('Present mode shows the first card with no site header, footer or advisor notes', await page.locator('.tl-header, .tl-foot, [data-advisor]').count() === 0 && /Should I sell/.test(await text(page, 'h1')));
  check('Present text is at least 24px', await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('[data-out="take"]')).fontSize) >= 24));
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
  check('the right arrow moves to the next card, with its shared numbers', /GIC/.test(await text(page, 'h1')) && /\$80,000/.test(await text(page, '[data-out="take"]')) && /i=2/.test(page.url()));
  await page.keyboard.press('b'); await page.waitForTimeout(150);
  check('B blanks the screen', await page.locator('.ml-blank').isVisible());
  await page.keyboard.press('b'); await page.waitForTimeout(150);
  check('B again brings the card back', await page.locator('.ml-blank').isHidden());
  await page.keyboard.press('s'); await page.mouse.move(500, 400); await page.waitForTimeout(150);
  check('S turns the spotlight on', await page.locator('.ml-spot').isVisible());
  await page.keyboard.press('s');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
  check('the last card stays put at the end', /CPP/.test(await text(page, 'h1')) && await page.locator('[data-act="next"], .ml-pnext').first().isDisabled().catch(() => true));
  check('no script errors in Present mode', page.problems.length === 0, page.problems.join(' | '));
  await context.close();
}

// ---- Recap: one US Letter page for up to six cards ------------------------------
{
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 } }), dir = mkdtempSync(join(tmpdir(), 'tl-recap-'));
  const playlists = { first: 'cash,monthly,waiting,profile,diversify,accounts', downturn: 'drop,timing,range,ride,rebalance', gic: 'gic,cash,tenyear,sits,location', rrsp: 'accounts,monthly,waiting,location,fees', newcomer: 'accounts,cash,monthly,home,resp', pre: 'enough,cpp,income,profile,rebalance', retiree: 'last,income,cpp,ride,heirs', tallest: 'assets,range,profile,expensive,drop,enough' };
  for (const prefix of ['', '/zh']) for (const [name, cards] of Object.entries(playlists)) {
    const page = await open(context, `${prefix}/recap?c=${cards}`, 400), file = join(dir, `${name}${prefix ? '-zh' : ''}.pdf`);
    const scale = Number(await page.evaluate(() => document.querySelector('[data-recap]').style.getPropertyValue('--rs')));
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: file, format: 'Letter', printBackground: true, preferCSSPageSize: true });
    const pages = (readFileSync(file, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    check(`recap "${name}"${prefix ? ' (Chinese)' : ''} prints on one page`, pages === 1 && scale >= 0.78, `${pages} pages at ${scale}`);
    await page.close();
  }
  const page = await open(context, '/recap?c=gic~amount=80000,drop', 400);
  check('the recap shows a QR code, the numbers used and no advisor notes or input fields', await page.locator('.ml-recap__qr svg').isVisible() && /\$80,000/.test(await text(page, '.ml-recap')) && await page.locator('.ml-recap input, .ml-recap textarea, [data-advisor]').count() === 0);
  check('no script errors on the recap', page.problems.length === 0, page.problems.join(' | '));
  await context.close();
}

// ---- Phone and tablet widths: nothing runs off the side ---------------------------
for (const [name, width, height] of [['phone', 390, 844], ['small phone', 360, 740], ['tablet portrait', 820, 1180], ['tablet landscape', 1180, 820]]) {
  const context = await browser.newContext({ viewport: { width, height } }), wide = [];
  for (const path of ['/', '/zh/', '/conversations/', '/conversations/markets-dropped', '/zh/conversations/keep-it-in-a-gic', '/conversations/how-much-risk', '/conversations/are-markets-expensive', '/plan', '/markets', '/meeting', '/glossary', '/sources-and-method', '/recap?c=drop,gic,cpp', '/present?c=drop,gic', '/research/', '/zh/research/', '/research/annual-bills-sinking-fund', '/valuations', '/analysis', '/design-system']) {
    const page = await open(context, path, 150);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 1 || page.problems.length) wide.push(`${path} (${over}px${page.problems.length ? ', ' + page.problems[0].slice(0, 80) : ''})`);
    await page.close();
  }
  check(`${name} (${width}px): every page fits the width without errors`, wide.length === 0, wide.join('; '));
  await context.close();
}

// ---- Offline: install, cut the network, open pages never visited -----------------
{
  const context = await browser.newContext({ viewport: { width: 1180, height: 820 } }), page = await open(context, '/');
  const cached = await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; await new Promise(r => setTimeout(r, 6000)); const keys = await caches.keys(); return (await (await caches.open(keys[0])).keys()).length; });
  check('the offline worker saves the meeting pages on first visit', cached >= 90, `${cached} entries`);
  await context.setOffline(true);
  for (const path of ['/conversations/markets-dropped', '/zh/conversations/keep-it-in-a-gic?amount=80000', '/present?c=drop,gic,cpp&i=2', '/zh/recap?c=drop,gic', '/meeting', '/glossary']) {
    const ok = await page.goto(origin + path, { waitUntil: 'load', timeout: 15000 }).then(async response => { await page.waitForTimeout(600); return response.status() === 200 && await page.locator('h1').first().isVisible() && (/meeting|glossary/.test(path) || await page.locator('svg').first().isVisible()); }).catch(() => false);
    check(`offline: ${path} opens`, ok);
  }
  await context.close();
}

await browser.close();
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll meeting checks passed.');
process.exit(failed ? 1 : 0);
