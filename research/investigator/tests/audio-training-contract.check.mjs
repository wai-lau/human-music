// Specification test: keep every audio-model run and export it with the artist's verdict, so the
// model can be retrained on outcomes (design: docs/design/2026-12-01-local-audio-verdicts-design.md,
// part 2).
//
// src/fakeprintlayer.mjs: createFakeprintLayer gains an optional `keep(artist, print, prob)`;
//   for every preview it scores, it calls keep with the artist object it was given, the
//   fakeprint as a plain array of 510 numbers, and that preview's probability. Without keep it
//   behaves as before. A keep that throws never changes scoreArtist's result.
// src/store.mjs gains an audio_prints table and:
//   putAudioPrint({ at: ISO string, keys: string[] (artistKeys of the artist), name, print: number[510], prob })
//   listAudioPrints() -> [{ id, at, keys, name, print, prob }] oldest first
// src/main.mjs passes keep to the layer: store.putAudioPrint with now() as ISO, artistKeys(artist).
// src/cli.mjs gains `export-training`: one JSON object per line on stdout, nothing else:
//   - each audio print: { source: 'preview', at, name, prob, print, verdict, confidence, model }
//     with the artist's verdict from store.findVerdict(keys);
//   - each player print: { source: 'player', at, name, label, print, verdict, confidence, model },
//     name = the lead artist of artistLine (the text before the first ' • ', then before the
//     first ', ' or ' & '), verdict from findVerdict(artistKeys({ name }));
//   - a print is left out when the artist has no verdict, the verdict is 'unsure', or the verdict's
//     model is 'fakeprint' (the model never learns from its own calls).
// Run from research/investigator: node tests/audio-training-contract.check.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './harness.mjs';
import { openStore } from '../src/store.mjs';
import { artistKeys } from '../src/names.mjs';
import { createFakeprintLayer } from '../src/fakeprintlayer.mjs';

const J = (v) => JSON.stringify(v);
const print = (v = 0.5) => Array.from({ length: 510 }, (_, i) => (i === 0 ? 1 : v));
const verdict = (name, word, model, confidence = 90) => ({ name, verdict: word, confidence, rawConfidence: confidence, signals: [], reasons: [], sources: [], model, checked: '2026-11-30', source: 'live' });

// A layer whose network is faked: two previews, each decoded to enough samples.
function fakeLayer(keep) {
  const preview = (n) => ({ preview: `https://cdn.example/p${n}.mp3`, artist: { id: 7 }, title: 'S' + n });
  const fetch = async (url) => {
    if (url.includes('/artist/7/top')) return { ok: true, status: 200, json: async () => ({ data: [preview(1), preview(2)] }), text: async () => J({ data: [preview(1), preview(2)] }) };
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8), headers: { get: () => null } };
  };
  const decode = async () => { const a = new Float32Array(44100 * 12); for (let i = 0; i < a.length; i++) a[i] = Math.sin(i / 3) * 0.5; return a; };
  const model = { mean: Array(510).fill(0), scale: Array(510).fill(1), coef: Array(510).fill(0), intercept: 0 };
  return createFakeprintLayer({ fetch, decode, model, linker: { deezerArtistFor: async () => 7 }, ...(keep ? { keep } : {}) });
}

