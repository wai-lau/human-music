---
paths:
  - "extension/**"
  - "scripts/{build-firefox.sh,pack-crx.sh,pack-firefox.sh,store-manifest.mjs,verify-pack.mjs}"
---

# Extension rules

Loaded when a file under `extension/` or a pack script is read or edited. Spec:
`docs/design/2026-11-11-human-music-design.md`; decisions: `docs/archaeology.md`.

- Each file in `extension/` is an IIFE that sets `globalThis.HM.<name>`: plain scripts, no
  build step, no dependencies.
- YouTube Music page facts (selectors, what works) are in the spec; they were checked live
  on 2026-11-11 and YouTube changes them without notice. A change to a page selector
  updates the stand-in page in `e2e/pages/` too.
- Local audio verdicts (0.1.12, released 2026-12-02): every copy scores songs in the
  browser; an artist acts like a listed one only when two songs score 0.95 or more, in
  Optimal and Aggressive (`extension/src/core/heard.js`, design
  `docs/design/2026-12-01-local-audio-verdicts-design.md`).
- Dislikes and unlikes act only on sure matches. Block artist blocks the lead artist.
- Synthesized voices (built-in rule list `synth-voices`, names in `HM.lists.VOICE_NAMES`)
  count for nothing in credits: voice only is skipped, voice plus anyone else is decided by
  the rest. Keep the names distinctive: a name a real person uses never goes on it.
- Matching is name OR ID on YouTube Music (owner decision; the hardening's ID veto was
  reverted 2026-11-25). On Spotify an entry with a Spotify ID matches only that artist
  (2026-12-08): a same-named artist with another ID plays.
- Several credits (2026-12-08): one listed AI artist hides a song, album or video row; mix
  and playlist cards (`collection: true`, set by the page readers) need every name listed;
  one that stays has its listed names hidden (`listedNames`, `trimNames`; text kept in
  hidden spans so the next read is the same).
- Spotify-made "This Is / Radio / Mix" playlists (IDs `37i9dQZF1…`) count as their artist's
  (2026-12-08).
- The recording code ships in every copy; only sending stays with the dev copy, which
  records audio fingerprints for training and sends them.
- Store packs are checked by `scripts/verify-pack.mjs` before a release.
