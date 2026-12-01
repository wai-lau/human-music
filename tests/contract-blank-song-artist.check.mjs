// Specification test: a song entry whose artist field is present but blank or not text never
// becomes a title-only entry (which would skip every artist's song with that title). Such an
// entry is dropped, on import and in the match index. A title-only entry (artist null or
// missing) still works as before. Run from the repo root:
//   node tests/contract-blank-song-artist.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/core/text.js', 'src/core/lists.js', 'src/core/match.js']);
const fails = [];
const J = v => JSON.stringify(v);
const t = (label, fn) => { try { const r = fn(); if (r !== true) fails.push(`${label}: ${r}`); } catch (e) { fails.push(`${label}: threw ${e.message}`); } };
const EMPTY = { artists: [], songs: [], keywords: [], neverSkip: [] };
const idx = songs => HM.match.buildIndex({ filterLists: [], user: { ...EMPTY, songs } });
const hit = (i, title, artistLine) => HM.match.matchSong(i, { title, artistLine });

for (const artist of ['', '   ', 5, {}, []]) {
  t(`index: artist ${J(artist)} does not match another artist's "Hello"`, () => hit(idx([{ title: 'Hello', artist }]), 'Hello', 'Adele') === null || 'matched');
}
t('index: a title-only entry (artist null) still matches by title', () => !!hit(idx([{ title: 'Hello', artist: null }]), 'Hello', 'Adele') || 'no match');
t('index: a title-only entry (no artist field) still matches by title', () => !!hit(idx([{ title: 'Hello' }]), 'Hello', 'Adele') || 'no match');
t('index: an entry with a real artist matches only that artist', () => (!!hit(idx([{ title: 'Hello', artist: 'Some Act' }]), 'Hello', 'Some Act') && hit(idx([{ title: 'Hello', artist: 'Some Act' }]), 'Hello', 'Adele') === null) || 'wrong');

const backup = songs => ({ format: 'human-music-backup', version: 1, user: { artists: [], songs, keywords: [], neverSkip: [] } });
t('import: blank or non-text artists are dropped, title-only and real ones kept', () => {
  const r = HM.lists.importBackup(backup([{ title: 'A', artist: '  ' }, { title: 'B', artist: 5 }, { title: 'C', artist: null }, { title: 'D' }, { title: 'E', artist: ' Some Act ' }]));
  const songs = ((r && (r.user || (r.data && r.data.user))) || {}).songs || [];
  const got = songs.map(s => [s.title, s.artist == null ? null : s.artist]);
  return J(got) === J([['C', null], ['D', null], ['E', 'Some Act']]) || J({ got, r: r && Object.keys(r) });
});

console.log(fails.length ? fails.map(f => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
