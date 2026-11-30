#!/usr/bin/env node
// Opens a page in a throwaway Firefox with the Firefox build of the extension installed,
// waits, then saves a screenshot and prints the page's console messages. For checking the
// Firefox build on real sites; nothing touches your own Firefox profile.
//
//   node scripts/firefox-drive.mjs <url> [--wait 10] [--shot out.png] [--headed]
//
// Needs a one-time Firefox download into .firefox-test (gitignored):
//   npx @puppeteer/browsers install firefox@stable --path .firefox-test
// The script rebuilds dist/firefox first (scripts/build-firefox.sh), which builds from the last
// commit: commit a change before checking it here.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
/* global document */ // page.evaluate runs in the page

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : fallback;
};
const url = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && args[i - 1] !== '--headed'));
if (!url) {
  console.error('usage: node scripts/firefox-drive.mjs <url> [--wait 10] [--shot out.png] [--headed]');
  process.exit(1);
}
const waitSeconds = Number(opt('wait', '10'));
const shot = opt('shot', join(root, 'test-results', 'firefox.png'));
const headed = args.includes('--headed');

function findFirefox() {
  const base = join(root, '.firefox-test', 'firefox');
  if (!existsSync(base)) return null;
  for (const dir of readdirSync(base).sort().reverse()) {
    const bin = join(base, dir, 'firefox', 'firefox');
    if (existsSync(bin)) return bin;
  }
  return null;
}

const executablePath = findFirefox();
if (!executablePath) {
  console.error('No Firefox in .firefox-test; run: npx @puppeteer/browsers install firefox@stable --path .firefox-test');
  process.exit(1);
}

execFileSync('bash', [join(root, 'scripts', 'build-firefox.sh')], { stdio: 'ignore' });

// Firefox treats an MV3 extension's site access as granted by the user; a real install grants
// the manifest's host permissions, so the throwaway profile does the same.
const browser = await puppeteer.launch({
  browser: 'firefox', executablePath, headless: !headed,
  extraPrefsFirefox: { 'extensions.originControls.grantByDefault': true },
});
try {
  const id = await browser.installExtension(join(root, 'dist', 'firefox'));
  console.log('installed extension', id);
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[console ' + m.type() + ']', m.text()));
  page.on('pageerror', (e) => console.log('[page error]', e.message));
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await new Promise((r) => setTimeout(r, waitSeconds * 1000));
  const marks = await page.evaluate(() => ({
    hidden: document.querySelectorAll('[data-hm-hidden]').length,
    marked: document.querySelectorAll('[data-hm-marked]').length,
    playerButtons: !!document.querySelector('.hm-player-buttons, #hm-player-buttons'),
  }));
  console.log('extension marks on the page', JSON.stringify(marks));
  await page.screenshot({ path: shot });
  console.log('screenshot', shot);
} finally {
  await browser.close();
}
