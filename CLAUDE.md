# Human Music

A Chrome extension for music.youtube.com and open.spotify.com (a Firefox build is made by
`scripts/build-firefox.sh`) that keeps your listening to music made by people. The repo is
public.

- Spec: `docs/design/2026-11-11-human-music-design.md`; later designs sit beside it.
- Decisions, newest first: `docs/archaeology.md`. Finished plans are archived in the
  gitignored `.archaeology/plans/`.
- Release steps and store text: `docs/store-listing.md`.

## Why

Music is a way to connect with other people; Human Music keeps a listener's music tied to
the people who made it. The project takes no position on AI-generated music in general
(owner rule, 2026-12-01), and nothing public argues one.

## Rules

- **Wording.** Every string a person reads uses neutral words: "made by people",
  "AI-generated". Never "slop", "fake", "garbage", "fight AI". `tests/wording.test.mjs`
  enforces it for `extension/`.
- **Worst mistake: skipping or removing a real person's music.** Unsure means play. Any
  error leaves the song playing.
- **Clean room.** This replaces an unlicensed extension (YTM AI Artist & Song Blocker).
  Never copy its code, icons or text, and don't open its source (deleted from `~/src`
  2026-11-25; archived in `~/.archaeology/`). The spec describes all the behavior needed.
  Background from before this repo: `docs/design/2026-11-11-ai-artist-checker-design.md`
  and the 2026-11-11 rows of `docs/archaeology.md` (the owner's fork of the old repo was
  deleted 2026-12-08).
- **No upstream contact.** Nothing goes to the old extension's repo.
- **Two parts.** `extension/` is the whole package, loaded unpacked as is. The
  investigator lives in `research/investigator` and is never bundled: Wai runs it on her
  own server, and it publishes its verdicts once a day to the public list
  wai-lau/human-music-verdicts that the extension subscribes to.
- **Name.** Display name "Human Music: YTM and Spotify AI Music Blocker" (owner rule, 2026-12-10;
  was "Human Music: AI Music Blocker" from 2026-11-17), short
  name "Human Music" (with a space) where room is tight, such as the popup header; repo
  `human-music`.
- **License.** MIT, copyright "wai-lau". Credit Soul Over AI (CC BY 4.0) in the popup and
  README.
- **Only Wai releases** (2026-11-17), with `npm run release` (two phases:
  checks and tests with no key unlocked, then `release.mjs sign` under
  `scripts/with-release-keys.sh`). The steps are in `docs/store-listing.md`.
- **The dev copy's load path sets its extension ID.** Load it unpacked from
  `\\wsl.localhost\Ubuntu\home\wai\src\human-music\extension`. The investigator's
  `HM_ALLOWED_ORIGIN` must match that ID; a new path means a new ID and empty settings.

## Where the other rules are

Rules for one part of the tree load when a matching file is read or edited
(`.claude/rules/`):

- `extension.md` (`extension/**`, the pack scripts): how extension files are written,
  matching and verdict behavior, page selectors.
- `tests.md` (`tests/**`, `e2e/**`): unit, contract and end-to-end test conventions.
- `investigator.md` (`research/**`): the investigator service and the research tools.

## Working here

- Plain JavaScript, Manifest V3, no build step, no dependencies. Dev tools only (ESLint
  10.15, Playwright 1.64) live in the root `package.json`; never add one to `extension/`.
- Node: the nvm default is v26 (use it:
  `export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH`) and `/usr/bin/node` is 18.
  Unit tests run on 18; lint and e2e need 20.19 or newer; the investigator needs 22.13 or
  newer.
- Tests: `npm test`. Lint: `npm run lint` (extension, tests, e2e, scripts and research).
  End to end: `npm run e2e`. Real sites: `npm run live-check` (`-- --firefox` too),
  `npm run firefox:lint`, `npm run firefox:drive -- <url>`.
- Hooks: `git config core.hooksPath scripts/git-hooks` once per clone. At commit,
  `line-length-check` keeps staged added lines within 100 characters (markdown table rows
  160); at push, `public-leak-check` blocks owner quotes, logins and named people. A test
  fixture that looks like an address gets a line in `.leak-allow`.
- Routing (mates): tasks with a test as their check go to Qwen, each with a contract
  check written before the send (`.claude/rules/tests.md`); live checks on YouTube Music
  and judgment work stay with Claude.
