# Human Music investigator

A small service that checks, one artist at a time, whether the music is made by people or is AI-generated. Human Music asks it about artists it has not seen before. It stores a verdict for each one and publishes the list of verdicts to a git branch, where the extension reads it.

The service never makes a song skip by itself. A song is skipped only when the extension reads a stored, published `ai` verdict at a confidence the listener's mode accepts. If the service is down, nothing about playback changes.

## What it does

Every verdict, whatever layer made it (Claude, SH Labs, our audio model, MusicBrainz, an AI list, Spotify's label), comes due for another look after a month (set by HM_RECHECK_DAYS, default 30). Nothing is dropped for its age: the old verdict stays, and stays on the published list, until a recheck finishes. On spare capacity (live queue empty, room left in the day's cap, at most 5 a tick, about half AI and half made-by-people, oldest first) the service reruns the layers. A clear result replaces the verdict: made by people takes the artist off the AI list, AI renews it. An unsure result, a failed run or a reached cap leaves the old verdict as it was and tries again 7 days later (or after HM_RECHECK_DAYS, if shorter). `node src/cli.mjs recheck-status` prints how many are due, how many were tried without a clear answer, and how many were renewed in the last cycle.

Each artist goes through a layered decision:

1. A cheap pass looks up the release history. An artist with clear releases before 2020 is marked `human` with no further work.
1a. If a logged-in copy of the extension saw Spotify's own "AI Persona" tag on the artist (it carries the Spotify artist ID), the service marks it `ai` at 100 first, ahead of every other layer and over an older verdict. These artists do not count against the day's cap. A recheck on the server cannot see the tag, so the other layers decide: a made-by-people result replaces it, an unsure one keeps it, and a fresh tag report from a logged-in copy saves it again.

It also stores up to 50 song titles for the artist (from the artist's public Spotify embed page, plus titles a logged-in copy saw) and publishes them as `titles`. A published entry has `labelName` instead of `name`, so a copy that does not know titles never matches it by name alone. On YouTube Music an entry matches only when the artist name and one of those songs match; on Spotify the ID still matches. A song whose title is not known yet plays.
2. If the artist is on a maintained AI-artist list (Zoundhub, Soul Over AI, or Cevval by channel ID), it is marked `ai` at 100 confidence. Lists are downloaded at most once a day; if a list fails to download the last good copy is used.
3. The service scores two 30-second Deezer previews of the artist with our own audio model (written from Afchar et al., ISMIR 2025; results in research/calibration). Both songs at 0.8 or more is `ai` at 90 (below Optimal); anything else goes on to the next layer. The model runs in the service; only Deezer is contacted, for the previews.
4. The service then asks SH Labs to score the artist's top two Spotify tracks, one at a time. A first song under 8% is `human` at 95 without a second request; otherwise both 95% or higher is `ai` at 95 (Optimal skips it), both 85% or higher is `ai` at 90 (below Optimal, so SH Labs alone never reaches it), and both under 50% is `human` at 95. For YouTube Music artists without a Spotify ID, the service links the artist to Deezer through MusicBrainz or by name, finds ISRCs, and scores those instead. Any other result or the day's request cap passes the artist on to Claude.
5. Only when the cheaper layers cannot answer does the service run `claude -p` with web search and page fetch only. Claude gets no shell, no file tools and no git. Before it does, the service works out release facts from the linked Deezer artist's album list (albums and EPs counted apart from singles, editions of one title counted once): first release year, any release before 2020, and the most of each kind in any 12 months since 2024. Claude gets them as checked numbers outside the data block, to use instead of estimating; they never settle a verdict on their own.
6. The service checks Claude's answer against a strict schema and drops anything else, without repairing it.
7. A decision rule in code sets the verdict. `ai` needs two different signals, or one strong one (an AI label from Deezer, the artist's own disclosure, a tracker listing). Anything weaker is stored as `unsure`.
8. The verdict goes into a SQLite file. A publisher writes the list to a git branch once a day. The due time is stored, so a restart does not push it back, and a failed push is retried every 10 minutes.

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false},
  "themeCSS": ".edgeLabel rect {opacity: 1}"}}%%
flowchart TD
    A[POST /api/investigate] --> B[check size and fields]
    B --> C[(queue, daily cap)]
    C --> D{released before 2020?}
    D -- yes --> G[(verdicts)]
    D -- no --> E{on an AI list?}
    E -- yes --> G
    E -- no --> F{SH Labs both above 85 or both under 50?}
    F -- yes --> G
    F -- no --> H[claude -p, search and fetch only]
    H --> I[strict answer check, decision rule]
    I --> G
    G --> J[publish to the verdicts branch]
