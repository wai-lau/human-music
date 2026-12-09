// YouTube Music, end to end: the real extension in Chromium on the stand-in page.
import { test, expect, openSite, events } from './fixtures.mjs';

const YTM = 'https://music.youtube.com/watch?v=e2e';
const AI = 'E2E Generated Band';
const PERSON = 'E2E Person';
const nexts = list => list.filter(e => e.type === 'key-j' || e.type === 'next-button');

test('a listed artist playing is skipped once and logged', async ({ context, setState, readLog }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0 } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'Next Song', artist: PERSON }] });
  await expect.poll(async () => nexts(await events(page)).length).toBe(1);
  await expect(page.locator('.ytmusicTrackInfoTitle')).toHaveText('Next Song');
  await expect.poll(async () => (await readLog()).map(e => `${e.event}:${e.title}`)).toEqual(['skipped:Made Song']);
  await page.waitForTimeout(2500); // no second Next for the song after it
  expect(nexts(await events(page))).toHaveLength(1);
});

test("a person's song keeps playing (nothing pressed, nothing logged)", async ({ context, setState, readLog }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0 } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Real Song', artist: PERSON }, { title: 'After', artist: PERSON }] });
  await expect(page.locator('#hm-block-artist')).toBeVisible(); // the content script is running
  await page.waitForTimeout(3000);
  expect(nexts(await events(page))).toEqual([]);
  expect(await readLog()).toEqual([]);
});

test('never skip wins over every list', async ({ context, setState, readLog }) => {
  await setState({ user: { artists: [AI], neverSkip: [AI] }, settings: { lookahead: 0 } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'After', artist: PERSON }] });
  await expect(page.locator('#hm-block-artist')).toBeVisible();
  await page.waitForTimeout(3000);
  expect(nexts(await events(page))).toEqual([]);
  expect(await readLog()).toEqual([]);
});

test('a paused tab is left alone until it plays', async ({ context, setState }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0 } });
  const page = await openSite(context, YTM, { playing: false, songs: [{ title: 'Made Song', artist: AI }, { title: 'After', artist: PERSON }] });
  await expect(page.locator('#hm-block-artist')).toBeVisible();
  await page.waitForTimeout(2500);
  expect(nexts(await events(page))).toEqual([]);
});

test('auto-skip off: the song plays and is logged as seen', async ({ context, setState, readLog }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0, autoSkip: false } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'After', artist: PERSON }] });
  await expect.poll(async () => (await readLog()).map(e => e.event)).toEqual(['seen']);
  expect(nexts(await events(page))).toEqual([]);
});

test('lookahead removes a listed song from the queue before it plays', async ({ context, setState, readLog }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 3 } });
  const page = await openSite(context, YTM, { songs: [
    { title: 'Now Playing', artist: PERSON },
    { title: 'Made Song', artist: AI },
    { title: 'Later', artist: PERSON },
  ] });
  await expect.poll(async () => (await events(page)).filter(e => e.type === 'removed').map(e => e.title)).toEqual(['Made Song']);
  await expect(page.locator('#queue .song-title')).toHaveText(['Now Playing', 'Later']);
  expect((await events(page)).filter(e => e.type === 'radio')).toEqual([]); // only the remove item was pressed
  await expect.poll(async () => (await readLog()).map(e => `${e.event}:${e.title}`)).toEqual(['removed:Made Song']);
  expect(nexts(await events(page))).toEqual([]);
});

test('lookahead presses nothing when two menu items share the remove icon', async ({ context, setState, readLog }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 3 } });
  const page = await openSite(context, YTM, { shareIcon: true, songs: [
    { title: 'Now Playing', artist: PERSON },
    { title: 'Made Song', artist: AI },
    { title: 'Later', artist: PERSON },
  ] });
  await expect.poll(async () => (await events(page)).filter(e => e.type === 'menu').length).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  const seen = (await events(page)).map(e => e.type);
  expect(seen).not.toContain('removed');
  expect(seen).not.toContain('removed-from-playlist');
  await expect(page.locator('#queue .song-title')).toHaveText(['Now Playing', 'Made Song', 'Later']);
  await expect(page.locator('ytmusic-menu-popup-renderer')).toBeHidden(); // our menu was closed again
  expect((await readLog()).map(e => e.event)).not.toContain('removed');
});

