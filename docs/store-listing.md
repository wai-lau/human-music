# Store listings: Chrome Web Store and Firefox Add-ons

The extension is public in both stores. This is the text for each field of the Chrome developer
dashboard, ready to paste; Firefox has its own section at the end. Package:
the Chrome item takes verified uploads only, so a release uploads the signed
`dist/human-music-<version>.crx` that `npm run release` packs (see "Releasing
from the terminal" below); a plain zip of `extension/` is no longer accepted.
The store pack leaves out `extension/lists/my-lists.json` (personal lists) and the
`unlimitedStorage` permission (`scripts/store-manifest.mjs`); the audio code ships in every copy
since 0.1.12. `scripts/verify-pack.mjs` checks the pack before a release.

## Package tab

Upload the signed `.crx`. Name ("Human Music: YTM and Spotify AI Music Blocker"), version and
icon come from `manifest.json`.

## Store listing tab

**Summary** (from the manifest, 132 characters at most):

> Keeps your YouTube Music and Spotify listening to music made by people.

**Description** (the guide's shape: an overview paragraph, then a short list of main features;
developer.chrome.com/docs/webstore/best-listing, read 2026-11-18):

> Music is a way to connect with other people. Human Music blocks AI-generated
> artists on YouTube Music and Spotify, working from lists you choose, and when
> it isn't sure, the song plays.
>
> Main features:
> • Skips AI songs: takes songs by listed artists out of your queue before they
>   play, and skips one if it starts anyway
> • Hides or greys out AI artists, their albums and songs on the home page, in
>   search and on playlists, including Spotify's own This Is, Radio and Mix
>   playlists for them
> • Built-in lists: Zoundhub, Cevval's AI music list, Human Music's own
>   verdicts, Soul Over AI (CC BY 4.0) and, on Spotify, Spotify's own "AI
>   Persona" label, plus your own artists and any list you subscribe to
> • Listens for AI-generated songs on YouTube Music in your browser (nothing
>   is sent); an artist counts only once two songs sound clearly AI-generated
> • Turn any list off in one click, and one switch keeps a listed artist
>   playing
> • Human Music's verdicts cover new artists that no list has yet; you choose
>   how sure a verdict must be before a song is skipped
> • A log of every skip, grouped by artist, kept on your computer
> • No account, no tracking, no ads: it sends nothing, only downloads the lists
>   you use, and asks for access to YouTube Music and Spotify only
>
> Free and open source under the MIT license: github.com/wai-lau/human-music

**Website:** https://github.com/wai-lau/human-music
**Support:** https://github.com/wai-lau/human-music/issues
(The guide: a website and a support page "can help build trust with users".)

**Category:** Entertainment. **Language:** English.

**Screenshots** (1280x800, in this order; files in `~/store-shots/`; the guide prefers the
maximum of five):

1. `1-greyed-out.png`: songs by listed artists greyed out on a playlist.
   Captioned like the others by `scripts/frame-store-shot.py`; the framed copy is
   `docs/store/shots/1-greyed-out.png`.
2. `2-ytm-oldnew.png`: the same YouTube Music search for an AI-generated artist (Breaking Rust), without and with Human Music, side by side.
3. `3-spotify-oldnew.png`: the same search on Spotify, without and with Human Music.
4. `4-blocked.png`: the log's Blocked section.
5. `5-lists.png`: the Lists tab, largest list first.

The Old/New pairs (shots 2 and 3) were made 2026-11-25 from live searches with filtering off and on, cropped to the results so no personal playlists or account show. They replaced the Actions and Behaviour shots, kept in `~/store-shots/old/`. Shots 4 and 5 were retaken 2026-11-24 for 0.1.7.

**Small promo tile** (440x280, `docs/store/promo-tile-440x280.png`): optional, but items without
one are shown after items that have one. Per the guide it has no text: the icon on a white circle
with a drop shadow, over the photo `docs/store/promo-bg.png` (2026-12-10).

**Marquee tile** (1400x560, `docs/store/marquee-1400x560.png`): the same design, wider.

Both are built by `scripts/make-promo-tile.py <background> <out.png> [contain|cover] [WxH]`.

**Store icon:** The maintainer uploaded the store icon in the dashboard (2026-11-20): keep it, never replace it.
The package's icons (`extension/icons/`) are built by `docs/make-icons.sh` from the project icon,
`docs/icon-source.png` (a red "no" sign over a pixel invader, 2026-11-25). The 128 px one is 96 px
of artwork in 16 px of transparent padding. (With `PROMO_OUT` set, that script also writes the older
plain tile, which is no longer used.) Screenshots 4 and 5 were retaken 2026-11-25 to show the new
icon in the popup header.

## Privacy tab

**Single purpose:**

> Keeps YouTube Music and Spotify listening to music made by people, by
> skipping, removing from the queue, hiding and greying out songs by artists
> on lists the user chooses.

**Permission justifications** (the dashboard asks for one box per
permission, and one for all hosts):

| Box | Text |
|---|---|
| storage | Saves the user's lists, settings and log on their own computer. Nothing is sent anywhere. |
| scripting | When Human Music is installed or updated, YouTube Music and Spotify tabs that are already open don't have it yet. scripting adds it to those tabs, so music keeps being checked without the user reloading the page. It only ever adds Human Music's own packaged files, and only on those two sites. |
| Host permission | Human Music works only on music.youtube.com and open.spotify.com. On those pages it reads the playing song, the queue and the songs shown, compares them with the user's lists, and then presses Next, removes a listed song from the queue, or hides or greys out a listed item. It asks for no other site. |

The list downloads need no permission: GitHub allows any site to read its
raw files. The built-in lists all come from public GitHub repos on
raw.githubusercontent.com: Soul Over AI (xoundbyte/soul-over-ai), Cevval's AI
music list (cevvalkoala/CevvalYoutubeAIBlocklist), and Human Music's verdicts
and its daily copy of Zoundhub's clearest AI flags (both in
wai-lau/human-music-verdicts). A list the user adds downloads from its own
https address. These requests carry no user data, and no other copy of the
extension ever sends anything (only the owner's development copy talks to
the investigator, and store copies can't become one).

**Remote code:** No. The lists it downloads are data only (JSON, or a plain
text list of channel IDs) and are never run; all code is in the package.

**Data usage:** tick **Website content** only (decided 2026-11-25). Google's user-data FAQ: "Extensions are required to disclose how they handle user data, even when data is processed or stored locally on a user's device." Human Music reads song titles, artist names and IDs on the music pages and keeps a log on the computer; nothing leaves it. Not Web history (no record of pages visited), not User activity (no clicks, keystrokes, scrolling or network monitoring), none of the personal kinds. Certify all three statements (not sold to third parties, not used for unrelated purposes, not used for creditworthiness or lending).

**Privacy policy URL:** https://github.com/wai-lau/human-music/blob/main/PRIVACY.md
(Chrome's policy counts reading page content and keeping a log on the computer as handling user
data, even when nothing leaves it, so a policy is needed. `PRIVACY.md` also carries the Limited Use
statement.)

## Distribution tab

Visibility: Public, Unlisted (only people with the link) or Private
(chosen testers). Regions: all.

The item is Public (decided 2026-11-18).

**Changing the listing.** A review in progress can't be cancelled and blocks a new submission
(2026-11-20), so make every listing change before anything is submitted. A visibility change made
by hand needs one publish by hand before the API can publish again.

A public listing is reviewed more closely: the description, the screenshots in
`~/store-shots` and every permission's reason must match what the extension does.

## Releasing from the terminal

After the first upload in the dashboard, every release is one command:

    npm run release            (or: npm run release -- minor / major)

Only the maintainer releases (2026-11-17). The two keys it needs are locked behind a
passphrase in `~/.keys/human-music-release.tar.gpg` (`scripts/lock-release-keys.sh` made it, run
once by the maintainer). The release runs in two phases, and the keys exist only in the second.

Phase 1 holds no key. It refuses on uncommitted changes, off `main`, or when
HEAD is not exactly GitHub's `main`. Then it prints the commits since the last
`v*` tag and waits for you to type `yes` (anything else stops it). It runs the
unit tests, lint and the end-to-end tests on that commit.

Phase 2 is `node scripts/release.mjs sign`, which the release starts itself
under `scripts/with-release-keys.sh`. That script asks for the passphrase (not
cached), unlocks the keys into memory-backed temp space for that run only, and
shreds them when it ends, however it ends. Phase 2 stops with "main moved while
testing: run again" if HEAD changed meanwhile, and refuses while a version
still waits for review. Then it bumps the version above everything the store
holds and commits `release: <version>`. It packs the signed `.crx` and the
Firefox zip from that commit into a staging folder, before anything is tagged
or pushed. If a pack fails, it undoes the version commit and nothing is tagged
or pushed. When every pack has worked it tags `v<version>`, pushes the branch
and the tag in one atomic push, uploads the `.crx` and submits it for review.
It goes live with the item's current visibility once Google approves it, and
the packs are copied into `dist/`. Back up `~/.keys/human-music-release.tar.gpg`
off this PC.

To run `upload` or `publish` by hand, wrap it the same way:
`scripts/with-release-keys.sh node scripts/release.mjs upload`.

`node scripts/release.mjs status` shows the published and submitted
versions. If an upload fails after the push, `node scripts/release.mjs
publish` (or `upload`) uploads the version at HEAD without bumping again.
Both apply the release guards: clean tree, on `main`, HEAD equal to GitHub's
`main`, and HEAD tagged `v<manifest version>`; otherwise they refuse.

The Firefox build (`scripts/build-firefox.sh [ref]`, `scripts/pack-firefox.sh
[ref]`) is made from a commit with `git archive`, never the working tree.
`pack-firefox.sh` uses the tag `v<version>` of the version at HEAD when it
exists, so the AMO zip holds exactly the released code.

One-time setup (done 2026-11-15; here in case it has to be repeated):

1. Google Cloud console: create a project, search "Chrome Web Store API",
   enable it.
2. IAM, Service accounts (console.cloud.google.com/iam-admin/serviceaccounts):
   create one (no roles needed), then Keys, Add key, JSON. Save the file as
   `~/.keys/human-music-cws-sa.json` and `chmod 600` it.
3. Developer Dashboard, Account: add the service account's email (one per
   publisher). The publishing Google account needs 2-step verification.
