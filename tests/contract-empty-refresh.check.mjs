// Specification test: a refresh that parses to an empty list keeps the stored copy and counts
// as a failed refresh (an error page or an empty file must not wipe a list until the next day).
// A list that was already empty may stay empty. Run from the repo root:
//   node tests/contract-empty-refresh.check.mjs
import { readFileSync } from 'fs';
import { runInContext } from 'vm';
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { fakeStorage } = await import(process.cwd() + '/tests/fakes.mjs');
const fails = [];
const J = v => JSON.stringify(v);
const t = async (label, fn) => { try { const r = await fn(); if (r !== true) fails.push(`${label}: ${r}`); } catch (e) { fails.push(`${label}: threw ${e && e.message}`); } };

function boot(storage, fetchFn) {
  const chrome = { storage: { local: storage }, runtime: { onInstalled: { addListener: () => {} }, onMessage: { addListener: () => {} } }, alarms: { create: () => {}, onAlarm: { addListener: () => {} } } };
  const exec = f => runInContext(readFileSync(process.cwd() + '/extension/src/' + f, 'utf8'), ctx);
  const ctx = load([], { importScripts: (...files) => files.forEach(exec), chrome, fetch: fetchFn, setTimeout: () => 1, clearTimeout: () => {}, Date: { now: () => 1000 } });
  exec('background.js');
  return ctx.HM;
}
const body = text => async () => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => text });
const KEY = 'hm.list.soul-over-ai';

async function seeded(firstBody) {
  const s = fakeStorage();
  const HM = boot(s, body(firstBody));
  await HM.refresher.install('install');
  return s;
}
const names = s => ((s.data[KEY] || {}).artists || []).map(a => a.name || a);
const meta = s => (s.data['hm.filterLists'] || []).find(m => m.id === 'soul-over-ai') || {};

for (const [label, text] of [['an empty JSON array', '[]'], ['an empty object list', '{"artists":[]}']]) {
  await t(`${label} keeps the stored artists and records a failure`, async () => {
    const s = await seeded(J([{ name: 'Artist A', removed: false }]));
    if (J(names(s)) !== J(['Artist A'])) return 'seed failed: ' + J(names(s));
    const before = meta(s).failures || 0;
    await boot(s, body(text)).refresher.refreshOne('soul-over-ai');
    return (J(names(s)) === J(['Artist A']) && (meta(s).failures || 0) > before && !!meta(s).lastError) || J({ names: names(s), meta: meta(s) });
  });
}
await t('a normal update still replaces the list', async () => {
  const s = await seeded(J([{ name: 'Artist A', removed: false }]));
  await boot(s, body(J([{ name: 'Artist B', removed: false }]))).refresher.refreshOne('soul-over-ai');
  return J(names(s)) === J(['Artist B']) || J(names(s));
});

console.log(fails.length ? fails.map(f => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
