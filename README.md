# Human Music: YTM and Spotify AI Music Blocker

<img src="extension/icons/icon128.png" alt="" width="64" align="right">

[![tests](https://github.com/wai-lau/human-music/actions/workflows/ci.yml/badge.svg)](https://github.com/wai-lau/human-music/actions/workflows/ci.yml)

A browser extension for [YouTube Music](https://music.youtube.com) and the
[Spotify web player](https://open.spotify.com) that keeps your listening to
music made by people. Get it on the
[Chrome Web Store](https://chromewebstore.google.com/detail/gfmfiblcoldnfgafoapjmelpedonegca)
or from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/human-music/).

![Searching YouTube Music for an AI-generated artist, without and with Human Music: with it, the artist's page, songs and albums are gone and uploads by other people stay.](docs/screenshot-youtube-music.png)

## Why

I listen to music to feel connected to other people, and a song without a
person behind it can't give me that. Human Music is for people who want
their listening to stay with music made by people.

## What it does

Songs by AI-generated artists are taken out of your queue before they play,
skipped if one starts anyway, and hidden from search and the home page. On
YouTube Music playlists they stay in place, greyed out.

It decides from lists you can switch on and off: Zoundhub's clearest AI
flags, Cevval's list, Soul Over AI, Spotify's own "AI Persona" label, your
own artists and keywords, and any list you add by web address. A slider sets
how strict it is. On the default setting and above it also uses verdicts from an
investigator I run on my own server, which checks new artists and publishes
a [public list](https://github.com/wai-lau/human-music-verdicts) once a day.
Each verdict is checked again every month.

A synthesized voice such as Hatsune Miku isn't a person; the producers who
write for it are. So a song credited to a producer and the voice plays, and a
song credited only to the voice is skipped.

On YouTube Music it can also listen for itself: it scores each song as it plays,
in your browser, and once two songs by the same artist sound clearly
AI-generated, that artist is treated like a listed one. Nothing it hears leaves
your computer, and a switch in the popup turns it off.

Skipping a real musician is the worst mistake it can make, so when it isn't
sure, the song plays. An artist on your Never skip list always plays.

There's no account, no tracking and no ads. The extension only downloads
the lists you use, and your settings stay on your computer.

## Something wrong?

If it skips someone it shouldn't, switch on "Always show" for that artist in
the popup's log and [open an issue](https://github.com/wai-lau/human-music/issues)
with the artist's name and a link.

## Development

Plain JavaScript, no build step. Load the `extension` folder unpacked from
`chrome://extensions`. Run `npm test` for unit tests (Node 18+), and after
`npm install`, `npm run lint` and `npm run e2e` (Node 20.19+). `npm run live-check`
runs a store-like copy on the real YouTube Music and Spotify pages (needs
network; add `-- --firefox` for Firefox too).

For Firefox (140 or later), `scripts/build-firefox.sh` writes a Firefox copy to
`dist/firefox`. `npm run firefox:lint` runs Mozilla's add-on checker on it, and
`npm run firefox:drive -- <url>` opens a page in a throwaway Firefox with it
installed (first download that Firefox once with
`npx @puppeteer/browsers install firefox@stable --path .firefox-test`). The investigator's code is in
[`research/investigator`](research/investigator), and the design documents are in
[`docs/design`](docs/design).

## Credits and license

Lists from [Zoundhub](https://zoundhub.com),
[Cevval](https://github.com/cevvalkoala/CevvalYoutubeAIBlocklist) and
[Soul Over AI](https://souloverai.com) (used under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
MIT, copyright wai-lau. See [LICENSE](LICENSE).
