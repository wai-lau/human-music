---
paths:
  - "research/**"
---

# Investigator and research rules

Loaded when a file under `research/` is read or edited. Notes:
`research/investigator/README.md` and `docs/design/2026-11-16-ai-investigator-design.md`.

- The investigator (`research/investigator`) is never bundled with the extension. It has
  its own `npm test` and uses `node:sqlite`, so it needs Node 22.13 or newer.
- An AI verdict from the scored review needs a strong sign. `node src/cli.mjs set-verdict
  <key> <word> [note]` records an owner verdict that monthly rechecks skip. The review
  gets checked release facts from Deezer.
- The server keeps every audio-model run with its outcome (`export-training`), and
  `research/fakeprint/from_export.py` feeds `train.py`.
- `HM_ALLOWED_ORIGIN` must match the dev copy's extension ID, which comes from its load
  path (`CLAUDE.md`).
- Lists that sort real, named artists into AI and people stay local
  (`research/calibration/*.json` is gitignored).
