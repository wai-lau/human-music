// Release-cadence facts for the AI review, computed in code from Deezer's album list
// (decision 2026-12-01). Measured on the labelled artists, the best rule built from these
// facts still caught 5% of people, so they never settle an artist on their own: the review
// gets them as checked numbers instead of estimating them itself.
const DAY_MS = 864e5;
const SINCE = Date.parse('2024-01-01T00:00:00Z');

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
      const dates = ((body && body.data) || [])
        .map((a) => a && a.release_date)
        .filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
        .sort();
      if (!dates.length) return null;
      const recent = dates.map((d) => Date.parse(d + 'T00:00:00Z')).filter((t) => t >= SINCE);
      let busiest = 0;
      for (let i = 0; i < recent.length; i++) {
        let n = 0;
        for (let j = i; j < recent.length && recent[j] - recent[i] < 365 * DAY_MS; j++) n++;
        if (n > busiest) busiest = n;
      }
      const first = Number(dates[0].slice(0, 4));
      return {
        deezerArtistId: id,
        releases: dates.length,
        firstReleaseYear: first,
        anyReleaseBefore2020: first < 2020,
        busiest12MonthsSince2024: busiest,
      };
    } catch {
      return null;
    }
  }
  return { factsFor };
}
