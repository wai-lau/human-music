---
paths:
  - "tests/**"
  - "e2e/**"
---

# Test rules

Loaded when a file under `tests/` or `e2e/` is read or edited.

- `npm test` is the same as `for f in tests/*.test.mjs; do node "$f" || exit 1; done`.
  Each file prints `N/N pass` and exits 1 on failure. `tests/dom.mjs` is a small DOM (no
  dependencies).
- `tests/contract-*.check.mjs` are the lead's contract checks, written from the plan apart
  from each module's own tests and run by `tests/contracts.test.mjs`. Qwen writes both
  code and tests, so a task's check must include a contract check written before the send
  (red on base).
- A contract that still fails is named `wip-contract-*.check.mjs`, which the suite does
  not run; it is renamed to `contract-*` once the fix lands.
- End to end (`npm run e2e`, `e2e/`): real Chromium, stand-in pages served by
  `context.route`, no network. Each test loads its own temporary copy of `extension/` with
  the gitignored `dev-copy` marker added; a test with `storeCopy` loads the copy without
  it, like a packed release (`e2e/store-copy.spec.mjs`). `HM_E2E_EXT=<dir>` runs another
  copy as it is.
- A change to a page selector updates the stand-in page in `e2e/pages/` too.
