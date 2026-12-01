// Specification test: the core of local audio verdicts (design:
// docs/design/2026-12-01-local-audio-verdicts-design.md, part 1). extension/src/core/heard.js is
// an IIFE that sets globalThis.HM.heard (plain JS, no dependencies, like the other core files):
//
//   HM.heard.score(print, model) -> number 0..1
//     The model of research/investigator/src/fakeprint.mjs probability():
//     sigmoid(intercept + sum(coef[i] * (print[i] - mean[i]) / scale[i])). A print that is not 510
//     finite numbers, or a model missing a field, gives 0 (never a verdict).
//   HM.heard.record(state, { name, ids, title, score, at }) -> new state (the input is not changed)
//     state: { artists: { [key]: { name, ids: string[], songs: { [titleKey]: number }, at } } } or
//     null/undefined for empty. key = HM.text.normalize(name); titleKey = HM.text.titleKey(title).
//     Keeps the best score per distinct song; at most 10 songs per artist (the lowest-scored
//     dropped first); at most 2000 artists (the least recently updated, `at`, dropped first);
//     ids merged without duplicates. An empty name or title, or a score that is not a finite
//     number in [0, 1], leaves the state as it was.
//   HM.heard.verdict(state, name) -> { confidence, songs } | null
//     Only when two different songs each scored 0.95 or more: confidence = floor(100 x the
//     second-best score), songs = how many songs scored 0.95 or more. Else null.
//   HM.heard.list(state) -> [{ name, ids, confidence }] for every artist with a verdict.
// Run from the repo root: node tests/contract-heard.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/core/text.js', 'src/core/heard.js']);
const fails = [];
const J = v => JSON.stringify(v);
const t = (label, fn) => { try { const r = fn(); if (r !== true) fails.push(`${label}: ${r}`); } catch (e) { fails.push(`${label}: threw ${e.message}`); } };
const H = HM.heard || {};
const rec = (s, name, title, score, at = 1, ids = []) => H.record(s, { name, ids, title, score, at });

t('the module exists', () => ['score', 'record', 'verdict', 'list'].every(f => typeof H[f] === 'function') || J(Object.keys(H)));

const model = { mean: Array(510).fill(0), scale: Array(510).fill(1), coef: Array(510).fill(0), intercept: 0 };
t('score: the logistic model', () => {
  const m = { ...model, coef: Array(510).fill(0).map((_, i) => (i === 0 ? 2 : 0)), intercept: -1 };
  const p = H.score(Array(510).fill(0).map((_, i) => (i === 0 ? 1 : 0.3)), m);
  return Math.abs(p - 1 / (1 + Math.exp(-1))) < 1e-9 || p;
});
t('score: scale divides', () => {
  const m = { ...model, coef: [4, ...Array(509).fill(0)], scale: [2, ...Array(509).fill(1)], mean: [1, ...Array(509).fill(0)] };
  const p = H.score([3, ...Array(509).fill(0)], m);
  return Math.abs(p - 1 / (1 + Math.exp(-4))) < 1e-9 || p;
});
t('score: a bad print or model gives 0', () => [H.score(Array(509).fill(0), model), H.score([...Array(509).fill(0), NaN], model), H.score('x', model), H.score(Array(510).fill(0), { mean: [] })].every(p => p === 0) || 'not 0');

t('one song at 0.99 is no verdict', () => H.verdict(rec(null, 'Some Act', 'A', 0.99), 'Some Act') === null || 'verdict');
t('the same song twice counts once', () => H.verdict(rec(rec(null, 'Some Act', 'Song A', 0.99), 'Some Act', 'Song A (Lyrics)', 0.98), 'Some Act') === null || 'verdict');
t('two songs at 0.96 and 0.94 is no verdict', () => H.verdict(rec(rec(null, 'Some Act', 'A', 0.96), 'Some Act', 'B', 0.94), 'Some Act') === null || 'verdict');
t('two songs at 0.99 and 0.96: verdict at 96, 2 songs', () => J(H.verdict(rec(rec(null, 'Some Act', 'A', 0.99), 'Some Act', 'B', 0.96), 'some act')) === J({ confidence: 96, songs: 2 }) || J(H.verdict(rec(rec(null, 'Some Act', 'A', 0.99), 'Some Act', 'B', 0.96), 'some act')));
t('a song keeps its best score', () => {
  let s = rec(null, 'Some Act', 'A', 0.5); s = rec(s, 'Some Act', 'A', 0.97); s = rec(s, 'Some Act', 'A', 0.2); s = rec(s, 'Some Act', 'B', 0.95);
  return J(H.verdict(s, 'Some Act')) === J({ confidence: 95, songs: 2 }) || J(s);
});
t('record does not change its input', () => { const s = rec(null, 'Some Act', 'A', 0.5); const before = J(s); rec(s, 'Some Act', 'B', 0.99); return J(s) === before || 'mutated'; });
t('bad input leaves the state as it was', () => {
  const s = rec(null, 'Some Act', 'A', 0.5);
  return [rec(s, '', 'B', 0.99), rec(s, 'Some Act', '', 0.99), rec(s, 'Some Act', 'B', 1.5), rec(s, 'Some Act', 'B', NaN), rec(s, 'Some Act', 'B', '0.99')].every(x => J(x) === J(s)) || 'changed';
});
t('at most 10 songs per artist, lowest dropped', () => {
  let s = null;
  for (let i = 0; i < 12; i++) s = rec(s, 'Some Act', 'Song ' + i, i === 0 || i === 1 ? 0.99 : 0.1 + i / 100);
  const songs = Object.keys(s.artists['some act'].songs);
  return (songs.length === 10 && !!H.verdict(s, 'Some Act')) || J({ n: songs.length, v: H.verdict(s, 'Some Act') });
});
t('at most 2000 artists, least recently updated dropped', () => {
  let s = null;
  for (let i = 0; i < 2001; i++) s = rec(s, 'Act ' + i, 'A', 0.5, i + 1);
  const keys = Object.keys(s.artists);
  return (keys.length === 2000 && !keys.includes('act 0') && keys.includes('act 2000')) || J({ n: keys.length });
});
t('ids are merged without duplicates', () => {
  const s = rec(rec(null, 'Some Act', 'A', 0.5, 1, ['UC1']), 'Some Act', 'B', 0.5, 2, ['UC1', 'sp2']);
  return J(s.artists['some act'].ids) === J(['UC1', 'sp2']) || J(s.artists['some act'].ids);
});
t('list: only artists with a verdict', () => {
  let s = rec(rec(null, 'AI Act', 'A', 0.99, 1, ['UC9']), 'AI Act', 'B', 0.97);
  s = rec(rec(s, 'Person Act', 'A', 0.99), 'Person Act', 'B', 0.5);
  return J(H.list(s)) === J([{ name: 'AI Act', ids: ['UC9'], confidence: 97 }]) || J(H.list(s));
});
t('empty state: no verdict, empty list', () => H.verdict(null, 'X') === null && J(H.list(null)) === '[]' || 'not empty');

console.log(fails.length ? fails.map(f => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
