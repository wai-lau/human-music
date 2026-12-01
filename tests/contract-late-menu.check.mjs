// Specification test: when the row menu we asked for opens only after the wait gave up, it is
// closed (Escape to that menu) instead of being left open over the queue. No menu ever: no key.
// Run from the repo root: node tests/contract-late-menu.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/page/common.js'], { setTimeout, clearTimeout });
const PC = HM.pageCommon;
const fails = [];
const t = async (label, fn) => { try { const r = await fn(); if (r !== true) fails.push(`${label}: ${r}`); } catch (e) { fails.push(`${label}: threw ${e && e.message}`); } };
const fakeMenu = () => { const keys = []; return { keys, isConnected: true, offsetParent: {}, dispatchEvent: e => keys.push(e.key) }; };
const doc = { defaultView: { KeyboardEvent: class { constructor(type, o) { Object.assign(this, o, { type }); } } } };

await t('PC.closeLateMenu exists', () => typeof PC.closeLateMenu === 'function' || typeof PC.closeLateMenu);
await t('a menu that opens late gets one Escape', async () => {
  const m = fakeMenu(); let shown = false; setTimeout(() => { shown = true; }, 200);
  const closed = await PC.closeLateMenu(doc, () => (shown ? m : null), 1000);
  return (closed === true && m.keys.join() === 'Escape') || JSON.stringify({ closed, keys: m.keys });
});
await t('no menu within the window: nothing is sent, false', async () => {
  const closed = await PC.closeLateMenu(doc, () => null, 300);
  return closed === false || String(closed);
});
await t('both adapters close a late menu on their timeout path', async () => {
  const { readFileSync } = await import('fs');
  const sp = readFileSync('extension/src/page/spotify.js', 'utf8'), yt = readFileSync('extension/src/page/ytm.js', 'utf8');
  return (/closeLateMenu/.test(sp) && /closeLateMenu/.test(yt)) || 'not wired';
});
console.log(fails.length ? fails.map(f => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