test('search results by a listed artist are hidden, others stay', async ({ context, setState }) => {
  await setState({ user: { artists: [AI] } });
  const page = await openSite(context, 'https://music.youtube.com/search?q=e2e', {
    songs: [{ title: 'Real Song', artist: PERSON }],
    items: [{ title: 'Made Song', artist: AI }, { title: 'Real Song', artist: PERSON }],
  });
  await expect(page.locator('[data-e2e="Made Song"]')).toBeHidden();
  await expect(page.locator('[data-e2e="Real Song"]')).toBeVisible();
});

// Owner decision, 2026-12-08: a playlist card naming a listed artist beside others stays, without
// the listed name; switching the artist off brings the name back.
test('a playlist card loses a listed name and keeps the rest', async ({
  context, setState, worker,
}) => {
  await setState({ user: { artists: [AI] } });
  const page = await openSite(context, 'https://music.youtube.com/search?q=e2e', {
    songs: [{ title: 'Real Song', artist: PERSON }],
    cards: [{ title: 'Chill Mix', subtitle: `Playlist • ${PERSON}, ${AI}, Bon Iver` }],
  });
  const sub = page.locator('[data-e2e="Chill Mix"] .subtitle');
  await expect(sub).toHaveText(`Playlist • ${PERSON}, Bon Iver`, { useInnerText: true });
  await expect(page.locator('[data-e2e="Chill Mix"]')).toBeVisible();
  await worker.evaluate(async () => {
    const u = (await chrome.storage.local.get('hm.user'))['hm.user'];
    await chrome.storage.local.set({ 'hm.user': { ...u, artists: [] } });
  });
  await expect(sub).toHaveText(`Playlist • ${PERSON}, ${AI}, Bon Iver`, { useInnerText: true });
});

test('Block artist adds the playing credit to your artists and skips it', async ({ context, setState, readStore }) => {
  await setState({ settings: { lookahead: 0 } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Some Song', artist: 'E2E Blockable' }, { title: 'After', artist: PERSON }] });
  await page.locator('#hm-block-artist').click();
  await expect.poll(async () => (await readStore('hm.user')).artists).toEqual(['E2E Blockable']);
  await expect.poll(async () => nexts(await events(page)).length).toBe(1);
});

test('the Block artist button sits right of Repeat, once', async ({ context, setState }) => {
  await setState();
  const page = await openSite(context, YTM, { songs: [{ title: 'Real Song', artist: PERSON }] });
  await expect(page.locator('#hm-block-artist')).toHaveCount(1);
  const order = await page.locator('.ytmusicPlayerControlsMainControls button').evaluateAll(bs => bs.map(b => b.getAttribute('aria-label')));
  expect(order).toEqual(['Previous', 'Next', 'Repeat off', 'Block artist']);
});

test('pausing Human Music in settings stops it acting', async ({ context, setState, readLog }) => {
  await setState({ user: { artists: [AI] }, settings: { paused: true, lookahead: 0 } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'After', artist: PERSON }] });
  await page.waitForTimeout(3000);
  expect(nexts(await events(page))).toEqual([]);
  expect(await readLog()).toEqual([]);
  await expect(page.locator('#hm-block-artist')).toHaveCount(0);
});

test('a hidden item comes back when its artist leaves your list', async ({ context, setState, worker }) => {
  await setState({ user: { artists: [AI] } });
  const page = await openSite(context, 'https://music.youtube.com/search?q=e2e', {
    songs: [{ title: 'Real Song', artist: PERSON }],
    items: [{ title: 'Made Song', artist: AI }],
  });
  await expect(page.locator('[data-e2e="Made Song"]')).toBeHidden();
  await worker.evaluate(async () => {
    const u = (await chrome.storage.local.get('hm.user'))['hm.user'];
    await chrome.storage.local.set({ 'hm.user': { ...u, artists: [] } });
  });
  await expect(page.locator('[data-e2e="Made Song"]')).toBeVisible();
});

