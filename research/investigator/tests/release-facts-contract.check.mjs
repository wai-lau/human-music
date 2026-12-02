// Specification test: release-cadence facts, computed in code, given to the AI review as checked
// facts (decision 2026-12-01: on the labelled artists, the best such rule alone still caught 5%
// of people, so these facts never settle an artist on their own).
//
// src/releasefacts.mjs: createReleaseFacts({ fetch, linker, now }) -> { factsFor(artist) -> Promise<facts|null> }
//   linker.deezerArtistFor(artist) -> Deezer artist id or null (the same link the audio layer uses).
//   GET https://api.deezer.com/artist/<id>/albums?limit=300 (redirect 'error', credentials 'omit',
//   a timeout signal); release dates 'YYYY-MM-DD' only. One entry per release: editions of the
//   same title (deluxe, '+ bonus', bracketed parts) count once, at their earliest date; singles
//   (record_type 'single') are counted apart from albums and EPs. facts = {
//     deezerArtistId, albums: n, singles: n, firstReleaseYear: YYYY, anyReleaseBefore2020: bool,
//     busiestAlbums12MonthsSince2024, busiestSingles12MonthsSince2024: the most of that kind dated
//     2024-01-01 or later inside any 365 days }. (Corrected 2026-12-01: counting singles and
//   editions as releases made established artists look prolific.)
//   null when there is no link, no dated release, or anything fails (never throws).
// src/claude.mjs: buildPrompt(artist, evidence) with evidence.releaseFacts puts them OUTSIDE the
//   untrusted-data block, after it, on a line starting 'Checked release facts' followed by the
//   facts as JSON; without them the prompt is as before. SYSTEM_PROMPT gains one line naming
//   'Checked release facts': use them instead of estimating release dates and counts; they come
//   from the linked Deezer artist and may belong to a same-named artist, so a conflict with what
//   you find is a contradiction.
// src/worker.mjs: createWorker gains an optional releaseFacts ({ factsFor }); before the Claude
//   review it calls factsFor(artist) and passes { releaseFacts } as the evidence; a failure or
//   null passes {} (the review runs as before).
// src/main.mjs wires it with the real fetch and the same ISRC linker.
// Run from research/investigator: node tests/release-facts-contract.check.mjs
import { readFileSync } from 'node:fs';
import { run } from './harness.mjs';
import { buildPrompt, SYSTEM_PROMPT } from '../src/claude.mjs';

const J = (v) => JSON.stringify(v);
let mod = null;
try { mod = await import('../src/releasefacts.mjs'); } catch { /* missing: the cases below fail */ }

const albums = (dates) => ({ ok: true, status: 200, json: async () => ({ data: dates.map((d, i) => (typeof d === 'object' ? d : { id: i, title: 'A' + i, record_type: 'album', release_date: d })) }) });
function facts(dates, { link = 7 } = {}) {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url, init }); return albums(dates); };
  const rf = mod.createReleaseFacts({ fetch, linker: { deezerArtistFor: async () => link }, now: () => new Date('2026-12-01T00:00:00Z') });
  return rf.factsFor({ name: 'Some Act' }).then((f) => ({ f, calls }));
}

await run([
  ['the module exists', () => (mod && typeof mod.createReleaseFacts === 'function') || 'missing'],
  ['facts from the album list, with the request options', async () => {
    const { f, calls } = await facts(['2024-01-05', '2024-02-01', '2024-03-10', '2024-12-20', '2025-01-03', '2025-06-01', 'bad']);
    const okUrl = calls.length === 1 && calls[0].url === 'https://api.deezer.com/artist/7/albums?limit=300' && calls[0].init && calls[0].init.redirect === 'error' && calls[0].init.credentials === 'omit' && !!calls[0].init.signal;
    // 2024-01-05 to 2025-01-03 is 364 days (2024 is a leap year): that window holds 5 releases.
    const want = { deezerArtistId: 7, albums: 6, singles: 0, firstReleaseYear: 2024, anyReleaseBefore2020: false, busiestAlbums12MonthsSince2024: 5, busiestSingles12MonthsSince2024: 0 };
    return (okUrl && J(f) === J(want)) || J({ f, calls: calls.map((c) => c.url) });
  }],
  ['a release before 2020 is reported; releases before 2024 do not count in the busiest window', async () => {
    const { f } = await facts(['2019-05-01', '2023-12-31', '2024-06-01']);
    return (f.anyReleaseBefore2020 === true && f.firstReleaseYear === 2019 && f.busiestAlbums12MonthsSince2024 === 1) || J(f);
  }],
  ['editions of one title count once; singles are counted apart', async () => {
    const { f } = await facts([
      { title: 'Big Album', record_type: 'album', release_date: '2025-10-03' },
      { title: 'Big Album (Deluxe Edition)', record_type: 'album', release_date: '2025-10-07' },
      { title: 'Big Album + Bonus Tracks', record_type: 'album', release_date: '2025-11-07' },
      { title: 'Song One', record_type: 'single', release_date: '2025-01-01' },
      { title: 'Song Two', record_type: 'single', release_date: '2025-02-01' },
      { title: 'Small EP', record_type: 'ep', release_date: '2025-03-01' },
    ]);
    return (f.albums === 2 && f.singles === 2 && f.busiestAlbums12MonthsSince2024 === 2 && f.busiestSingles12MonthsSince2024 === 2 && f.firstReleaseYear === 2025) || J(f);
  }],
  ['a first release in 2020 is not before 2020', async () => {
    const { f } = await facts(['2020-01-01', '2024-06-01']);
    return (f.anyReleaseBefore2020 === false && f.firstReleaseYear === 2020) || J(f);
  }],
  ['no link, no dated release, or a failed fetch: null', async () => {
    const a = (await facts(['2024-01-01'], { link: null })).f;
    const b = (await facts(['bad', ''])).f;
    const rf = mod.createReleaseFacts({ fetch: async () => { throw new Error('down'); }, linker: { deezerArtistFor: async () => 7 }, now: () => new Date() });
    const c = await rf.factsFor({ name: 'X' });
    return (a === null && b === null && c === null) || J({ a, b, c });
  }],
  ['buildPrompt puts the facts after the untrusted block, and nothing without them', () => {
    const rf = { deezerArtistId: 7, albums: 6, singles: 0, firstReleaseYear: 2024, anyReleaseBefore2020: false, busiestAlbums12MonthsSince2024: 4, busiestSingles12MonthsSince2024: 0 };
    const p = buildPrompt({ name: 'Some Act' }, { releaseFacts: rf });
    const close = p.indexOf('UNTRUSTED_DATA>>>');
    const at = p.indexOf('Checked release facts');
    const plain = buildPrompt({ name: 'Some Act' }, {});
    return (close > 0 && at > close && p.slice(at).includes(J(rf)) && !plain.includes('Checked release facts')) || p;
  }],
  ['the system prompt explains the checked facts', () => /Checked release facts/.test(SYSTEM_PROMPT) || 'no line'],
  ['the worker and main.mjs wire it', () => {
    const w = readFileSync(new URL('../src/worker.mjs', import.meta.url), 'utf8');
    const m = readFileSync(new URL('../src/main.mjs', import.meta.url), 'utf8');
    return (/releaseFacts/.test(w) && /factsFor\(/.test(w) && /createReleaseFacts/.test(m)) || 'not wired';
  }],
]);
