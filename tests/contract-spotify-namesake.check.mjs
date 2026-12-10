// Specification test: on Spotify, a list entry that carries a Spotify ID matches only that
// artist (owner decision, 2026-12-08). A same-named artist with a different Spotify ID is a
// namesake and plays; with no Spotify ID on the page, or an entry without one, the name decides
// as before. YouTube Music keeps name OR ID (decision 2026-11-25). Run from the repo root:
//   node tests/contract-spotify-namesake.check.mjs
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
const AI_ID = '1QN8XPVpnSWitnvYSyYbJg';
const HUMAN_ID = '5hJSEGCJsgKK3p1p0ZZTj5';
const YT_CH = 'UC' + 'a'.repeat(22);
const EMPTY = { artists: [], songs: [], keywords: [], neverSkip: [] };
const list = (artists) => ({
  id: 'zoundhub', name: 'Zoundhub', url: 'u', enabled: true, mode: 'act', builtIn: true,
  lastRefresh: 1, count: 1, lastError: null, artists,
});
const idx = (artists, site) => HM.match.buildIndex({
  filterLists: [list(artists)], user: EMPTY, site,
});
const withId = [{ name: 'Sierra Jade', spotifyId: AI_ID }];
const song = (channelIds) => ({
  title: 'S', artistLine: 'Sierra Jade', credits: ['Sierra Jade'], channelIds,
});
const card = (channelIds) => ({ title: 'Sierra Jade', credits: ['Sierra Jade'], channelIds });
const hit = (m) => (m ? 'match' : 'none');

t('Spotify song: the listed ID matches', () => {
  return hit(HM.match.matchSong(idx(withId, 'spotify'), song([AI_ID]))) === 'match' || 'none';
});
t('Spotify song: a namesake with another ID plays', () => {
  return hit(HM.match.matchSong(idx(withId, 'spotify'), song([HUMAN_ID]))) === 'none' || 'matched';
});
t('Spotify artist card: a namesake with another ID shows', () => {
  return hit(HM.match.matchItem(idx(withId, 'spotify'), card([HUMAN_ID]))) === 'none' || 'matched';
});
t('Spotify artist card: the listed ID is hidden', () => {
  return hit(HM.match.matchItem(idx(withId, 'spotify'), card([AI_ID]))) === 'match' || 'none';
});
t('Spotify, no Spotify ID on the page: the name decides', () => {
  return hit(HM.match.matchSong(idx(withId, 'spotify'), song([]))) === 'match' || 'none';
});
t('Spotify, entry without a Spotify ID: the name decides', () => {
  const i = idx([{ name: 'Sierra Jade' }], 'spotify');
  return hit(HM.match.matchSong(i, song([HUMAN_ID]))) === 'match' || 'none';
});
t('Spotify mix row: the listed AI ID among the credits still matches', () => {
  const credits = ['Sierra Jade', 'Other Act'];
  const s = { title: 'S', artistLine: credits.join(', '), credits, channelIds: [AI_ID, HUMAN_ID] };
  return hit(HM.match.matchSong(idx(withId, 'spotify'), s)) === 'match' || 'none';
});
t('YouTube Music keeps name OR ID: a channel ID on the page does not veto the name', () => {
  return hit(HM.match.matchSong(idx(withId, 'ytm'), song([YT_CH]))) === 'match' || 'none';
});
t('isSure is not fooled: a Spotify namesake never reaches a match', () => {
  const m = HM.match.matchSong(idx(withId, 'spotify'), song([HUMAN_ID]));
  return m === null || J(m);
});

console.log(fails.length ? fails.map((f) => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
