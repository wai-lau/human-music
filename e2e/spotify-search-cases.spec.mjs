// Spotify search, end to end: the artists from the multi-environment test report in issue 2,
// each run against one list at a time as the report did. Artist and playlist IDs are made up
// for the stand-in page; Spotify's own playlists keep the real 37i9dQZF1 prefix.
import { test, expect, openSite } from './fixtures.mjs';

const SEARCH = 'https://open.spotify.com/search/e2e';
const id = (tag) => (tag + '0'.repeat(22)).slice(0, 22);
const SPOTIFY_PL = (n) => '37i9dQZF1E' + String(n).padStart(12, '0');

const BISCUIT = { artist: 'Biscuit Beats', id: id('BiscuitAI') };
const BISCUIT_NAMESAKE = { artist: 'Biscuit Beats', id: id('BiscuitPerson') };
const DUMPSTER = { artist: 'Dumpster Grooves', id: id('DumpsterAI') };
const BERTHA = { artist: 'Bertha Mae Lightning', id: id('BerthaMae') };
const SIERRA_AI = { artist: 'Sierra Jade', id: id('SierraAI') };
const SIERRA_PERSON = { artist: 'Sierra Jade', id: id('SierraPerson') };
const MATRIX = { artist: 'AI Music Matrix', id: id('MatrixAI') };
const PERSON = { artist: 'E2E Person', id: id('E2EPerson') };

const ZOUNDHUB = [BISCUIT, DUMPSTER, SIERRA_AI, MATRIX]
  .map((a) => ({ name: a.artist, spotifyId: a.id }));

// Store `artists` as list `listId` and switch every other list off, so each case runs
// against one list, as in the report.
async function only(worker, listId, artists) {
  await worker.evaluate(async ({ listId, artists }) => {
    const HM = globalThis.HM;
    const metas = (await chrome.storage.local.get('hm.filterLists'))['hm.filterLists'] || [];
    const write = { 'hm.filterLists': metas.map((m) => ({ ...m, enabled: m.id === listId,
      ...(m.id === listId && artists ? { count: artists.length } : {}) })) };
    if (artists) write[HM.store.listKey(listId)] = HM.lists.parseFilterList({ artists });
    await chrome.storage.local.set(write);
  }, { listId, artists });
}

const artistCard = (a, e2e) => ({ title: a.artist, href: '/artist/' + a.id, e2e });
const song = (title, ...artists) => ({ title, artists });
const playlist = (title, playlistId, by) => ({ title, href: '/playlist/' + playlistId, by });
const open = (context, items) =>
  openSite(context, SEARCH, { songs: [{ title: 'Real Song', ...PERSON }], items });

test('Biscuit Beats: the artist, its songs and the playlists Spotify makes for it are hidden',
  async ({ context, setState, worker }) => {
  await setState();
  await only(worker, 'zoundhub', ZOUNDHUB);
  const page = await open(context, [
    artistCard(BISCUIT, 'listed artist'),
    artistCard(BISCUIT_NAMESAKE, 'namesake'),
    song('Great Vibes', BISCUIT),
    playlist('This Is Biscuit Beats', SPOTIFY_PL(1), 'By Spotify'),
    playlist('Biscuit Beats Radio', SPOTIFY_PL(2), 'By Spotify'),
    playlist('Biscuit Beats Mix', SPOTIFY_PL(3), 'By Spotify'),
    playlist('Best of Biscuit Beats', id('ListenerList'), 'By E2E Listener'),
  ]);
  const gone = ['listed artist', 'Great Vibes', 'This Is Biscuit Beats', 'Biscuit Beats Radio',
    'Biscuit Beats Mix'];
  for (const hidden of gone) {
    await expect(page.locator(`[data-e2e="${hidden}"]`), hidden).toBeHidden();
  }
  // A same-named artist with another ID is someone else; a playlist a person made stays.
  await expect(page.locator('[data-e2e="namesake"]')).toBeVisible();
  await expect(page.locator('[data-e2e="Best of Biscuit Beats"]')).toBeVisible();
});

