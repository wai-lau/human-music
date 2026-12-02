#!/usr/bin/env node
// Measures how well plain rules (no LLM) sort the labelled artists, from Deezer's public API:
// the album list gives the first release year, the busiest 12 months since 2024, and whether
// anything came out before 2020. Run from research/investigator:
//   node tools/rules-measure.mjs            fetch what is missing, then print the table
// Inputs: the local-only labelled lists in research/calibration (ai-random.json for AI;
// small-people, faceless-people and mb-people for people). The fetched features are cached in
// research/calibration/rules-cache.json (local only, like the lists: it names real artists).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const cal = resolve(import.meta.dirname, '../../calibration');
const cachePath = join(cal, 'rules-cache.json');
const read = (f) => { const d = JSON.parse(readFileSync(join(cal, f), 'utf8')); return Array.isArray(d) ? d : d.artists; };
const samples = [
  ...read('ai-random.json').map((a) => ({ name: a.name, label: 'ai' })),
  ...['small-people.json', 'faceless-people.json', 'mb-people.json'].flatMap((f) => read(f).map((a) => ({ name: a.name, label: 'people' }))),
];
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const j = await res.json();
      if (j && j.error && j.error.code === 4) { await sleep(3000); continue; } // quota: wait and retry
      return j;
    } catch { await sleep(1000); }
  }
  return null;
}

async function features(name) {
  const found = await getJson(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=25`);
  await sleep(150);
  const exact = ((found && found.data) || []).filter((a) => norm(a.name) === norm(name));
  if (exact.length !== 1) return { status: exact.length ? 'ambiguous' : 'not found' };
  const albums = await getJson(`https://api.deezer.com/artist/${exact[0].id}/albums?limit=300`);
  await sleep(150);
  const dates = ((albums && albums.data) || []).map((a) => a.release_date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (!dates.length) return { status: 'no albums' };
  const times = dates.map((d) => Date.parse(d));
  const since2024 = times.filter((t) => t >= Date.parse('2024-01-01'));
  let busiest = 0;
  for (let i = 0; i < since2024.length; i++) {
    let n = 0;
    for (let j = i; j < since2024.length && since2024[j] - since2024[i] < 365 * 864e5; j++) n++;
    busiest = Math.max(busiest, n);
  }
  return { status: 'ok', first: Number(dates[0].slice(0, 4)), before2020: Number(dates[0].slice(0, 4)) < 2020, busiest, albums: dates.length, fans: exact[0].nb_fan };
}

let fetched = 0;
for (const s of samples) {
  if (cache[s.name]) continue;
  cache[s.name] = await features(s.name);
  if (++fetched % 25 === 0) { writeFileSync(cachePath, JSON.stringify(cache)); process.stderr.write(`${fetched} fetched\n`); }
}
writeFileSync(cachePath, JSON.stringify(cache));

const rows = samples.map((s) => ({ ...s, f: cache[s.name] })).filter((r) => r.f && r.f.status === 'ok');
const by = (label) => rows.filter((r) => r.label === label);
const ai = by('ai'), people = by('people');
const count = (list, fn) => list.filter((r) => fn(r.f)).length;
const pct = (n, d) => `${n} of ${d} (${((100 * n) / Math.max(1, d)).toFixed(1)}%)`;
console.log(`labelled: ${samples.filter((s) => s.label === 'ai').length} AI, ${samples.filter((s) => s.label === 'people').length} people; one exact Deezer match with albums: ${ai.length} AI, ${people.length} people`);
for (const st of ['not found', 'ambiguous', 'no albums']) console.log(`  ${st}: ${samples.filter((s) => cache[s.name] && cache[s.name].status === st).length}`);
const RULES = [
  ['10+ albums in some 12 months since 2024', (f) => f.busiest >= 10],
  ['5+ albums in some 12 months since 2024', (f) => f.busiest >= 5],
  ['first release 2024 or later', (f) => f.first >= 2024],
  ['first release 2024+ AND 5+ albums in 12 months', (f) => f.first >= 2024 && f.busiest >= 5],
  ['first release 2024+ AND 10+ albums in 12 months', (f) => f.first >= 2024 && f.busiest >= 10],
  ['a release before 2020 (marks people)', (f) => f.before2020],
];
console.log('\n| Rule | AI caught | People caught |\n|---|---|---|');
for (const [label, fn] of RULES) console.log(`| ${label} | ${pct(count(ai, fn), ai.length)} | ${pct(count(people, fn), people.length)} |`);
