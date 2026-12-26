# Human Music investigator

A small service that checks, one artist at a time, whether the music is made by people or is
AI-generated. Human Music asks it about artists it has not seen before. It stores a verdict for each
one and publishes the `ai` ones once a day to a separate public repo, `human-music-verdicts`, where
the extension reads them.

The service never makes a song skip by itself. A song is skipped only when the extension reads a stored, published `ai` verdict at a confidence the listener's mode accepts. If the service is down, nothing about playback changes.

## What it does

Each artist goes through layers, cheapest first. The first one with a clear answer settles it.

1. If a logged-in copy of the extension saw Spotify's own "AI Persona" tag on the artist, the
   verdict is `ai` at 100, even over an older verdict. These artists do not count against the day's
   cap.
2. An artist with a clear release before 2020 (MusicBrainz) is `human`.
3. An artist on Zoundhub, Soul Over AI or Cevval (by channel ID) is `ai` at 100. The lists are
   downloaded at most once a day; if a download fails, the last good copy is used.
4. Our own audio model scores two 30-second Deezer previews of the artist. Both at 0.8 or more is
   `ai` at 90; anything else goes on. The model was written from Afchar et al. (ISMIR 2025), and its
   results are in `research/calibration`.
5. SH Labs, an outside detector, scores the artist's top two Spotify tracks, one at a time. For a
   YouTube Music artist without a Spotify ID, the service finds the artist on Deezer (through
   MusicBrainz or by name) and sends two of their ISRCs instead.

   | SH Labs' AI score | Verdict |
   |---|---|
   | first song under 8% | `human` at 95, with no second request |
   | both 95% or more | `ai` at 95 |
   | both 85% or more | `ai` at 90 |
   | both under 50% | `human` at 95 |
   | anything else, or the day's request cap is used up | no answer: on to Claude |

6. The service runs `claude -p` with web search and page fetch only, and Claude fills in a checklist
   of signs. It gets checked release facts to work from (first year, any release before 2020, the
   busiest 12 months since 2024), which the code counts from Deezer's album list. An answer that
   does not fit the strict schema is dropped. If the playing song came with a cover, a separate call
   with no tools looks at it; the most that can add is one weak sign.

`src/score.mjs` turns Claude's checklist into a verdict. Each sign has a weight measured on 628
labelled artists (`research/calibration/weights-628.md`). `ai` needs 60 or more and at least one
strong sign: an AI label from Deezer or YouTube Music, the artist's own statement, a tracker
listing, or an audio detector. Without one, or with strong evidence of a person, it is never `ai`,
so the song plays. Going above 94 takes a strong sign and sources on two different sites.

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false},
  "themeCSS": ".edgeLabel rect {opacity: 1}"}}%%
