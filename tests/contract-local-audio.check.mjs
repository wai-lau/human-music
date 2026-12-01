// Specification test: local audio verdicts wired into the content script (2026-12-01; design:
// docs/design/2026-12-01-local-audio-verdicts-design.md). Every copy with settings.localAudio on
// (the default) records a song that plays on for 12 s (unmuted), scores it with HM.heard and
// HM.heardModel, and saves it to hm.heard under the song's lead artist; nothing is sent unless
// it is the development copy (which records 30 s and sends, as before). Not while paused, with
// the switch off, or with the page hidden. Stored verdicts (two songs at 0.95+) act like a list
// ("Heard by this browser") in Optimal and Aggressive only.
// Run from the repo root: node tests/contract-local-audio.check.mjs
const { readFileSync } = await import('fs');
const { load } = await import(process.cwd() + '/tests/load.mjs');
const { makeDocument } = await import(process.cwd() + '/tests/dom.mjs');
const { fakeStorage, fakeClock } = await import(process.cwd() + '/tests/fakes.mjs');
const fails = [];
const J = v => JSON.stringify(v);
const t = async (label, fn) => { try { const r = await fn(); if (r !== true) fails.push(`${label}: ${r}`); } catch (e) { fails.push(`${label}: threw ${e.message}`); } };

const golden = JSON.parse(readFileSync(process.cwd() + '/research/investigator/tests/fixtures/fakeprint-golden.json', 'utf8'));
function signal() {
  const N = golden.samples, SR = golden.sampleRate, x = new Float32Array(N);
  let s = golden.seed >>> 0;
  for (let n = 0; n < N; n++) {
    s ^= (s << 13) >>> 0; s >>>= 0; s ^= s >>> 17; s ^= (s << 5) >>> 0; s >>>= 0;
    const u = s / 2 ** 32;
    x[n] = 0.3 * Math.sin(2 * Math.PI * 440 * n / SR) + 0.1 * Math.sin(2 * Math.PI * 9000 * n / SR) + 0.05 * Math.sin(2 * Math.PI * 12345 * n / SR) + 0.02 * (u * 2 - 1);
  }
  return x;
}

const FILES = ['src/core/text.js', 'src/core/store.js', 'src/core/match.js', 'src/core/lists.js', 'src/core/settings.js', 'src/core/log.js',
  'src/core/lookahead.js', 'src/core/skipper.js', 'src/core/fingerprint.js', 'src/core/heard-model.js', 'src/core/heard.js', 'src/page/common.js', 'src/page/ytm.js', 'src/page/spotify.js', 'src/content.js'];
const settle = async (clock, ms = 0) => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)); if (ms) clock.tick(ms); for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)); };
const UNKNOWN = { title: 'Fresh', artistLine: 'Brand New Act • Debut', channelIds: [] };

function fakeSite(box) {
  const calls = { next: 0 };
  const site = {
    readSong: () => box.song, readQueue: () => [], clickNext: () => { calls.next++; }, pressNextKey: () => { calls.next++; },
    clickDislike: () => false, videoDuration: () => NaN, videoState: () => ({ paused: false }), seekTo: () => {},
    removeQueueRow: async () => false, mountPlayerButtons: () => null,
    readPageItems: () => [], hideItem: () => {}, unhideAll: () => {}, readListRows: () => [], markRow: () => {}, unmarkRow: () => {},
  };
  return { site, calls };
}

// capture: 'ok' resolves with the golden signal (10 s), 'short' with 1 s, 'reject', 'hang' never settles.
async function start({ song, capture = 'ok', enabled = true, hook = true, hidden = false, settings = {}, heard = undefined, high = true, neverSkip = [] }) {
  const ctx = load(FILES, { setTimeout, clearTimeout });
  const { HM } = ctx;
  // A model that scores every print 0.99 (high) or 0.01: the tests are about what happens with the score.
  HM.heardModel = { mean: Array(510).fill(0), scale: Array(510).fill(1), coef: Array(510).fill(0), intercept: high ? Math.log(99) : -Math.log(99) };
  const storage = fakeStorage({
    // The verdict list marked calibrated, as live: Optimal and Aggressive act only then.
    'hm.filterLists': [{ ...HM.lists.SOUL_OVER_AI, lastRefresh: 1 }, { ...HM.lists.HM_VERDICTS, lastRefresh: 1, calibrated: true }],
    'hm.list.soul-over-ai': { artists: [{ name: 'The Velvet Sundown' }] },
    'hm.settings': { ...HM.settings.DEFAULTS, autoSkip: true, autoDislike: false, investigate: false, ...settings },
    ...(heard ? { 'hm.heard': heard } : {}),
    'hm.user': { artists: [], songs: [], keywords: [], neverSkip },
  });
  const clock = fakeClock();
  const box = { song, enabled };
  const { site, calls } = fakeSite(box);
  const captures = [], sent = [];
  let cancels = 0;
  let release = null;
  const fingerprints = {
    enabled: () => box.enabled,
    capture: (seconds, opts) => {
      captures.push({ seconds, mute: opts && opts.mute });
      if (capture === 'ok') return new Promise(r => { release = () => r(signal()); });
      if (capture === 'short') return Promise.resolve(new Float32Array(44100));
      if (capture === 'reject') return Promise.reject(new Error('no audio'));
      return new Promise(() => {});
    },
    send: item => sent.push(item),
    cancel: () => { cancels++; },
  };
  const doc = makeDocument();
  if (hidden) Object.defineProperty(doc, 'visibilityState', { value: 'hidden', configurable: true });
  const app = HM.createApp({ doc, storage, timers: clock, now: () => 1_700_000_000_000 + clock.now(), site, ...(hook ? { fingerprints } : {}) });
  await app.start(); await settle(clock, 60); await settle(clock, 260); // a match is acted on after the song is read twice, 150 ms apart
  return { HM, app, clock, box, calls, captures, sent, storage, cancels: () => cancels, release: () => release && release(), enable: () => { box.enabled = true; } };
}