```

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
- The child process gets a minimal environment. All git work happens in the service's own code, with a deploy key that can write to the verdicts branch and cannot update `main`.
- The systemd unit runs as its own user with a read-only file system apart from its data folder.
- The unit sets `IPAddressDeny=localhost link-local multicast 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 fc00::/7`. WebFetch runs on the machine itself and connected to `127.0.0.1` in a live check, so neither the service nor its Claude children may reach this machine or private networks. Public addresses stay open for web research, GitHub and SH Labs. Only `127.0.0.53`, Ubuntu's local DNS stub, is allowed back, so name lookups still work.

## Routes

The service listens on a unix socket, `/run/human-music/investigator.sock` by default (`HM_SOCKET`), with no TCP port open. nginx proxies to that socket (the nginx user needs the `human-music` group to reach it). The snippet exposes only the first four routes below, under `/human-music/`.

| Route | Needs key | What it does |
|---|---|---|
| `POST /api/investigate` | yes | Takes a batch of up to 20 items. Answers 202 with `{ queued, known, again }`. |
| `POST /api/fingerprint` | yes | Stores the owner's copy's audio fingerprint for training, at most 500 a day. |
| `GET /api/status` | yes | Queue length, today's count, whether the queue is paused and why, the last error. |
| `POST /api/recheck` | yes | Body `{ key }`. Marks an artist for another look. Deletes nothing. |
| `GET /verdicts/<key>` | yes | Reasons, sources and SH Labs scores for one artist. |
| `OPTIONS` | no | CORS preflight, answered only for the allowed origin. |

A request without the right key gets 401 with one fixed body. A body over 64 KB gets 413. Each text field is cut to 300 characters and `artUrl` must be `https://`. Each artist can be sent once a day. One investigation runs at a time, up to the daily cap.

## Environment variables

Set in `/etc/human-music/env`. `deploy/env.example` is the template with empty values.

| Variable | Meaning |
|---|---|
| `HM_KEY_HASH` | SHA-256 of the access key. Written by `tools/make-key.mjs`. The service will not start without it. |
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude login for the service, from `claude setup-token`. |
| `SHLABS_API_KEY` | Key for the SH Labs second opinion. |
| `HM_SHLABS_DAILY_CAP` | SH Labs requests per day (two-track check per artist). Default 190. |
| `HM_DAILY_CAP` | Deep investigations per day. Default 100. |
| `HM_ALLOWED_ORIGIN` | The one browser origin allowed to call the service. |
| `HM_DATA_DIR` | Folder for the database and reports. |
| `HM_PUBLISH_REMOTE` | Git remote that receives the published list. |
| `HM_PUBLISH_KEY_PATH` | Path to the deploy key used for publishing. |
| `HM_SOCKET` | Unix socket to listen on. Default `/run/human-music/investigator.sock`. |
| `HM_SCORING` | Empty (the default): Claude fills in the evidence checklist and `src/score.mjs` decides. `off` goes back to Claude's own number. |

## Tests

Node 22 or newer, no dependencies. From this folder:

```
npm test
```

Each file in `tests/` prints `N/N pass` and the run stops at the first failing file. The tests use stand-in collaborators, so they need no network, no Claude login and no keys. `tests/deploy.test.mjs` also checks that the files in `deploy/` carry no home paths, user names or key-like values.

## Owner commands

Run as the service's user with the same environment file loaded: `node src/cli.mjs status`, `resume`, `recheck <key>`, `calibrate-run`, `calibrate` and `accept-calibration`. `resume` lifts a pause. `calibrate-run` investigates the labelled calibration sample (`--model opus|sonnet`, `--seed N`). `calibrate` fits the confidence mapping from the stored samples and prints the report; it does not run Claude. `accept-calibration` is the only command that turns the mapping on and marks the published list `calibrated: true`. `export-training` prints, one JSON object per line, every kept audio-model run and every player print together with the artist's verdict, leaving out artists with no verdict, unsure ones and verdicts the audio model made itself; it is what the model is retrained on.

## Install

Files for the install are in `deploy/`. Each step below changes the droplet and waits for the owner's explicit approval.

1. Create the system user `human-music` with no login, and the data folder `/var/lib/human-music`.
2. Install the service's own `claude` with `npm install -g --prefix /opt/claude @anthropic-ai/claude-code` (the unit's PATH uses only `/opt/claude/bin`, `/usr/bin` and `/bin`). Copy this folder to `/opt/human-music-investigator`, then run `npm test` there. Every file must pass. This also confirms `node:sqlite` works on that Node.
3. Create `/etc/human-music/env` from `deploy/env.example` (owner root, group `human-music`, mode 640).
4. The owner runs `tools/make-key.mjs /etc/human-music/env --force` (`--force` because env.example has an empty `HM_KEY_HASH=` line). It reads the admin key from standard input, prints the derived key once and writes only `HM_KEY_HASH`. The owner then runs `claude setup-token` and pastes the token into the env file.
5. Set up the GitHub write key for the verdicts branch, and confirm with a test push that `main` is refused.
6. Install `deploy/human-music-investigator.service`, start it, and check that the status and log show no key and that `/run/human-music/investigator.sock` exists (mode 0660, group `human-music`). Add the nginx user to the `human-music` group.
7. Add `deploy/nginx-human-music.conf` (the `limit_req_zone` line goes in the http block), run `nginx -t`, then reload. It proxies to the socket from step 6.
8. Smoke test: `/api/status` without a key is 401, with the key is 200, and one item queues.
9. Run the first calibration and the live check on two known AI-generated artists, then decide whether to accept the calibration.