test('an unpacked (development) copy still shows its status on the page', async ({ context, setState }) => {
  await setState();
  const page = await openSite(context, YTM, { songs: [{ title: 'Real Song', artist: PERSON }] });
  await expect.poll(() => page.evaluate(() => [...document.documentElement.attributes].some(a => a.name.startsWith('data-hm-status-'))), { timeout: 8000 }).toBe(true);
});

test('a playlist row by a listed artist looks unavailable, with the skip glyph', async ({ context, setState }) => {
  await setState({ user: { artists: [AI] } });
  const page = await openSite(context, 'https://music.youtube.com/playlist?list=e2e', {
    songs: [{ title: 'Real Song', artist: PERSON }],
    items: [{ title: 'Made Song', artist: AI }, { title: 'Real Song', artist: PERSON }],
  });
  const made = page.locator('[data-e2e="Made Song"]');
  const real = page.locator('[data-e2e="Real Song"]');
  await expect(made.locator('.hm-mark svg')).toBeVisible();
  await expect(made.locator('ytmusic-thumbnail-renderer')).toBeHidden();
  // Greyed text, never opacity (2026-11-20: a semi-transparent row set off a drawing glitch on an Intel Mac).
  expect(await made.evaluate(e => getComputedStyle(e).opacity)).toBe('1');
  expect(await made.evaluate(e => getComputedStyle(e).color)).toBe('rgb(122, 122, 122)');
  // Unclickable: nothing in the row takes the pointer.
  expect(await made.evaluate(e => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return getComputedStyle(e).pointerEvents === 'none' && !e.contains(hit); })).toBe(true);
  await expect(real.locator('ytmusic-thumbnail-renderer')).toBeVisible();
  await expect(real.locator('.hm-mark')).toHaveCount(0);
  expect(await real.evaluate(e => getComputedStyle(e).opacity)).toBe('1');
  expect(await real.evaluate(e => getComputedStyle(e).pointerEvents)).toBe('auto');
});

test('the toolbar icon counts the songs skipped in the tab', async ({ context, setState, worker }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0 } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'Real Song', artist: PERSON }] });
  await expect.poll(async () => nexts(await events(page)).length).toBe(1);
  await expect.poll(() => worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://music.youtube.com/*' });
    return tab ? chrome.action.getBadgeText({ tabId: tab.id }) : null;
  })).toBe('1');
});

// Account actions (2026-12-01): a dislike or an unlike only for a sure match (an ID, your own
// lists, Spotify's label); a song that isn't liked is never touched by "Also unlike it".
const acts = list => list.filter(e => ['like', 'unlike', 'dislike'].includes(e.type)).map(e => e.type);
test('also dislike, own list: Dislike, then on', async ({ context, setState }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0, autoDislike: true } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'Next Song', artist: PERSON }] });
  await expect.poll(async () => acts(await events(page))).toEqual(['dislike']);
});
test('also dislike, name-only match on a shared list: no Dislike, just Next', async ({ context, setState }) => {
  const shared = (await import('./fixtures.mjs')).LISTED.name;
  await setState({ settings: { lookahead: 0, autoDislike: true } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: shared }, { title: 'Next Song', artist: PERSON }] });
  await expect.poll(async () => nexts(await events(page)).length).toBe(1);
  expect(acts(await events(page))).toEqual([]);
});
test('also unlike, own list, liked song: the like is removed, then Next', async ({ context, setState }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0, autoUnlike: true } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'Next Song', artist: PERSON }], liked: true });
  await expect.poll(async () => nexts(await events(page)).length).toBe(1);
  expect(acts(await events(page))).toEqual(['unlike']);
  await expect(page.locator('like-button-view-model button')).toHaveAttribute('aria-pressed', 'false');
});
test('also unlike, song not liked: Like is never pressed', async ({ context, setState }) => {
  await setState({ user: { artists: [AI] }, settings: { lookahead: 0, autoUnlike: true } });
  const page = await openSite(context, YTM, { songs: [{ title: 'Made Song', artist: AI }, { title: 'Next Song', artist: PERSON }] });
  await expect.poll(async () => nexts(await events(page)).length).toBe(1);
  await page.waitForTimeout(1000);
  expect(acts(await events(page))).toEqual([]);
});
