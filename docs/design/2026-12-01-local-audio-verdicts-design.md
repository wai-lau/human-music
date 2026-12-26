# Local audio verdicts, and training the audio model on outcomes

2026-12-01. Approved and built: part 1 ships in every copy since 0.1.12 (YouTube Music only), part 2
is live on the server. One difference from the plan: the popup shows the artists it heard as a count
with a "Forget what it heard" button under Behaviour, not as a list in the Lists tab.

## Why

Lists and the server's investigator only know artists someone has already looked at. The audio
model (docs/design/2026-11-22-fakeprint-design.md) can judge a song from its sound alone, and it
is small enough to run in the extension. Running it in the browser lets every copy catch
AI-generated artists no list has yet, with no audio or data leaving the browser.

On the server, every run of the audio model sits next to the verdict the other checks reach
(the AI lists, Spotify's label, SH Labs, Claude's review). Those outcomes are free training
labels; keeping them lets the model improve as the service runs.

## Evidence so far

The model was trained on 30-second Deezer previews. Scored on the 126 recordings the development
copy made from the player's own stream (2026-12-01):

| Player recordings | Count | Median score | 0.8 or more |
|---|---|---|---|
| Songs skipped as listed AI | 27 | 0.77 | 11 |
| Songs that played (not on any list) | 99 | 0.19 | 1 |

Joined with the server's verdicts (the artists the other checks judged), the same recordings give:

| Player recordings, by the artist's verdict | Songs | Scored 0.8 or more | Artists with two songs, both 0.8 or more |
|---|---|---|---|
| Made by people | 88 (61 artists) | 0 | 0 of 21 |
| AI | 27 (1 artist) | 11 | 1 of 1 |

No made-by-people recording reached 0.8; the AI side is still a single artist, so the catch rate on
the player's stream is not known yet. On previews, requiring two songs at 0.8 or more flagged 0 of
761 people.

## Part 1: the extension

```mermaid
%%{init: {"htmlLabels": false, "flowchart": {"htmlLabels": false},
  "themeCSS": ".edgeLabel rect {opacity: 1}"}}%%
flowchart TD
  P[A song plays 12 s or more] --> F[510-number fakeprint,<br/>in the browser]
  F --> S[Model score 0 to 1]
  S --> K[Kept per artist:<br/>best score per distinct song]
  K --> V{Two different songs scored?}
  V -- no --> W[Wait for another song]
  V -- yes --> C[Local verdict: AI,<br/>confidence = 100 x the<br/>lower of the two best scores]
  C --> M{Confidence at or above<br/>the filtering level?}
  M -- yes --> A[Acts like any verdict:<br/>skip, hide, remove from queue]
  M -- no --> L[Logged only]
```

- **Recording.** While a song plays, the extension records it (unmuted: the person hears it as
  usual) for 12 seconds and computes the fakeprint, the same code the development copy uses
  today. Nothing is recorded while filtering is off or the page is hidden. Songs already matched
  by a list are skipped as today and not recorded.
- **Scores.** Each artist keeps the best score of each distinct song (at most the last 10 songs
  per artist, stored locally), so one odd recording can't decide.
- **Verdict.** Only when two different songs each score 0.95 or more does the artist get a
  local AI verdict (confidence 100 x the lower of the two). It then acts in Optimal and
  Aggressive; List only never. A lower score never acts. Never skip always wins.
- **Where.** YouTube Music only for now: the Spotify content script has no recording yet.
- **Seen in the popup.** The log names it ("heard as AI, 2 songs, confidence 96"), and its
  "Always show" works as for any match. A list "Heard by this browser" in the Lists tab shows the
  artists and can be switched off or cleared.
- **Store copies.** The recording and fakeprint code ships in store copies too (it is stripped
  today). The model file (a few KB) ships with the extension and updates with releases. Nothing
  is sent anywhere; the privacy policy and listing gain one line about local audio analysis.

## Part 2: the server

- The audio layer keeps each preview's fakeprint (510 numbers) with the artist and the date (live since 2026-12-01).
- `export-training` writes one line per kept fakeprint with the artist's current verdict and the
  layer that made it, skipping verdicts the audio layer made itself (so the model never learns
  from its own calls). The development copy's player prints join the same export, labelled from
  the artist's verdict where one exists.
- `research/fakeprint/from_export.py` turns the export into the `.npz` that `train.py` reads (done); the retraining step: it reads the export, cross-validates by artist,
  and writes a candidate `model.json` with its catch rate and people-flagged rate. A candidate
  replaces the live model only when it flags no more people than the current one; the owner
  approves the numbers before a release or deploy carries it.

## Left out

- Judging songs in the queue ahead or in search results (the model needs the song's audio, which
  only exists while it plays).
- Sending local scores to the server from store copies.

## Decided

- On by default, with a switch to turn it off (2026-12-01).
- Acts only when very certain: two different songs at 0.95 or more (2026-12-01).
