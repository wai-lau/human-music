// SQLite store (node:sqlite, no flag needed from Node 22.13). Verdicts, artist keys, SH Labs
// scores, the daily counter and small state values. The queue (queue.mjs) adds its own
// tables through store.db.
//
// Bound values are strings, integers and null only: older Node 22 builds refuse
// undefined and booleans as parameters.
import { DatabaseSync } from 'node:sqlite';
import { artistKeys } from './names.mjs';

const VERDICTS = new Set(['ai', 'human', 'unsure']);
const SOURCES = new Set(['live', 'calibration']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS artists (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  verdict TEXT NOT NULL,
  confidence INTEGER NOT NULL,
  raw_confidence INTEGER NOT NULL,
  signals TEXT NOT NULL,
  reasons TEXT NOT NULL,
  sources TEXT NOT NULL,
  model TEXT NOT NULL,
  checked TEXT NOT NULL,
  source TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS artist_keys (
  key TEXT NOT NULL,
  artist_id INTEGER NOT NULL,
  PRIMARY KEY (key, artist_id)
);
CREATE INDEX IF NOT EXISTS artist_keys_artist ON artist_keys (artist_id);
CREATE TABLE IF NOT EXISTS scores (
  artist_id INTEGER NOT NULL,
  track_id TEXT NOT NULL,
  probability REAL NOT NULL,
  label TEXT,
  generator TEXT,
  audio_source TEXT,
  at TEXT NOT NULL,
  PRIMARY KEY (artist_id, track_id)
);
CREATE TABLE IF NOT EXISTS counters (
  day TEXT PRIMARY KEY,
  n INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rechecks (
  artist_id INTEGER PRIMARY KEY,
  tried TEXT,
  renewed TEXT
);
CREATE TABLE IF NOT EXISTS state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS player_prints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  title TEXT NOT NULL,
  artist_line TEXT NOT NULL,
  label TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  print TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audio_prints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  keys TEXT NOT NULL,
  name TEXT NOT NULL,
  print TEXT NOT NULL,
  prob REAL NOT NULL
);
`;

function checkVerdict(v) {
  if (!v || typeof v !== 'object') throw new TypeError('verdict must be an object');
  if (!VERDICTS.has(v.verdict)) throw new TypeError('verdict word must be ai, human or unsure');
  for (const f of ['confidence', 'rawConfidence']) {
    if (!Number.isInteger(v[f]) || v[f] < 0 || v[f] > 100) throw new TypeError(f + ' must be an integer 0-100');
  }
  if (!SOURCES.has(v.source)) throw new TypeError('source must be live or calibration');
  if (typeof v.checked !== 'string' || !DAY.test(v.checked)) throw new TypeError('checked must be YYYY-MM-DD');
  if (typeof v.model !== 'string') throw new TypeError('model must be a string');
}

const DAY_MS = 86400000;

// A failed or unsure recheck is tried again after this many days (at most the recheck age itself).
export const retryDaysFor = (days) => Math.min(7, days);

function dayMinus(day, n) {
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// A verdict is due for a recheck once it is `days` old (any verdict, any model), unless a recheck
// was tried inside the retry window and left it standing.
export function isDue(v, nowMs, days) {
  const age = (nowMs - Date.parse(v.checked + 'T00:00:00Z')) / DAY_MS;
  if (!(age >= days)) return false;
  if (v.recheckTried) {
    const since = (nowMs - Date.parse(v.recheckTried + 'T00:00:00Z')) / DAY_MS;
    if (since < retryDaysFor(days)) return false;
  }
  return true;
}

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(SCHEMA);

  const q = {
    keyOwners: db.prepare('SELECT artist_id FROM artist_keys WHERE key = ?'),
    insertArtist: db.prepare(`INSERT INTO artists
      (name, verdict, confidence, raw_confidence, signals, reasons, sources, model, checked, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    updateArtist: db.prepare(`UPDATE artists SET name = ?, verdict = ?, confidence = ?, raw_confidence = ?,
      signals = ?, reasons = ?, sources = ?, model = ?, checked = ?, source = ? WHERE id = ?`),
    setKey: db.prepare('INSERT OR IGNORE INTO artist_keys (key, artist_id) VALUES (?, ?)'),
    moveKeys: db.prepare('UPDATE OR IGNORE artist_keys SET artist_id = ? WHERE artist_id = ?'),
    dropKeys: db.prepare('DELETE FROM artist_keys WHERE artist_id = ?'),
    moveScores: db.prepare('UPDATE OR IGNORE scores SET artist_id = ? WHERE artist_id = ?'),
    dropScores: db.prepare('DELETE FROM scores WHERE artist_id = ?'),
    dropArtist: db.prepare('DELETE FROM artists WHERE id = ?'),
    getArtist: db.prepare('SELECT * FROM artists WHERE id = ?'),
    keysOf: db.prepare('SELECT key FROM artist_keys WHERE artist_id = ?'),
    publishable: db.prepare("SELECT * FROM artists WHERE source = 'live' ORDER BY id"),
    putScore: db.prepare(`INSERT OR REPLACE INTO scores (artist_id, track_id, probability, label, generator, audio_source, at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`),
    getScores: db.prepare('SELECT track_id, probability, label, generator, audio_source, at FROM scores WHERE artist_id = ? ORDER BY rowid'),
    getCount: db.prepare('SELECT n FROM counters WHERE day = ?'),
    bumpCount: db.prepare('INSERT INTO counters (day, n) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1'),
    triedOf: db.prepare('SELECT tried FROM rechecks WHERE artist_id = ?'),
    setTried: db.prepare(`INSERT INTO rechecks (artist_id, tried) VALUES (?, ?)
      ON CONFLICT(artist_id) DO UPDATE SET tried = excluded.tried`),
    setRenewed: db.prepare(`INSERT INTO rechecks (artist_id, renewed) VALUES (?, ?)
      ON CONFLICT(artist_id) DO UPDATE SET renewed = excluded.renewed`),
    getState: db.prepare('SELECT value FROM state WHERE key = ?'),
    setState: db.prepare('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)'),
  };

  function toVerdict(row) {
    const out = {
      id: row.id,
      name: row.name,
      verdict: row.verdict,
      confidence: row.confidence,
      rawConfidence: row.raw_confidence,
      signals: JSON.parse(row.signals),
      reasons: JSON.parse(row.reasons),
      sources: JSON.parse(row.sources),
      model: row.model,
      checked: row.checked,
      source: row.source,
    };
    const t = q.triedOf.get(row.id);
    if (t && t.tried) out.recheckTried = t.tried;
    for (const { key } of q.keysOf.all(row.id)) {
      if (key.startsWith('sp:')) out.spotifyId = key.slice(3);
      else if (key.startsWith('yt:')) out.channelId = key.slice(3);
    }
    return out;
  }

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      db.exec('COMMIT');
      return r;
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
      throw e;
    }
  }

  // The Spotify and YouTube ID keys among a list of keys (a record has at most one of each).
  function idsIn(keys) {
    const ids = {};
    for (const k of keys) {
      if (k.startsWith('sp:')) ids.sp = k;
      else if (k.startsWith('yt:')) ids.yt = k;
    }
    return ids;
  }

  // Two records conflict when both have a Spotify ID, or both a channel ID, and they differ.
  function conflicts(a, b) {
    return Boolean((a.sp && b.sp && a.sp !== b.sp) || (a.yt && b.yt && a.yt !== b.yt));
  }

  function ownersOf(keys) {
    const ids = new Set();
    for (const k of keys) for (const r of q.keyOwners.all(k)) ids.add(r.artist_id);
    return [...ids].sort((a, b) => a - b);
  }

  // The artists these keys refer to. Records sharing an ID come first. Failing that, the one
  // record sharing the name, if its IDs do not conflict. A name shared by several records is
  // ambiguous and refers to none of them (unsure means investigate, never reuse).
  function resolve(keys) {
    const mine = idsIn(keys);
    const free = (id) => !conflicts(idsIn(q.keysOf.all(id).map(r => r.key)), mine);
    const byId = ownersOf(keys.filter(k => !k.startsWith('nm:'))).filter(free);
    if (byId.length) return byId;
    const byName = ownersOf(keys.filter(k => k.startsWith('nm:'))).filter(free);
    return byName.length === 1 ? byName : [];
  }

  return {
    db,
    close() { db.close(); },

    putVerdict(v) {
      checkVerdict(v);
      const keys = artistKeys(v);
      const vals = [
        v.name, v.verdict, v.confidence, v.rawConfidence,
        JSON.stringify(v.signals || []), JSON.stringify(v.reasons || []), JSON.stringify(v.sources || []),
        v.model, v.checked, v.source,
      ];
      return transaction(() => {
        const owners = resolve(keys);
        let id;
        if (owners.length === 0) {
          id = Number(q.insertArtist.run(...vals).lastInsertRowid);
        } else {
          id = owners[0];
          for (const other of owners.slice(1)) {
            q.moveKeys.run(id, other);
            q.moveScores.run(id, other);
            q.dropScores.run(other);
            q.dropKeys.run(other);
            q.dropArtist.run(other);
          }
          q.updateArtist.run(...vals, id);
        }
        for (const k of keys) q.setKey.run(k, id);
        return id;
      });
    },

    findVerdict(keys) {
      const owners = resolve(keys);
      if (owners.length === 0) return null;
      return toVerdict(q.getArtist.get(owners[0]));
    },

    listPublishable() {
      return q.publishable.all().map(toVerdict);
    },

    // Verdicts due for a recheck (any model, any word), oldest first, a fair mix: half AI, half
    // passes (human, unsure), the other side filling in when one runs short.
    listDue(day, limit, days = 30) {
      const cutoff = dayMinus(day, days);
      const retryCutoff = dayMinus(day, retryDaysFor(days));
      const dueRows = (cond, n) => db.prepare(`
        SELECT a.* FROM artists a LEFT JOIN rechecks r ON r.artist_id = a.id
        WHERE a.source = 'live' AND a.model != 'owner' AND ${cond} AND a.checked <= ?
          AND (r.tried IS NULL OR r.tried <= ?)
        ORDER BY a.checked ASC, a.id ASC LIMIT ?
      `).all(cutoff, retryCutoff, n);
      const aiN = Math.floor(limit / 2);
      const ai = dueRows("a.verdict = 'ai'", limit).map(toVerdict);
      const pass = dueRows("a.verdict IN ('human', 'unsure')", limit).map(toVerdict);
      const takeAi = Math.min(ai.length, Math.max(aiN, limit - pass.length));
      const takePass = Math.min(pass.length, limit - takeAi);
      return [...ai.slice(0, takeAi), ...pass.slice(0, takePass)]
        .sort((x, y) => (x.checked < y.checked ? -1 : x.checked > y.checked ? 1 : x.id - y.id));
    },

    markRecheckTried(id, day) { q.setTried.run(id, day); },
    markRenewed(id, day) { q.setRenewed.run(id, day); },

    recheckStats(day, days = 30) {
      const cutoff = dayMinus(day, days);
      const retryCutoff = dayMinus(day, retryDaysFor(days));
      const n = (sql, ...a) => db.prepare(sql).get(...a).n;
      return {
        due: n(`SELECT COUNT(*) AS n FROM artists a LEFT JOIN rechecks r ON r.artist_id = a.id
          WHERE a.source = 'live' AND a.checked <= ? AND (r.tried IS NULL OR r.tried <= ?)`, cutoff, retryCutoff),
        attempted: n(`SELECT COUNT(*) AS n FROM artists a JOIN rechecks r ON r.artist_id = a.id
          WHERE a.source = 'live' AND a.checked <= ? AND r.tried > ?`, cutoff, retryCutoff),
        refreshed: n(`SELECT COUNT(*) AS n FROM rechecks r JOIN artists a ON a.id = r.artist_id
          WHERE a.source = 'live' AND r.renewed >= ?`, cutoff),
      };
    },

    putScores(artistId, scores) {
      transaction(() => {
        for (const s of scores) {
          q.putScore.run(artistId, String(s.trackId), s.probability, s.label ?? null, s.generator ?? null, s.audioSource ?? null, s.at);
        }
      });
    },

    getScores(artistId) {
      return q.getScores.all(artistId).map(r => ({
        trackId: r.track_id, probability: r.probability, label: r.label, generator: r.generator, audioSource: r.audio_source, at: r.at,
      }));
    },

    count(day) {
      const r = q.getCount.get(day);
      return r ? r.n : 0;
    },

    bump(day) {
      return transaction(() => {
        q.bumpCount.run(day);
        return q.getCount.get(day).n;
      });
    },

    getState(key) {
      const r = q.getState.get(key);
      return r ? JSON.parse(r.value) : null;
    },

    setState(key, value) {
      q.setState.run(key, JSON.stringify(value === undefined ? null : value));
    },

    putPlayerPrint({ at, title, artistLine, label, seconds, print }) {
      const row = db.prepare(`
        INSERT INTO player_prints (at, title, artist_line, label, seconds, print)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(at, title, artistLine, label, seconds, JSON.stringify(print));
      return row.lastInsertRowid;
    },

    listPlayerPrints() {
      return db.prepare(`
        SELECT id, at, title, artist_line as artistLine, label, seconds, print FROM player_prints ORDER BY id ASC
      `).all().map(row => ({
        ...row,
        print: JSON.parse(row.print),
      }));
    },

    putAudioPrint({ at, keys, name, print, prob }) {
      const row = db.prepare(`
        INSERT INTO audio_prints (at, keys, name, print, prob) VALUES (?, ?, ?, ?, ?)
      `).run(at, JSON.stringify(keys), name, JSON.stringify(Array.from(print)), prob);
      return row.lastInsertRowid;
    },

    listAudioPrints() {
      return db.prepare(`
        SELECT id, at, keys, name, print, prob FROM audio_prints ORDER BY id ASC
      `).all().map(row => ({
        ...row,
        keys: JSON.parse(row.keys),
        print: JSON.parse(row.print),
      }));
    },

    countPlayerPrints(dayPrefix) {
      const row = db.prepare(`
        SELECT COUNT(*) as n FROM player_prints WHERE at LIKE ?
      `).get(dayPrefix + '%');
      return row.n;
    },

    transaction,
  };
}
