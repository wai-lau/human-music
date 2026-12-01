// Specification test: "Also dislike it" only on sure matches (2026-12-01). A dislike is saved to
// the person's account, so it needs: a match by ID, the person's own lists, or Spotify's AI label.
// A name-only match on a shared list is skipped without a dislike.
// HM.match.isSure(index, match, song) -> boolean. Run from the repo root:
//   node tests/contract-sure-dislike.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { HM } = load(['src/core/text.js', 'src/core/lists.js', 'src/core/match.js']);
const fails = [];
const J = v => JSON.stringify(v);
const t = (label, fn) => { try { const r = fn(); if (r !== true) fails.push(`${label}: ${r}`); } catch (e) { fails.push(`${label}: threw ${e.message}`); } };
const EMPTY = { artists: [], songs: [], keywords: [], neverSkip: [] };
const CH = 'UC' + 'a'.repeat(22);
const shared = artists => ({ id: 'soul-over-ai', name: 'Soul Over AI', url: 'u', enabled: true, mode: 'act', builtIn: true, lastRefresh: 1, count: 0, lastError: null, artists });
const idx = (lists, user = {}) => HM.match.buildIndex({ filterLists: lists, user: { ...EMPTY, ...user } });
const sure = (i, song) => { const m = HM.match.matchSong(i, song); return m ? HM.match.isSure(i, m, song) : 'no match'; };

t('isSure exists', () => typeof HM.match.isSure === 'function' || typeof HM.match.isSure);
t('name-only match on a shared list is not sure', () => sure(idx([shared([{ name: 'Some Act' }])]), { title: 'X', artistLine: 'Some Act' }) === false || 'sure');
t('name match whose listed ID is the song\'s channel is sure', () => sure(idx([shared([{ name: 'Some Act', channelId: CH }])]), { title: 'X', artistLine: 'Some Act', channelIds: [CH] }) === true || 'not sure');
t('name match with a listed ID that is not the song\'s channel is not sure', () => sure(idx([shared([{ name: 'Some Act', channelId: CH }])]), { title: 'X', artistLine: 'Some Act', channelIds: ['UC' + 'b'.repeat(22)] }) === false || 'sure');
t('ID-only match is sure', () => sure(idx([shared([{ name: 'Other Name', channelId: CH }])]), { title: 'X', artistLine: 'Unrelated', channelIds: [CH] }) === true || 'not sure');
t('your own artists are sure', () => sure(idx([], { artists: ['Some Act'] }), { title: 'X', artistLine: 'Some Act' }) === true || 'not sure');
t('your own songs are sure', () => sure(idx([], { songs: [{ title: 'X', artist: 'Some Act' }] }), { title: 'X', artistLine: 'Some Act' }) === true || 'not sure');
t('your keywords are sure', () => sure(idx([], { keywords: ['lofi ai'] }), { title: 'lofi ai beats', artistLine: 'Some Act' }) === true || 'not sure');
t('Spotify\'s AI label is sure', () => {
  const i = HM.match.buildIndex({ filterLists: [{ ...HM.lists.SPOTIFY_AI_LABEL, enabled: true }], user: EMPTY });
  return sure(i, { title: 'X', artistLine: 'Some Act', aiTagged: ['Some Act'] }) === true || 'not sure';
});
t('isSure never throws on odd input', () => HM.match.isSure(null, null, null) === false || 'not false');

// content.js passes the dislike only for a sure match
const { readFileSync } = await import('fs');
t('content.js asks isSure before disliking', () => /isSure\(/.test(readFileSync('extension/src/content.js', 'utf8')) || 'not wired');

console.log(fails.length ? fails.map(f => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