flowchart TD
    A[POST /api/investigate] --> Q[(queue, daily cap)]
    Q --> S{Spotify's AI label?}
    S -- yes --> V[(verdicts)]
    S -- no --> D{released before 2020?}
    D -- yes --> V
    D -- no --> L{on an AI list?}
    L -- yes --> V
    L -- no --> M{audio model:<br/>both 0.8 or more?}
    M -- yes --> V
    M -- no --> H{SH Labs clear?}
    H -- yes --> V
    H -- no --> C[Claude's checklist,<br/>scored in code]
    C --> V
    V --> P[ai verdicts published<br/>once a day]
```

The extension's Optimal mode skips at 94 and up, Aggressive at 80 and up. So an audio detector alone
reaches Optimal only when SH Labs gives both songs 95% or more.

### Monthly rechecks

Every verdict comes due for another look after `HM_RECHECK_DAYS` (default 30), except one the owner
set. The old verdict stays, and stays published, until a recheck replaces it. Rechecks run only when
the queue is empty and the day's cap has room, at most 5 every 5 minutes. A clear result replaces
the verdict. An unsure result or a failed run keeps the old one and is tried again 7 days later (or
after `HM_RECHECK_DAYS`, if shorter). The server cannot see Spotify's label, so the other layers
recheck those artists.

### What is published

Once a day the service writes the `ai` verdicts to `verdicts.json` in the verdicts repo: name, IDs,
confidence and date. `human` and `unsure` verdicts stay on the server, so the list is no record of
who was looked up. The due time is stored, so a restart does not push it back, and a failed push is
retried every 10 minutes.

An artist with Spotify's label is published with `labelName` and up to 50 song `titles` in place of
`name`. On YouTube Music such an entry matches only when both the name and one of the songs match,
which protects people with the same name; on Spotify the ID matches.

Verdict words are `ai`, `human` and `unsure`. Confidence is an integer from 0 to 100. Reasons, sources and SH Labs scores stay on the server and never go into the published list.

## When something goes wrong

- Failures are judged only from Claude's own error text, never from page text it read, so a web page cannot pause the queue.
- A login problem, a usage limit, or a setup problem (for example `claude` missing from the service's PATH) pauses the queue and keeps the artist. A usage-limit pause lifts itself an hour after it began. The others wait for the owner to fix the cause and run `resume`.
- A timeout or crash sends the artist to the back of the queue to wait 15 minutes, at most twice. An answer that fails the schema check is dropped.
- IDs that Claude finds on the web are never stored. A record keeps only the IDs the extension sent from the page.
- Each publishing command stops after 2 minutes, the connection to GitHub after 20 seconds to connect or 30 seconds of silence, and SH Labs calls after 15 seconds. Publishing checks GitHub's published host keys, pinned in a `known_hosts` file the publisher writes, and refuses any other host.
- A verdict that did not meet the rule for `ai` stays under 95 after the confidence mapping.

## How the owner's keys stay out of Claude's reach

Strangers write page text and artist names, so a prompt injection can happen. The design assumes Claude might be talked into reading what the service holds, so the service holds nothing that opens a door.

- The service holds only `HM_KEY_HASH`, the SHA-256 of the access key. It holds neither the owner's admin key nor the derived key a client sends. `tools/make-key.mjs` runs once, by the owner, prints the derived key one time and writes only the hash.
- Requests are compared by hashing the presented key and using `crypto.timingSafeEqual`.
- Claude runs with web search and page fetch only. No shell, no file read or write, no git.
- Titles, names and page text reach Claude as fenced, untrusted data.
- The child process gets a minimal environment. All git work happens in the service's own code, with
  a deploy key that can write only to the verdicts repo.
- The systemd unit runs as its own user with a read-only file system apart from its data folder.
- The unit sets `IPAddressDeny=localhost link-local multicast 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 fc00::/7`. WebFetch runs on the machine itself and connected to `127.0.0.1` in a live check, so neither the service nor its Claude children may reach this machine or private networks. Public addresses stay open for web research, GitHub and SH Labs. Only `127.0.0.53`, Ubuntu's local DNS stub, is allowed back, so name lookups still work.

## Routes

The service listens on a unix socket, `/run/human-music/investigator.sock` by default (`HM_SOCKET`),
with no TCP port open. nginx proxies to that socket (the nginx user needs the `human-music` group to
reach it). The snippet exposes `/api/` and `/verdicts/` under `/human-music/`, at 30 requests a
minute per address.

| Route | Needs key | What it does |
|---|---|---|
| `POST /api/investigate` | yes | Takes a batch of up to 20 items. Answers 202 with `{ queued, known, again }`. |
| `POST /api/fingerprint` | yes | Stores the owner's copy's audio fingerprint for training, at most 500 a day. |
| `GET /api/status` | yes | Queue length, today's count, whether the queue is paused and why, the last error. |
| `POST /api/recheck` | yes | Body `{ key }`. Marks an artist for another look. Deletes nothing. |
| `GET /verdicts/<key>` | yes | Reasons, sources and SH Labs scores for one artist. |
| `OPTIONS` | no | CORS preflight, answered only for the allowed origin. |

A request without the right key gets 401 with one fixed body. A body over 64 KB gets 413. Each text
field is cut to 300 characters and `artUrl` must be `https://`. Each artist can be sent once a day.
One investigation runs at a time. The daily cap counts Claude runs, failed ones included.

## Environment variables

Set in `/etc/human-music/env`. `deploy/env.example` is the template with empty values.

| Variable | Meaning |
|---|---|
| `HM_KEY_HASH` | SHA-256 of the access key. Written by `tools/make-key.mjs`. The service will not start without it. |
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude login for the service, from `claude setup-token`. |
| `SHLABS_API_KEY` | Key for the SH Labs second opinion. |
| `HM_SHLABS_DAILY_CAP` | SH Labs requests per day (two-track check per artist). Default 190. |
| `HM_DAILY_CAP` | Claude investigations per day. Default 100. |
| `HM_RECHECK_DAYS` | Days before a verdict is checked again. Default 30. |
| `HM_ALLOWED_ORIGIN` | The one browser origin allowed to call the service. |
| `HM_DATA_DIR` | Folder for the database and reports. |
| `HM_PUBLISH_REMOTE` | Git remote of the verdicts repo. |
| `HM_PUBLISH_KEY_PATH` | Path to the deploy key used for publishing. |
| `HM_SOCKET` | Unix socket to listen on. Default `/run/human-music/investigator.sock`. |
| `HM_SCORING` | Empty (the default): Claude fills in the evidence checklist and `src/score.mjs` decides. `off` goes back to Claude's own number. |

## Tests

Node 22.13 or newer (for `node:sqlite`), no dependencies. From this folder:

```
npm test
```

Each file in `tests/` prints `N/N pass` and the run stops at the first failing file. `npm test`
leaves out the `*.check.mjs` files: each pins one feature and runs on its own with `node`. The tests
use stand-in collaborators, so they need no network, no Claude login and no keys.
`tests/deploy.test.mjs` also checks that the files in `deploy/` carry no home paths, user names or
key-like values.

## Owner commands

Run as the service's user with the same environment file loaded: `node src/cli.mjs <command>`.
`<key>` looks like `sp:<id>`, `yt:<id>` or `nm:<name>`.

| Command | What it does |
|---|---|
| `status` | Queue length, today's count, pause, last error, whether calibrated. |
| `resume` | Lifts a pause. |
| `recheck <key>` | Queues an artist for another look. The old verdict stays until then. |
| `recheck-status` | How many verdicts are due, tried without a clear answer, and renewed. |
| `set-verdict <key> <ai\|human\|unsure> [note]` | Sets the owner's own verdict. Rechecks leave it alone. |
| `require-strong-sign` | Applies the strong-sign rule to verdicts stored before it (2026-12-02). |
| `export-training` | Audio-model runs and player prints with their verdicts, one JSON line each, to retrain the model. |
| `export-prints` | The audio fingerprints from the owner's own copy, as they came in. |
| `checklist-run`, `checklist-report` | Runs the checklist on labelled artists (`--ai <path> --people <path>`) and reports the scores. |
| `shlabs-run`, `shlabs-report` | The same for SH Labs. |
| `calibrate-run`, `calibrate` | Measures and fits Claude's own confidence number, used only when `HM_SCORING=off`. |
| `accept-calibration` | Turns that fit on and marks the published list `calibrated: true`. |

`export-training` leaves out artists with no verdict or an unsure one, and verdicts the audio model
made itself.

## Install

Files for the install are in `deploy/`. Each step below changes the droplet and waits for the owner's explicit approval.

1. Create the system user `human-music` with no login, and the data folder `/var/lib/human-music`.
2. Install the service's own `claude` with `npm install -g --prefix /opt/claude @anthropic-ai/claude-code` (the unit's PATH uses only `/opt/claude/bin`, `/usr/bin` and `/bin`). Copy this folder to `/opt/human-music-investigator`, then run `npm test` there. Every file must pass. This also confirms `node:sqlite` works on that Node.
3. Create `/etc/human-music/env` from `deploy/env.example` (owner root, group `human-music`, mode 640).
4. The owner runs `tools/make-key.mjs /etc/human-music/env --force` (`--force` because env.example has an empty `HM_KEY_HASH=` line). It reads the admin key from standard input, prints the derived key once and writes only `HM_KEY_HASH`. The owner then runs `claude setup-token` and pastes the token into the env file.
5. Create a deploy key with write access on the verdicts repo only, and confirm with a test push
   that this repo refuses it.
6. Install `deploy/human-music-investigator.service`, start it, and check that the status and log show no key and that `/run/human-music/investigator.sock` exists (mode 0660, group `human-music`). Add the nginx user to the `human-music` group.
7. Add `deploy/nginx-human-music.conf` (the `limit_req_zone` line goes in the http block), run `nginx -t`, then reload. It proxies to the socket from step 6.
8. Smoke test: `/api/status` without a key is 401, with the key is 200, and one item queues.
9. Run the first calibration and the live check on two known AI-generated artists, then decide whether to accept the calibration.
