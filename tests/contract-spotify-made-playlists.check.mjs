// Specification test: playlists Spotify itself makes for one artist ("This Is X", "X Radio",
// "X Mix", by Spotify) are read as that artist's item, so they hide when X is listed (owner
// decision, 2026-12-08). Spotify's own playlists have IDs starting 37i9dQZF1; a playlist a
// person made, even with the same title, is left alone. Run from the repo root:
//   node tests/contract-spotify-made-playlists.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { el, makeDocument } = await import(process.cwd() + '/tests/dom.mjs');
const FILES = ['src/core/text.js', 'src/core/lists.js', 'src/core/match.js', 'src/page/common.js',
  'src/page/spotify.js'];
const { HM } = load(FILES, { setTimeout, clearTimeout });
const fails = [];
const J = (v) => JSON.stringify(v);
const t = (label, fn) => {
  try {
    const r = fn();
    if (r !== true) fails.push(`${label}: ${r}`);
  } catch (e) { fails.push(`${label}: threw ${e.message}`); }
};
const EMPTY = { artists: [], songs: [], keywords: [], neverSkip: [] };
const list = {
  id: 'zoundhub', name: 'Zoundhub', url: 'u', enabled: true, mode: 'act', builtIn: true,
  lastRefresh: 1, count: 1, lastError: null, artists: [{ name: 'Biscuit Beats' }],
};
const idx = HM.match.buildIndex({ filterLists: [list], user: EMPTY, site: 'spotify' });
const card = (title, playlistId, by = 'By Spotify') => el('div',
  { 'data-encore-id': 'card' },
  el('a', { href: `/playlist/${playlistId}` },
    el('span', { 'data-encore-id': 'cardTitle' }, title)),
  el('span', {}, by));
const SPOTIFY_PL = '37i9dQZF1DZ06evO4guCk6';
const PERSON_PL = '4aBcDeFgHiJkLmNoPqRsTu';
const read = (...cards) =>
  HM.spotify.readPageItems(makeDocument(el('main', {}, ...cards)), '/search/x');
const hidden = (item) => !!HM.match.matchItem(idx, item);

for (const title of ['This Is Biscuit Beats', 'Biscuit Beats Radio', 'Biscuit Beats Mix']) {
  t(`Spotify-made "${title}" is read as the artist's and hides`, () => {
    const [item] = read(card(title, SPOTIFY_PL));
    const ok = item && J(item.credits) === J(['Biscuit Beats']) && hidden(item);
    return ok || J(item && item.credits);
  });
}
t('a person\'s playlist with the same title is left alone', () => {
  const [item] = read(card('This Is Biscuit Beats', PERSON_PL, 'By Some Person'));
  return (!item || !hidden(item)) || J(item.credits);
});
t('a Spotify-made playlist for an unlisted artist shows', () => {
  const [item] = read(card('This Is Some Person', SPOTIFY_PL));
  return (item && !hidden(item)) || J(item && item.credits);
});
t('a Spotify-made playlist with another title is not read as an artist', () => {
  const [item] = read(card('Biscuit Beats Classics Weekly', SPOTIFY_PL));
  return (!item || !hidden(item)) || J(item.credits);
});

console.log(fails.length ? fails.map((f) => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
