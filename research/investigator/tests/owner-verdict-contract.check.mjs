// Specification test: the owner's verdict, and the strong-sign rule applied to stored verdicts
// (owner rule, 2026-12-02: an AI verdict needs a strong sign; footprint and catalogue signs alone
// stay unsure).
//
// cli `set-verdict <key> <ai|human|unsure> [note words]`: the artist with that key gets the
//   verdict with model 'owner', confidence 100 for ai or human and 50 for unsure, reasons [note]
//   (or ['set by the owner']), checked today; its other keys stay. Unknown key or word: exit 1.
//   store.listDue never returns an owner verdict, so a monthly recheck can't undo it.
// cli `require-strong-sign`: every stored 'ai' verdict with model 'claude-score' whose signals
//   hold none of S1, S2, S3, S4, M2, M3 becomes 'unsure' with confidence min(old, 59), its other
//   fields kept; prints how many changed. Running it again changes nothing.
// Run from research/investigator: node tests/owner-verdict-contract.check.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './harness.mjs';
import { openStore } from '../src/store.mjs';
import { runCli } from '../src/cli.mjs';

const J = (v) => JSON.stringify(v);
const v = (name, word, model, signals, extra = {}) => ({ name, verdict: word, confidence: 94, rawConfidence: 97, signals, reasons: ['r'], sources: ['https://example.com/x'], model, checked: '2026-10-01', source: 'live', ...extra });

async function withDb(setup, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'hm-owner-'));
  try {
    const s = openStore(join(dir, 'investigator.db')); setup(s); s.close();
    const lines = [];
    const cli = (args) => runCli(args, { HM_DATA_DIR: dir }, { out: (l) => lines.push(l), now: () => new Date('2026-12-02T12:00:00Z') });
    return await fn({ cli, lines, open: () => openStore(join(dir, 'investigator.db')) });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

await run([
  ['set-verdict marks an artist unsure as the owner', () => withDb((s) => s.putVerdict(v('Some Act', 'ai', 'claude-score', ['M5', 'W1'], { spotifyId: 'A'.repeat(22) })), async ({ cli, open }) => {
    const code = await cli(['set-verdict', 'nm:some act', 'unsure', 'real', 'producer?']);
    const s = open(); const got = s.findVerdict(['sp:' + 'A'.repeat(22)]); s.close();
    return (code === 0 && got && got.verdict === 'unsure' && got.model === 'owner' && got.confidence === 50 && J(got.reasons) === J(['real producer?']) && got.checked === '2026-12-02') || J({ code, got });
  })],
  ['set-verdict human is 100; unknown key or word exits 1', () => withDb((s) => s.putVerdict(v('Some Act', 'ai', 'claude-score', ['M5'])), async ({ cli, open }) => {
    const ok = await cli(['set-verdict', 'nm:some act', 'human']);
    const s = open(); const got = s.findVerdict(['nm:some act']); s.close();
    const bad1 = await cli(['set-verdict', 'nm:nobody', 'human']);
    const bad2 = await cli(['set-verdict', 'nm:some act', 'maybe']);
    return (ok === 0 && got.verdict === 'human' && got.confidence === 100 && J(got.reasons) === J(['set by the owner']) && bad1 === 1 && bad2 === 1) || J({ ok, got, bad1, bad2 });
  })],
  ['an owner verdict is never due for a recheck', () => withDb((s) => { s.putVerdict(v('Old Act', 'ai', 'claude-score', ['M5'])); s.putVerdict(v('Owner Act', 'unsure', 'owner', [])); }, async ({ open }) => {
    const s = open(); const due = s.listDue('2026-12-02', 10, 30).map((x) => x.name); s.close();
    return (due.includes('Old Act') && !due.includes('Owner Act')) || J(due);
  })],
  ['require-strong-sign turns weak-only AI verdicts unsure, keeps strong ones and other models', () => withDb((s) => {
    s.putVerdict(v('Weak Act', 'ai', 'claude-score', ['M5', 'W1', 'M6']));
    s.putVerdict(v('Audio Act', 'ai', 'claude-score', ['M3', 'W1']));
    s.putVerdict(v('Label Act', 'ai', 'claude-score', ['S1', 'deezer_ai_label']));
    s.putVerdict(v('Spotify Act', 'ai', 'spotify-label', ['M1']));
  }, async ({ cli, lines, open }) => {
    const code = await cli(['require-strong-sign']);
    const again = await cli(['require-strong-sign']);
    const s = open(); const get = (n) => s.findVerdict(['nm:' + n.toLowerCase()]);
    const r = { weak: get('Weak Act'), audio: get('Audio Act').verdict, label: get('Label Act').verdict, spotify: get('Spotify Act').verdict }; s.close();
    return (code === 0 && again === 0 && r.weak.verdict === 'unsure' && r.weak.confidence === 59 && r.weak.model === 'claude-score' && J(r.weak.signals) === J(['M5', 'W1', 'M6'])
      && r.audio === 'ai' && r.label === 'ai' && r.spotify === 'ai' && /\b1\b/.test(lines[0] || '') && /\b0\b/.test(lines[1] || '')) || J({ code, again, r, lines });
  })],
]);
