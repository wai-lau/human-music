// A store copy (no dev-copy marker, like a packed release) listens for AI-generated music in the
// browser and sends nothing: a song that plays on is recorded and scored into hm.heard, and the
// service worker makes no request to the investigator, even with a key saved and the
// investigator switch forced on.
import { test, expect, openSite } from './fixtures.mjs';

const YTM = 'https://music.youtube.com/watch?v=e2e';
const PERSON = 'E2E Person';

test.describe('store copy, local audio', () => {
  test.use({ storeCopy: true });

  test('records and scores a song that plays on, and sends nothing anywhere', async ({ context, worker, setState, readStore }) => {
    test.setTimeout(90_000);
    await setState({ settings: { lookahead: 0, investigate: true } });
    await worker.evaluate(async () => {
      globalThis.__fetched = [];
      const real = globalThis.fetch;
      globalThis.fetch = (url, init) => { globalThis.__fetched.push(String(url)); return real(url, init); };
      try { await globalThis.HM.secrets.set('investigator-token', 'e2e-token'); } catch (e) { /* no secret store: the gate still holds */ }
    });
    const page = await openSite(context, YTM, { songs: [{ title: 'Person Song', artist: PERSON }], audio: true });
    // 12 s of recording, then the score is saved.
    await expect.poll(async () => Object.keys(((await readStore('hm.heard')) || {}).artists || {}), { timeout: 40_000, intervals: [2000] }).toContain('e2e person');
    const heard = await readStore('hm.heard');
    const songs = heard.artists['e2e person'].songs;
    expect(Object.keys(songs)).toEqual(['person song']);
    expect(Object.values(songs)[0]).toBeGreaterThanOrEqual(0);
    expect(Object.values(songs)[0]).toBeLessThanOrEqual(1);
    await page.waitForTimeout(3000);
    const fetched = await worker.evaluate(() => globalThis.__fetched);
    expect(fetched.filter(u => /wai-lau\.net|\/api\/(investigate|fingerprint)/.test(u))).toEqual([]);
  });
});
