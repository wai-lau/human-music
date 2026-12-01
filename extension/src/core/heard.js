// Local audio verdicts: per-artist song scores from the audio model, kept in the browser
// (docs/design/2026-12-01-local-audio-verdicts-design.md). Sets globalThis.HM.heard.
//
// An artist counts as AI-generated only when two different songs each scored 0.95 or more;
// anything less is no verdict, so an unsure artist plays.
(function () {
  'use strict';
  if (!Object.getOwnPropertyDescriptor(globalThis, 'HM')) globalThis.HM = {};

  const BAR = 0.95;
  const MAX_SONGS = 10;
  const MAX_ARTISTS = 2000;
  const LENGTH = 510;

  // The audio model: sigmoid(intercept + sum(coef[i] * (print[i] - mean[i]) / scale[i])).
  // Anything malformed scores 0, which never makes a verdict.
  function score(print, model) {
    try {
      if (!Array.isArray(print) && !(print && typeof print.length === 'number' && typeof print !== 'string')) return 0;
      if (print.length !== LENGTH) return 0;
      const m = model || {};
      if (![m.mean, m.scale, m.coef].every(a => Array.isArray(a) && a.length === LENGTH) || !Number.isFinite(m.intercept)) return 0;
      let z = m.intercept;
      for (let i = 0; i < LENGTH; i++) {
        const x = print[i];
        if (!Number.isFinite(x) || !m.scale[i]) return 0;
        z += m.coef[i] * (x - m.mean[i]) / m.scale[i];
      }
      const p = 1 / (1 + Math.exp(-z));
      return Number.isFinite(p) ? p : 0;
    } catch (e) {
      return 0;
    }
  }

  function record(state, entry) {
    const e = entry || {};
    const name = typeof e.name === 'string' ? e.name.trim() : '';
    const key = name ? HM.text.normalize(name) : '';
    const song = typeof e.title === 'string' ? HM.text.titleKey(e.title) : '';
    const s = e.score;
    if (!key || !song || typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s > 1) return state;

    const artists = Object.assign({}, state && state.artists);
    const old = artists[key];
    const songs = Object.assign({}, old && old.songs);
    if (!(songs[song] >= s)) songs[song] = s;
    // At most MAX_SONGS songs: the lowest scores go first.
    const kept = Object.entries(songs).sort((a, b) => b[1] - a[1]).slice(0, MAX_SONGS);
    const ids = old && Array.isArray(old.ids) ? old.ids.slice() : [];
    for (const id of Array.isArray(e.ids) ? e.ids : []) if (typeof id === 'string' && id && !ids.includes(id)) ids.push(id);
    artists[key] = { name: (old && old.name) || name, ids, songs: Object.fromEntries(kept), at: Number.isFinite(e.at) ? e.at : 0 };

    // At most MAX_ARTISTS artists: the least recently updated go first.
    const keys = Object.keys(artists);
    if (keys.length > MAX_ARTISTS) {
      keys.sort((a, b) => (artists[a].at || 0) - (artists[b].at || 0));
      for (const k of keys.slice(0, keys.length - MAX_ARTISTS)) delete artists[k];
    }
    return { artists };
  }

  function verdictFor(a) {
    if (!a || !a.songs) return null;
    const high = Object.values(a.songs).filter(v => v >= BAR).sort((x, y) => y - x);
    if (high.length < 2) return null;
    return { confidence: Math.floor(100 * high[1]), songs: high.length };
  }

  function verdict(state, name) {
    if (!state || !state.artists || typeof name !== 'string') return null;
    return verdictFor(state.artists[HM.text.normalize(name)]);
  }

  function list(state) {
    if (!state || !state.artists) return [];
    const out = [];
    for (const a of Object.values(state.artists)) {
      const v = verdictFor(a);
      if (v) out.push({ name: a.name, ids: a.ids || [], confidence: v.confidence });
    }
    return out;
  }

  globalThis.HM.heard = { score, record, verdict, list, BAR };
})();