await t('fakeprint() matches the Python reference on the golden signal (within 0.002)', async () => {
  const { HM } = load(['src/core/fingerprint.js']);
  const fp = HM.fingerprint.fakeprint(signal());
  if (fp.length !== golden.fakeprint.length) return `length ${fp.length}`;
  let worst = 0; golden.fakeprint.forEach((v, i) => { worst = Math.max(worst, Math.abs(fp[i] - v)); });
  return worst < 0.002 || `largest difference ${worst}`;
});
await t('manifest lists src/core/fingerprint.js before src/content.js for YouTube Music', async () => {
  const m = JSON.parse(readFileSync(process.cwd() + '/extension/manifest.json', 'utf8'));
  const js = m.content_scripts.find(c => c.matches.some(u => u.includes('music.youtube.com'))).js;
  return (js.indexOf('src/core/fingerprint.js') >= 0 && js.indexOf('src/core/fingerprint.js') < js.indexOf('src/content.js')) || J(js);
});

const heardOf = r => r.storage.data['hm.heard'];
const songsOf = (r, key) => Object.keys(((heardOf(r) || {}).artists || {})[key]?.songs || {});
const twoSongs = name => ({ artists: { [name.toLowerCase()]: { name, ids: [], songs: { 'song a': 0.99, 'song b': 0.97 }, at: 1 } } });

await t('a store copy records a song that plays on for 12 s, unmuted, saves its score, sends nothing', async () => {
  const r = await start({ song: UNKNOWN, enabled: false });
  r.release(); await settle(r.clock, 100); await settle(r.clock, 400);
  return (J(r.captures) === J([{ seconds: 12, mute: false }]) && r.sent.length === 0 && J(songsOf(r, 'brand new act')) === J(['fresh'])) || J({ captures: r.captures, sent: r.sent.length, heard: heardOf(r) });
});
await t('the development copy still records 30 s and sends, and also saves the score', async () => {
  const r = await start({ song: UNKNOWN, enabled: true });
  r.release(); await settle(r.clock, 100); await settle(r.clock, 400);
  return (J(r.captures) === J([{ seconds: 30, mute: false }]) && r.sent.length === 1 && songsOf(r, 'brand new act').length === 1) || J({ captures: r.captures, sent: r.sent.length, heard: heardOf(r) });
});
await t('the switch off: a store copy records nothing', async () => {
  const r = await start({ song: UNKNOWN, enabled: false, settings: { localAudio: false } });
  await settle(r.clock, 400);
  return (r.captures.length === 0 && !heardOf(r)) || J({ captures: r.captures, heard: heardOf(r) });
});
await t('paused or a hidden page: a store copy records nothing', async () => {
  const a = await start({ song: UNKNOWN, enabled: false, settings: { paused: true } });
  const b = await start({ song: UNKNOWN, enabled: false, hidden: true });
  await settle(a.clock, 400); await settle(b.clock, 400);
  return (a.captures.length === 0 && b.captures.length === 0) || J({ a: a.captures, b: b.captures });
});
await t('two stored songs at 0.95+: the artist is skipped in Optimal', async () => {
  const r = await start({ song: UNKNOWN, enabled: false, settings: { mode: 'optimal', modeChosen: true }, heard: twoSongs('Brand New Act') });
  await settle(r.clock, 400); await settle(r.clock, 400);
  return r.calls.next >= 1 || J({ next: r.calls.next });
});
await t('the same in List only: not skipped', async () => {
  const r = await start({ song: UNKNOWN, enabled: false, settings: { mode: 'lists', modeChosen: true }, heard: twoSongs('Brand New Act') });
  await settle(r.clock, 400); await settle(r.clock, 400);
  return r.calls.next === 0 || J({ next: r.calls.next });
});
await t('the switch off in Optimal: not skipped', async () => {
  const r = await start({ song: UNKNOWN, enabled: false, settings: { mode: 'optimal', modeChosen: true, localAudio: false }, heard: twoSongs('Brand New Act') });
  await settle(r.clock, 400); await settle(r.clock, 400);
  return r.calls.next === 0 || J({ next: r.calls.next });
});
await t('Never skip wins over a local verdict', async () => {
  const r = await start({ song: UNKNOWN, enabled: false, settings: { mode: 'optimal', modeChosen: true }, heard: twoSongs('Brand New Act'), neverSkip: ['Brand New Act'] });
  await settle(r.clock, 400); await settle(r.clock, 400);
  return r.calls.next === 0 || J({ next: r.calls.next });
});
await t('one stored song at 0.99 only: not skipped in Optimal', async () => {
  const one = { artists: { 'brand new act': { name: 'Brand New Act', ids: [], songs: { 'song a': 0.99 }, at: 1 } } };
  const r = await start({ song: UNKNOWN, enabled: false, settings: { mode: 'optimal', modeChosen: true }, heard: one });
  await settle(r.clock, 400); await settle(r.clock, 400);
  return r.calls.next === 0 || J({ next: r.calls.next });
});

console.log(fails.length ? fails.map(f => 'PROBE FAIL ' + f).join('\n') : 'probe ok');
if (fails.length) process.exit(1);