function exportLines(setup) {
  const dir = mkdtempSync(join(tmpdir(), 'hm-train-'));
  try {
    const path = join(dir, 'investigator.db');
    const s = openStore(path);
    setup(s);
    s.close();
    const r = spawnSync(process.execPath, ['src/cli.mjs', 'export-training'], { env: { ...process.env, HM_DATA_DIR: dir, HM_DB_PATH: path }, encoding: 'utf8' });
    if (r.status !== 0) return { error: r.stderr.slice(0, 300) || 'exit ' + r.status };
    return { lines: r.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

await run([
  ['the layer calls keep once per scored preview with the artist, a 510-number array and its probability', async () => {
    const kept = [];
    const artist = { name: 'Some Act' };
    const probs = await fakeLayer((a, p, prob) => kept.push({ a, len: Array.isArray(p) ? p.length : 'not an array', prob })).scoreArtist(artist);
    return (probs.length === 2 && kept.length === 2 && kept.every((k) => k.a === artist && k.len === 510 && typeof k.prob === 'number') && kept[0].prob === probs[0]) || J({ probs, kept: kept.map((k) => ({ len: k.len, prob: k.prob })) });
  }],
  ['a keep that throws does not change the scores; no keep behaves as before', async () => {
    const a = await fakeLayer(() => { throw new Error('disk full'); }).scoreArtist({ name: 'Some Act' });
    const b = await fakeLayer(null).scoreArtist({ name: 'Some Act' });
    return (a.length === 2 && b.length === 2 && J(a) === J(b)) || J({ a, b });
  }],
  ['the store keeps audio prints, oldest first', () => {
    const s = openStore(':memory:');
    s.putAudioPrint({ at: '2026-12-01T01:00:00Z', keys: ['nm:first act'], name: 'First Act', print: print(0.25), prob: 0.4 });
    s.putAudioPrint({ at: '2026-12-01T02:00:00Z', keys: ['nm:second act'], name: 'Second Act', print: print(), prob: 0.9 });
    const rows = s.listAudioPrints(); s.close();
    return (rows.length === 2 && rows[0].name === 'First Act' && J(rows[0].keys) === J(['nm:first act']) && rows[0].print.length === 510 && rows[0].print[1] === 0.25 && rows[1].prob === 0.9 && rows[0].at.startsWith('2026-12-01')) || J(rows.map((r) => ({ ...r, print: r.print && r.print.length })));
  }],
  ['main.mjs passes keep to the layer, writing through putAudioPrint', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../src/main.mjs', import.meta.url), 'utf8');
    return (/keep\s*:/.test(src) && /putAudioPrint/.test(src)) || 'not wired';
  }],
  ['export-training labels prints from verdicts and leaves out unsure, missing and fakeprint-made ones', () => {
    const r = exportLines((s) => {
      s.putVerdict(verdict('AI Act', 'ai', 'spotify-label', 100));
      s.putVerdict(verdict('Person Act', 'human', 'opus'));
      s.putVerdict(verdict('Unsure Act', 'unsure', 'opus', 50));
      s.putVerdict(verdict('Self Act', 'ai', 'fakeprint'));
      for (const name of ['AI Act', 'Person Act', 'Unsure Act', 'Self Act', 'Nobody Act']) {
        s.putAudioPrint({ at: '2026-12-01T01:00:00Z', keys: artistKeys({ name }), name, print: print(), prob: 0.5 });
      }
      s.putPlayerPrint({ at: '2026-12-01T03:00:00Z', title: 'Song', artistLine: 'Person Act, Guest • Album • 2025', label: 'played', seconds: 30, print: print() });
      s.putPlayerPrint({ at: '2026-12-01T04:00:00Z', title: 'Song', artistLine: 'AI Act & Other • Single', label: 'ai', seconds: 12, print: print() });
      s.putPlayerPrint({ at: '2026-12-01T05:00:00Z', title: 'Song', artistLine: 'Nobody Act', label: 'played', seconds: 30, print: print() });
    });
    if (r.error) return r.error;
    const got = r.lines.map((l) => [l.source, l.name, l.verdict, l.model, Array.isArray(l.print) ? l.print.length : 0].join('|')).sort();
    const want = ['player|AI Act|ai|spotify-label|510', 'player|Person Act|human|opus|510', 'preview|AI Act|ai|spotify-label|510', 'preview|Person Act|human|opus|510'];
    const ok = J(got) === J(want) && r.lines.every((l) => typeof l.at === 'string' && Number.isInteger(l.confidence))
      && r.lines.filter((l) => l.source === 'preview').every((l) => l.prob === 0.5)
      && r.lines.filter((l) => l.source === 'player').every((l) => l.label === 'played' || l.label === 'ai');
    return ok || J({ got, want });
  }],
]);
