// Specification test (owner decision, 2026-12-08): a playlist or mix card that names a listed
// AI artist beside others stays on the page, but the listed names are taken out of its
// subtitle together with the separator they leave behind. The songs themselves are already
// hidden and skipped, so the card should not advertise them. The page's own text is kept
// (hidden, not deleted), so reading the card again gives the same credits and nothing flips.
// Run from the repo root: node tests/contract-collection-trim.check.mjs
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { el, makeDocument } = await import(process.cwd() + '/tests/dom.mjs');
const FILES = ['src/core/text.js', 'src/core/store.js', 'src/core/match.js', 'src/page/common.js',
  'src/page/ytm.js'];
const { HM } = load(FILES);
const fails = [];
const J = (v) => JSON.stringify(v);
const t = (label, fn) => {
  try {
    const r = fn();
    if (r !== true) fails.push(`${label}: ${r}`);
  } catch (e) { fails.push(`${label}: threw ${e.message}`); }
};
const user = HM.store.emptyUser();
const list = (artists) => ({ id: 'l', name: 'L', enabled: true, mode: 'act', artists });
const index = HM.match.buildIndex({
  filterLists: [list([{ name: 'The Velvet Sundown' }, { name: 'Aventhis' }])], user,
});
const card = (title, ...subtitle) => el('ytmusic-two-row-item-renderer', {},
  el('div', { class: 'title' }, title), el('div', { class: 'subtitle' }, ...subtitle));
// What a person sees: text outside the trimmed parts.
const shown = (node) => {
  if (node.nodeType === 3) return node.data;
  if (node.getAttribute && node.hasAttribute('data-hm-trim')) return '';
  return node.childNodes.map(shown).join('');
};
const trimmed = (subtitle) => {
  const doc = makeDocument(card('Chill Mix', subtitle));
  const [item] = HM.ytm.readPageItems(doc, '/');
  const names = HM.match.listedNames(index, item);
  HM.ytm.trimNames(item, names);
  const sub = doc.querySelector('.subtitle');
  return { doc, item, names, sub, shown: shown(sub) };
};

const cases = [
  ['Playlist • Norah Jones, The Velvet Sundown, Bon Iver', 'Playlist • Norah Jones, Bon Iver'],
  ['Playlist • The Velvet Sundown, Norah Jones, Bon Iver', 'Playlist • Norah Jones, Bon Iver'],
  ['Playlist • Norah Jones, Bon Iver & The Velvet Sundown', 'Playlist • Norah Jones, Bon Iver'],
  ['Norah Jones, The Velvet Sundown & Bon Iver', 'Norah Jones & Bon Iver'],
  ['The Velvet Sundown, Aventhis, Norah Jones and more', 'Norah Jones and more'],
  ['Norah Jones, The Velvet Sundown, Aventhis, Bon Iver', 'Norah Jones, Bon Iver'],
];
for (const [subtitle, want] of cases) {
  t(`"${subtitle}" shows "${want}"`, () => {
    const r = trimmed(subtitle);
    return r.shown === want || J({ shown: r.shown, names: r.names });
  });
}
t('the page text is kept, so a second read gives the same credits', () => {
  const r = trimmed('Playlist • Norah Jones, The Velvet Sundown, Bon Iver');
  const [again] = HM.ytm.readPageItems(r.doc, '/');
  const ok = J(again.credits) === J(r.item.credits)
    && r.sub.textContent === 'Playlist • Norah Jones, The Velvet Sundown, Bon Iver';
  return ok || J({ again: again.credits, before: r.item.credits, text: r.sub.textContent });
});
t('trimming twice changes nothing', () => {
  const r = trimmed('Playlist • Norah Jones, The Velvet Sundown, Bon Iver');
  HM.ytm.trimNames(r.item, r.names);
  return shown(r.sub) === 'Playlist • Norah Jones, Bon Iver' || shown(r.sub);
});
t('untrim brings every name back', () => {
  const r = trimmed('Playlist • Norah Jones, The Velvet Sundown, Bon Iver');
  HM.ytm.trimNames(r.item, []);
  const s = shown(r.sub);
  return (s === 'Playlist • Norah Jones, The Velvet Sundown, Bon Iver'
    && !r.sub.querySelector('[data-hm-trim]')) || s;
});
t('unhideAll also untrims', () => {
  const r = trimmed('Playlist • Norah Jones, The Velvet Sundown, Bon Iver');
  HM.ytm.unhideAll(r.doc);
  return shown(r.sub) === 'Playlist • Norah Jones, The Velvet Sundown, Bon Iver' || shown(r.sub);
});
t('no listed name: nothing to trim', () => {
  const r = trimmed('Playlist • Norah Jones, Bon Iver');
  return (J(r.names) === '[]' && r.shown === 'Playlist • Norah Jones, Bon Iver') || J(r.names);
});
t('every name listed: the card hides as before', () => {
  const doc = makeDocument(card('Mix', 'The Velvet Sundown, Aventhis'));
  const [item] = HM.ytm.readPageItems(doc, '/');
  const m = HM.match.matchItem(index, item);
  return (m && m.mode === 'act') || J(m);
});
t('only collections are trimmed: a song row names its credits', () => {
  const doc = makeDocument(el('ytmusic-responsive-list-item-renderer', {},
    el('div', { class: 'title' }, 'Duet'),
    el('div', { class: 'secondary-flex-columns' }, 'Song • Norah Jones & The Velvet Sundown')));
  const [item] = HM.ytm.readPageItems(doc, '/search');
  return J(HM.match.listedNames(index, item)) === '[]' || J(HM.match.listedNames(index, item));
});
t('a name on Never skip is never trimmed', () => {
  const u = { ...user, neverSkip: ['The Velvet Sundown'] };
  const lists = [list([{ name: 'The Velvet Sundown' }])];
  const i2 = HM.match.buildIndex({ filterLists: lists, user: u });
  const doc = makeDocument(card('Chill Mix', 'Playlist • Norah Jones, The Velvet Sundown'));
  const [item] = HM.ytm.readPageItems(doc, '/');
  return J(HM.match.listedNames(i2, item)) === '[]' || J(HM.match.listedNames(i2, item));
});
t('a name inside a longer one is not trimmed', () => {
  const r = trimmed('Playlist • Norah Jones, The Velvet Sundown Tribute Band, Bon Iver');
  return r.shown === 'Playlist • Norah Jones, The Velvet Sundown Tribute Band, Bon Iver' || r.shown;
});
console.log(fails.length ? fails.map((f) => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
