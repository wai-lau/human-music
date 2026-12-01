#!/usr/bin/env node
// Checks the extension on the real YouTube Music and Spotify pages, signed out (the sites change
// their markup without notice; every other test uses stand-in pages). A fresh store-like copy of
// extension/ (no dev-copy marker) is loaded into a throwaway Chromium profile, downloads its lists,
// and each page is checked: a well-known AI-generated artist's items are hidden, a real band with a
// similar name and a well-known artist stay visible, and no extension error shows. Needs network.
//
//   npm run live-check            Chromium
//   npm run live-check -- --firefox   also Firefox (needs the .firefox-test download, see README)
//
// Exits 1 when a check fails. Screenshots go to test-results/live/.
import { cpSync, mkdtempSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { chromium } from 'playwright';
/* global document */ // page.evaluate runs in the page

const root = resolve(import.meta.dirname, '..');
const shots = join(root, 'test-results', 'live');
mkdirSync(shots, { recursive: true });
const withFirefox = process.argv.includes('--firefox');

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
// hidden: at least this many items hidden; none: nothing hidden; keep: text that must stay visible.
const CHECKS = [
  { name: 'ytm-ai-search', url: 'https://music.youtube.com/search?q=velvet+sundown', hidden: 3, keep: ['The Velvet Sundown Band'] },
  { name: 'ytm-person-search', url: 'https://music.youtube.com/search?q=taylor+swift', none: true },
  { name: 'spotify-ai-search', url: 'https://open.spotify.com/search/velvet%20sundown', hidden: 5, keep: ['The Jazzcasters'] },
  { name: 'spotify-person-search', url: 'https://open.spotify.com/search/taylor%20swift', none: true },
];

function storeCopy() {
  const dir = mkdtempSync(join(tmpdir(), 'hm-live-'));
  const ext = join(dir, 'extension');
  cpSync(join(root, 'extension'), ext, { recursive: true, filter: (s) => basename(s) !== 'dev-copy' });
  return { dir, ext };
}

async function inspect(page) {
  return page.evaluate(() => {
    const text = (e) => (e.innerText || '').replace(/\s+/g, ' ').trim();
    const visible = (e) => !e.closest('[data-hm-hidden]') && e.getClientRects().length > 0;
    return {
      hidden: document.querySelectorAll('[data-hm-hidden]').length,
      visibleText: [...document.querySelectorAll('a, span, div')].filter(visible).map(text).join(' | ').slice(0, 200000),
    };
  });
}

function judge(check, info, errors) {
  const problems = [];
  if (check.hidden && info.hidden < check.hidden) problems.push(`${info.hidden} hidden, expected at least ${check.hidden}`);
  if (check.none && info.hidden !== 0) problems.push(`${info.hidden} hidden, expected none`);
  for (const k of check.keep || []) if (!info.visibleText.includes(k)) problems.push(`"${k}" is not visible`);
  if (errors.length) problems.push(`extension errors: ${errors.slice(0, 2).join('; ')}`);
  return problems;
}

async function runChromium() {
  const copy = storeCopy();
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, viewport: { width: 1280, height: 900 }, locale: 'en-US', userAgent: UA,
    args: [`--disable-extensions-except=${copy.ext}`, `--load-extension=${copy.ext}`],
  });
  const rows = [];
  try {
    for (const check of CHECKS) {
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => { if (/chrome-extension:\/\/|HM\./.test(e.stack || '')) errors.push(e.message.slice(0, 160)); });
      await page.goto(check.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(25000);
      const info = await inspect(page);
      await page.screenshot({ path: join(shots, `chromium-${check.name}.png`) });
      rows.push({ browser: 'chromium', check: check.name, hidden: info.hidden, problems: judge(check, info, errors) });
      await page.close();
    }
  } finally {
    await ctx.close();
    rmSync(copy.dir, { recursive: true, force: true });
  }
  return rows;
}

async function runFirefox() {
  const base = join(root, '.firefox-test', 'firefox');
  const dirs = existsSync(base) ? readdirSync(base).sort().reverse() : [];
  const bin = dirs.map((d) => join(base, d, 'firefox', 'firefox')).find(existsSync);
  if (!bin) return [{ browser: 'firefox', check: '(setup)', hidden: '-', problems: ['no Firefox in .firefox-test'] }];
  execFileSync('bash', [join(root, 'scripts', 'build-firefox.sh')], { stdio: 'ignore' });
  const { default: puppeteer } = await import('puppeteer-core');
  const browser = await puppeteer.launch({ browser: 'firefox', executablePath: bin, headless: true, extraPrefsFirefox: { 'extensions.originControls.grantByDefault': true } });
  const rows = [];
  try {
    await browser.installExtension(join(root, 'dist', 'firefox'));
    for (const check of CHECKS) {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => { if (/moz-extension:\/\/|HM\./.test(e.stack || '')) errors.push(String(e.message).slice(0, 160)); });
      await page.setViewport({ width: 1280, height: 900 });
      await page.goto(check.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      // A fresh Firefox profile downloads the lists more slowly on its first page.
      await new Promise((r) => setTimeout(r, check === CHECKS[0] ? 60000 : 25000));
      const info = await inspect(page);
      await page.screenshot({ path: join(shots, `firefox-${check.name}.png`) });
      rows.push({ browser: 'firefox', check: check.name, hidden: info.hidden, problems: judge(check, info, errors) });
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return rows;
}

const rows = [...(await runChromium()), ...(withFirefox ? await runFirefox() : [])];
console.log('| Browser | Check | Hidden | Result |');
console.log('|---|---|---|---|');
for (const r of rows) console.log(`| ${r.browser} | ${r.check} | ${r.hidden} | ${r.problems.length ? 'FAIL: ' + r.problems.join('; ') : 'ok'} |`);
console.log(`screenshots: ${shots}`);
process.exit(rows.some((r) => r.problems.length) ? 1 : 0);
