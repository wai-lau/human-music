// Release-cadence facts for the AI review, computed in code from Deezer's album list
// (decision 2026-12-01). Measured on the labelled artists, the best rule built from these
// facts still caught 5% of people, so they never settle an artist on their own: the review
// gets them as checked numbers instead of estimating them itself.
const DAY_MS = 864e5;
const SINCE = Date.parse('2024-01-01T00:00:00Z');

// A title without edition words or bracketed parts, so editions of one release match.
function baseTitle(t) {
  return String(t || '').toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s[+:\u2013\u2014-]\s.*$/, ' ')
    .replace(/\b(deluxe|edition|expanded|remaster(ed)?|anniversary|bonus|version|live|acoustic|instrumentals?|sped up|slowed)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// The most releases dated 2024-01-01 or later inside any 365 days.
function busiest(list) {
  const t = list.map((r) => Date.parse(r.d + 'T00:00:00Z')).filter((x) => x >= SINCE);
  let best = 0;
  for (let i = 0; i < t.length; i++) {
    let n = 0;
    for (let j = i; j < t.length && t[j] - t[i] < 365 * DAY_MS; j++) n++;
    if (n > best) best = n;
  }
  return best;
}

// The facts from a Deezer album list: one entry per release (editions of the same title, such
// as deluxe or "+ bonus", collapse to the first), singles counted apart from albums and EPs.
// null when nothing is dated.
export function factsFromAlbums(id, data) {
  const seen = new Map();
  for (const a of data) {
    const d = a && a.release_date;
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const kind = a.record_type === 'single' ? 'single' : 'album';
    const key = kind + ':' + baseTitle(a.title);
    if (!seen.has(key) || seen.get(key).d > d) seen.set(key, { d, kind });
  }
  const releases = [...seen.values()].sort((x, y) => (x.d < y.d ? -1 : 1));
  if (!releases.length) return null;
  const first = Number(releases[0].d.slice(0, 4));
  return {
    deezerArtistId: id,
    albums: releases.filter((r) => r.kind === 'album').length,
    singles: releases.filter((r) => r.kind === 'single').length,
    firstReleaseYear: first,
    anyReleaseBefore2020: first < 2020,
    busiestAlbums12MonthsSince2024: busiest(releases.filter((r) => r.kind === 'album')),
    busiestSingles12MonthsSince2024: busiest(releases.filter((r) => r.kind === 'single')),
  };
}

export function createReleaseFacts({ fetch, linker }) {
  async function factsFor(artist) {
    try {
      const id = await linker.deezerArtistFor(artist);
      if (id === null || id === undefined) return null;
      const res = await fetch(`https://api.deezer.com/artist/${id}/albums?limit=300`, {
        redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(15000),
      });
      if (!res || !res.ok) return null;
      const body = await res.json();
      return factsFromAlbums(id, (body && body.data) || []);
    } catch {
      return null;
    }
  }
  return { factsFor };
}
