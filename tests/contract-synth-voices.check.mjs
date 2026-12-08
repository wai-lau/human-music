// Specification test: synthesized voices count for nothing in a song's credits (owner decision,
// 2026-12-08). HM.lists.SYNTH_VOICES is a built-in rule list ("Synthesized voices", id
// 'synth-voices', on, act, rule: true, never fetched) with HM.lists.VOICE_NAMES (distinctive
// voice names only, Latin and Japanese: a name a real person also uses, such as Meiko or Gumi,
// is not on it) and HM.lists.VOICE_IDS (artist IDs of those voices). With the list on:
// - a voice credited with anyone else is dropped: the rest of the credits decide as usual (a
//   person plays; any listed AI artist still skips, so adding names never helps an AI artist);
// - a song credited only to voices is skipped, entry 'Synthesized voices';
// - Never skip still wins; with the list off, nothing changes from before.
// The same holds for page items (matchItem). Run from the repo root:
//   node tests/contract-synth-voices.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/core/text.js', 'src/core/lists.js', 'src/core/match.js']);
const fails = [];
const J = (v) => JSON.stringify(v);
const t = (label, fn) => {
  try {
    const r = fn();
    if (r !== true) fails.push(`${label}: ${r}`);
  } catch (e) { fails.push(`${label}: threw ${e.message}`); }
};
const MIKU_ID = '6pNgnvzBa6Bthsv8SrZJYl';
const PRODUCER_ID = '3X4oqTgdUj8lD6jT2rWd8q';
const EMPTY = { artists: [], songs: [], keywords: [], neverSkip: [] };
const entry = (n) => (n === 'Hatsune Miku' ? { name: n, spotifyId: MIKU_ID } : { name: n });
const zound = (names) => ({
  id: 'zoundhub', name: 'Zoundhub', url: 'u', enabled: true, mode: 'act', builtIn: true,
  lastRefresh: 1, count: 1, lastError: null, artists: names.map(entry),
});
const SV = HM.lists.SYNTH_VOICES;
const voices = (on = true) => (SV ? [{ ...SV, enabled: on }] : []);
const idx = (listed, { on = true, user = {} } = {}) => HM.match.buildIndex({
  filterLists: [zound(listed), ...voices(on)], user: { ...EMPTY, ...user },
});
const verdict = (i, song) => (HM.match.matchSong(i, song) ? 'skip' : 'play');
const song = (artistLine, extra = {}) => ({ title: 'S', artistLine, ...extra });

t('the rule list exists, built in, on, never fetched', () => {
  const l = HM.lists.SYNTH_VOICES;
  const ok = l && l.id === 'synth-voices' && l.name === 'Synthesized voices' && l.enabled === true
    && l.mode === 'act' && l.rule === true && l.builtIn === true;
  return ok || J(l);
});
t('voice names: Hatsune Miku in both spellings; no ambiguous names', () => {
  const n = (HM.lists.VOICE_NAMES || []).map((x) => x.toLowerCase());
  const ambiguous = ['meiko', 'gumi', 'flower', 'ia', 'kaito'].some((x) => n.includes(x));
  const ok = n.includes('hatsune miku') && n.includes('初音ミク') && n.includes('kasane teto')
    && !ambiguous && (HM.lists.VOICE_IDS || []).includes(MIKU_ID);
  return ok || J(n);
});

const DECO = ['DECO*27', 'Hatsune Miku'];
const shapes = [
  ['Miku alone', song('Hatsune Miku • Album • 2025'), 'skip'],
  ['Miku alone, Japanese name', song('初音ミク • Single'), 'skip'],
  ['two voices only', song('Hatsune Miku & Kasane Teto • Single'), 'skip'],
  ['producer + Miku, linked credits',
    song('DECO*27 & Hatsune Miku • Single', { credits: DECO }), 'play'],
  ['producer & Miku, text only', song('DECO*27 & Hatsune Miku • Single'), 'play'],
  ['producer, Miku, text only', song('DECO*27, Hatsune Miku • Single'), 'play'],
  ['producer feat. Miku', song('DECO*27 feat. Hatsune Miku • Single'), 'play'],
  ['producer + Miku by Spotify IDs',
    song('DECO*27, Hatsune Miku', { credits: DECO, channelIds: [PRODUCER_ID, MIKU_ID] }), 'play'],
];
for (const [label, s, want] of shapes) {
  t(`${label}: ${want}`, () => {
    const got = verdict(idx(['Hatsune Miku']), s);
    return got === want || 'got ' + got;
  });
}

t('a listed AI artist with Miku still skips (adding names never helps)', () => {
  const s = song('Gen Act & Hatsune Miku • Single', { credits: ['Gen Act', 'Hatsune Miku'] });
  return verdict(idx(['Hatsune Miku', 'Gen Act']), s) === 'skip' || 'played';
});
t('a listed AI artist with a person and Miku still skips', () => {
  const credits = ['Gen Act', 'Some Person', 'Hatsune Miku'];
  return verdict(idx(['Gen Act']), song(credits.join(', '), { credits })) === 'skip' || 'played';
});
t('Miku alone is skipped even when no list names Miku', () => {
  return verdict(idx([]), song('Hatsune Miku • Single')) === 'skip' || 'played';
});
t('the voice-only match names the rule list', () => {
  const m = HM.match.matchSong(idx([]), song('Hatsune Miku • Single'));
  const ok = m && m.listId === 'synth-voices' && m.listName === 'Synthesized voices'
    && m.mode === 'act';
  return ok || J(m);
});
t('Never skip on the voice wins', () => {
  const i = idx(['Hatsune Miku'], { user: { neverSkip: ['Hatsune Miku'] } });
  return verdict(i, song('Hatsune Miku • Single')) === 'play' || 'skipped';
});
t('list off: as before (producer + listed Miku skips, Miku unlisted alone plays)', () => {
  const off = idx(['Hatsune Miku'], { on: false });
  const a = verdict(off, song('DECO*27 & Hatsune Miku', { credits: DECO }));
  const b = verdict(idx([], { on: false }), song('Hatsune Miku • Single'));
  return (a === 'skip' && b === 'play') || J({ a, b });
});
t('a person named like a voice fragment is not touched (Meiko plays)', () => {
  return verdict(idx([]), song('Meiko • Album')) === 'play' || 'skipped';
});

t('page items: a Miku-only card is hidden; producer + Miku card shows', () => {
  const i = idx(['Hatsune Miku']);
  const solo = HM.match.matchItem(i, {
    title: 'Hatsune Miku', credits: ['Hatsune Miku'], channelIds: [MIKU_ID],
  });
  const mix = HM.match.matchItem(i, {
    title: 'Song', credits: DECO, names: DECO, featured: true, channelIds: [],
  });
  return (!!solo && !mix) || J({ solo, mix });
});

console.log(fails.length ? fails.map((f) => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