4. Write `~/.keys/human-music-cws.json`:
   `{ "publisherId": "<Publisher, Settings>", "itemId": "<32 letters, Package tab>", "serviceAccountKey": "~/.keys/human-music-cws-sa.json" }`

Then run `scripts/lock-release-keys.sh`, which encrypts the service-account file together with the
signing key and shreds the plain copies. None of these files goes in the repo. If the visibility is
changed by hand in the dashboard, publish once by hand before the API can publish again.

## Firefox (addons.mozilla.org)

Upload `dist/human-music-firefox-<version>.zip`, made by
`scripts/pack-firefox.sh` (it runs `scripts/build-firefox.sh` first and zips
`dist/firefox/` with `manifest.json` at the root). The add-on is public at
https://addons.mozilla.org/firefox/addon/human-music/. Before an upload, check the build with
`npm run firefox:lint` and `npm run live-check -- --firefox`; `npm run firefox:drive -- <url>`
opens one page in a throwaway Firefox with it installed.

**Data collection:** the manifest declares
`browser_specific_settings.gecko.data_collection_permissions` as
`{ "required": ["none"] }`, which AMO requires of every new extension. In
the upload form, answer that the extension collects no data. The build needs
Firefox 140 or later (Android 142), the first to support the key.

**Listing text** (live since 2026-12-27): the name, summary, homepage and support links match the
Chrome listing. The description is a different, shorter text, kept as it is. The five screenshots
are the Chrome ones in the same order, with these captions:

1. On a YouTube Music playlist, songs by a listed AI-generated artist are greyed out and skipped.
2. Searching YouTube Music for an AI-generated artist, without and with Human Music.
3. The same search on Spotify, without and with Human Music.
4. The log shows what was blocked, grouped by artist.
5. Turn any filter list on or off, or add your own.

Categories (three at most): Photos, Music & Videos; Games & Entertainment; Search Tools. Tags, from
AMO's fixed list: content blocker, music, streaming, youtube. The listing's language is English
(Canadian). AMO shows the name and description to every visitor, but a caption only in the language
it was saved in, so the captions are saved in English (US) as well. Change both together.

**Source code:** the package is plain JavaScript with no build step or
minification, so AMO should not ask for source; if it does, upload a zip of
the repo.

**Each release** (the maintainer does this): upload the new zip on the add-on's page at
addons.mozilla.org/developers, fix anything the validator reports, and submit it. AMO rejects a
version it already has. `npm run release` does not upload to AMO: it only packs the zip.