test('Dumpster Grooves: songs featuring another artist are hidden too, and its Spotify radio',
  async ({ context, setState, worker }) => {
  await setState();
  await only(worker, 'zoundhub', ZOUNDHUB);
  const page = await open(context, [
    artistCard(DUMPSTER, 'listed artist'),
    song('Solo Song', DUMPSTER),
    song('Duet One', DUMPSTER, BERTHA),
    song('Duet Two', BERTHA, DUMPSTER),
    playlist('Dumpster Grooves Radio', SPOTIFY_PL(4), 'By Spotify'),
    song('Bertha Alone', BERTHA),
  ]);
  const gone = ['listed artist', 'Solo Song', 'Duet One', 'Duet Two', 'Dumpster Grooves Radio'];
  for (const hidden of gone) {
    await expect(page.locator(`[data-e2e="${hidden}"]`), hidden).toBeHidden();
  }
  await expect(page.locator('[data-e2e="Bertha Alone"]')).toBeVisible();
});

test('Sierra Jade: the AI persona is hidden, the person with the same name is not',
  async ({ context, setState, worker }) => {
  await setState();
  await only(worker, 'zoundhub', ZOUNDHUB);
  const page = await open(context, [
    artistCard(SIERRA_AI, 'persona'),
    song('Persona Song', SIERRA_AI),
    artistCard(SIERRA_PERSON, 'person'),
    song('Person Song', SIERRA_PERSON),
  ]);
  await expect(page.locator('[data-e2e="persona"]')).toBeHidden();
  await expect(page.locator('[data-e2e="Persona Song"]')).toBeHidden();
  await expect(page.locator('[data-e2e="person"]')).toBeVisible();
  await expect(page.locator('[data-e2e="Person Song"]')).toBeVisible();
});

// Names containing "AI" are not matched on their own (decision 2026-12-08): the word would
// also catch real singers named AI or Ai. Only listed names hide.
test('AI Music Matrix: the listed artist is hidden, unlisted names with "AI" in them are not',
  async ({ context, setState, worker }) => {
  await setState();
  await only(worker, 'zoundhub', ZOUNDHUB);
  const page = await open(context, [
    artistCard(MATRIX, 'listed artist'),
    artistCard({ artist: 'AI Melodies', id: id('Melodies') }, 'AI Melodies'),
    artistCard({ artist: 'AI Rap Songs', id: id('RapSongs') }, 'AI Rap Songs'),
  ]);
  await expect(page.locator('[data-e2e="listed artist"]')).toBeHidden();
  await expect(page.locator('[data-e2e="AI Melodies"]')).toBeVisible();
  await expect(page.locator('[data-e2e="AI Rap Songs"]')).toBeVisible();
});

test("Spotify's AI label alone: a tagged artist's song is hidden, an untagged one is not",
  async ({ context, setState, worker }) => {
  await setState();
  await only(worker, 'spotify-ai-label');
  const page = await open(context, [
    song('Tagged Song', { ...BISCUIT, tagged: true }),
    song('Untagged Song', SIERRA_PERSON),
  ]);
  await expect(page.locator('[data-e2e="Tagged Song"]')).toBeHidden();
  await expect(page.locator('[data-e2e="Untagged Song"]')).toBeVisible();
});

// The filter levels only change how far the extension trusts its own verdict list; a
// listed artist hides the same way at every level.
for (const mode of ['lists', 'optimal', 'aggressive']) {
  test(`filter level "${mode}": a listed artist hides, a person stays`,
    async ({ context, setState, worker }) => {
    await setState({ settings: { mode, modeChosen: true } });
    await only(worker, 'zoundhub', ZOUNDHUB);
    const page = await open(context, [song('Made Song', BISCUIT), song('Real Song', PERSON)]);
    await expect(page.locator('[data-e2e="Made Song"]')).toBeHidden();
    await expect(page.locator('[data-e2e="Real Song"]')).toBeVisible();
  });
}
