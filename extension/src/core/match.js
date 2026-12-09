(function () {
  if (!Object.getOwnPropertyDescriptor(globalThis, 'HM')) globalThis.HM = {};
  const { normalize, credits, wholeWord, titleKey, allNames, leadCredit } = globalThis.HM.text;

  function result(listId, listName, rule, entry, mode, confidence) {
    const r = { listId, listName, rule, entry, mode };
    if (confidence !== undefined) r.confidence = confidence;
    return r;
  }

  // Names too common or too empty to stand for one artist on a shared list. Your own lists are
  // exempt; a list entry that has an ID can still match by it.
  const GENERIC = new Set(['the', 'a', 'an', 'va', 'various', 'various artists', 'unknown', 'unknown artist', 'artist', 'youtube music', 'spotify']);
  function genericKey(key) {
    return key.length < 2 || !/[\p{L}\p{N}]/u.test(key) || GENERIC.has(key);
  }

  function buildIndex({ filterLists, user, threshold, site }) {
    const actArtists = new Map();
    const actChannels = new Map();
    const watchArtists = new Map();
    const watchChannels = new Map();
    // Spotify-labelled verdicts (they carry titles): on YouTube Music a name matches only with a known
    // song of theirs. name key -> { entry, mode, titles: Set of title keys }.
    const labelArtists = new Map();
    // Every entry on every enabled list is "known", regardless of threshold:
    // list-only mode still sees them, and we can tell unknown artists from ones
    // that have a low-confidence verdict.
    const known = new Set();

    // A verdicts name that also belongs to a person (verdict human or unsure) is matched by ID only.
    const shared = new Set();
    for (const list of filterLists) {
      if (!list.enabled || list.id !== 'hm-verdicts' || !Array.isArray(list.artists)) continue;
      for (const a of list.artists) {
        if (a && typeof a.name === 'string' && a.verdict !== 'ai') shared.add(normalize(a.name));
      }
    }

    // Spotify's own AI Persona tag, as a rule list: no entries; the item says who is tagged.
    let aiLabel = null;
    // Synthesized voices, as a rule list (2026-12-08): they count for nothing in the credits.
    let voices = null;
    for (const list of filterLists) {
      if (!list.enabled) continue;
      if (list.id === 'spotify-ai-label') { aiLabel = { listId: list.id, listName: list.name }; continue; }
      if (list.id === 'synth-voices') {
        const L = globalThis.HM.lists || {};
        voices = {
          listId: list.id, listName: list.name,
          names: new Set((L.VOICE_NAMES || []).map(normalize).filter(Boolean)),
          ids: new Set(L.VOICE_IDS || []),
        };
        continue;
      }
      const artists = Array.isArray(list.artists) ? list.artists : [];
      for (const a of artists) {
        if (!a) continue;
        const name = typeof a.name === 'string' ? a.name : '';
        // An idOnly entry is matched by its IDs only: its name may belong to someone else too.
        const nameKey = name ? normalize(name) : null;
        if (nameKey && !a.idOnly) known.add(nameKey);
        const key = nameKey && !a.idOnly && !genericKey(nameKey) && !(list.id === 'hm-verdicts' && shared.has(nameKey)) ? nameKey : null;

        if (a.channelId) known.add(a.channelId);
        if (a.spotifyId) known.add(a.spotifyId);

        // The verdict list only blocks at the mode's confidence threshold.
        let confidence;
        if (list.id === 'hm-verdicts') {
          if (threshold === null || threshold === undefined) continue;
          if (a.verdict !== 'ai') continue;
          if (typeof a.confidence !== 'number' || a.confidence < threshold) continue;
          confidence = a.confidence;
        }

        const entry = { listId: list.id, listName: list.name, entry: name || a.channelId || a.spotifyId };
        if (confidence !== undefined) entry.confidence = confidence;
        if (a.channelId) entry.channelId = a.channelId;
        if (a.spotifyId) entry.spotifyId = a.spotifyId;
        const withTitles = list.id === 'hm-verdicts' && Array.isArray(a.titles) && site !== 'spotify';
        if (withTitles && key) {
          labelArtists.set(key, { entry, mode: list.mode === 'act' ? 'act' : 'watch', titles: new Set(a.titles.map(titleKey).filter(Boolean)) });
        }
        if (list.mode === 'act') {
          if (a.channelId) actChannels.set(a.channelId, entry);
          if (a.spotifyId) actChannels.set(a.spotifyId, entry);
          if (key && !withTitles) actArtists.set(key, entry);
        } else {
          if (a.channelId) watchChannels.set(a.channelId, entry);
          if (a.spotifyId) watchChannels.set(a.spotifyId, entry);
          if (key && !withTitles) watchArtists.set(key, entry);
        }
      }
    }

    const userArtists = (user.artists || []).map(a => ({ key: normalize(a), name: a }));
    userArtists.forEach(a => known.add(a.key));
    // A song whose title is empty after normalising would match every row whose title isn't
    // drawn yet (review 2026-11-17): dropped, like empty keywords.
    // An artist that is present but blank or not text drops the entry (it is not title-only).
    const userSongs = (user.songs || []).filter(s => s && (s.artist == null || (typeof s.artist === 'string' && normalize(s.artist))))
      .map(s => ({ title: normalize(s.title), artist: s.artist == null ? null : normalize(s.artist), original: s })).filter(s => s.title);
    // An empty keyword would match every song, so empties are dropped.
    const userKeywords = (user.keywords || []).filter(k => normalize(k)).map(k => ({ key: normalize(k), name: k, regex: wholeWord(k) }));
    const neverSkip = new Set((user.neverSkip || []).map(a => normalize(a)));
    neverSkip.forEach(a => known.add(a));

    return {
      actArtists, actChannels, watchArtists, watchChannels,
      userArtists, userSongs, userKeywords, neverSkip,
      aiLabel,
      voices,
      site,
      labelArtists,
      known,
    };
  }

  function isKnown(index, item) {
    const i = item || {};
    const creditsList = i.credits || [];
    const channelIds = i.channelIds || [];
    for (const credit of creditsList) {
      if (index.known.has(normalize(credit))) return true;
    }
    for (const id of channelIds) {
      if (index.known.has(id)) return true;
    }
    return false;
  }

  // The rules in order, after Never skip: your songs, your artists, your keywords, then act
  // lists (name, then channel ID), then watch lists. Each rule tests only its own field (2026-11-13):
  // keywords see the title and the credited artists, never the album or year.
  // On YouTube Music, name OR ID matches (this catches re-uploads; a namesake is fixed with
  // Never skip): a different channel ID never vetoes a name, since one artist often has several
  // YouTube channels (Breaking Rust is UCODbKiVoR8lWDPl39uf803Q on Soul Over AI and
  // UCTH2Iy0erLYQSPRILNaG2sg on YouTube Music), and the 2026-11-24 veto let it play.
  // Name OR ID (decision 2026-11-25), except on Spotify (decision 2026-12-08): there the page
  // shows each artist's Spotify ID, the same kind of ID the list stores, so an entry with a
  // Spotify ID matches only that artist and a same-named artist with another ID is a namesake.
  // No Spotify ID on the page, or none on the entry: the name decides, as before.
  const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
  function sameArtist(entry, channelIds, site) {
    if (site !== 'spotify' || !entry || !entry.spotifyId) return true;
    const ids = (channelIds || []).filter(id => SPOTIFY_ID.test(id));
    return !ids.length || ids.includes(entry.spotifyId);
  }

  // The credited artists Spotify tags "AI Persona" (item.aiTagged, names), when the label list
  // is on. Returns a map of normalized name to shown name, or null.
  function taggedSet(index, item) {
    if (!index.aiLabel || !item || !Array.isArray(item.aiTagged) || !item.aiTagged.length) return null;
    return new Map(item.aiTagged.filter(n => typeof n === 'string').map(n => [normalize(n), n]));
  }
  function labelResult(index, name) {
    return result(index.aiLabel.listId, index.aiLabel.listName, 'artist', name, 'act');
  }

  // songRow: the item is a song row (not an album or playlist card); a song with no artist
  // matches only those.
  function matchChain(index, title, normalizedCreditedArtists, channelIds, songRow = true, tagged = null, songTitles = null) {
    for (const songEntry of index.userSongs) {
      if (normalize(title) === songEntry.title) {
        if (songEntry.artist) {
          if (normalizedCreditedArtists.includes(songEntry.artist)) {
            return result('user:songs', 'Your songs', 'song', songEntry.original.title, 'act');
          }
        } else if (songRow) {
          return result('user:songs', 'Your songs', 'song', songEntry.original.title, 'act');
        }
      }
    }

    for (const artistEntry of index.userArtists) {
      if (normalizedCreditedArtists.includes(artistEntry.key)) {
        return result('user:artists', 'Your artists', 'artist', artistEntry.name, 'act');
      }
    }

    for (const kw of index.userKeywords) {
      if (kw.regex.test(normalize(title)) || normalizedCreditedArtists.some(c => kw.regex.test(c))) {
        return result('user:keywords', 'Your keywords', 'keyword', kw.name, 'act');
      }
    }

    for (const credit of normalizedCreditedArtists) {
      const act = index.actArtists.get(credit);
      if (act && sameArtist(act, channelIds, index.site)) {
        return result(act.listId, act.listName, 'artist', act.entry, 'act', act.confidence);
      }
    }
    // A Spotify-labelled name counts only with a known song: the row's own song, or one shown in a card.
    if (songTitles && songTitles.length && index.labelArtists.size) {
      const keys = songTitles.map(titleKey).filter(Boolean);
      for (const credit of normalizedCreditedArtists) {
        const lab = index.labelArtists.get(credit);
        if (lab && lab.mode === 'act' && keys.some(k => lab.titles.has(k))) {
          return result(lab.entry.listId, lab.entry.listName, 'artist', lab.entry.entry, 'act', lab.entry.confidence);
        }
      }
    }
    for (const ch of channelIds) {
      if (index.actChannels.has(ch)) {
        const act = index.actChannels.get(ch);
        return result(act.listId, act.listName, 'channel', act.entry, 'act', act.confidence);
      }
    }
    if (tagged) {
      const hit = normalizedCreditedArtists.find(c => tagged.has(c));
      if (hit !== undefined) return labelResult(index, tagged.get(hit));
    }
    for (const credit of normalizedCreditedArtists) {
      const watch = index.watchArtists.get(credit);
      if (watch && sameArtist(watch, channelIds, index.site)) {
        return result(watch.listId, watch.listName, 'artist', watch.entry, 'watch');
      }
    }
    for (const ch of channelIds) {
      if (index.watchChannels.has(ch)) {
        const watch = index.watchChannels.get(ch);
        return result(watch.listId, watch.listName, 'channel', watch.entry, 'watch');
      }
    }

    return null;
  }

  // Synthesized voices count for nothing: the credited names without them, and the IDs without
  // theirs. null when no voice is credited (or the rule list is off).
  function withoutVoices(index, names, channelIds) {
    const v = index.voices;
    if (!v) return null;
    const isVoice = n => v.names.has(normalize(n));
    if (!names.some(isVoice) && !channelIds.some(id => v.ids.has(id))) return null;
    return {
      names: names.filter(n => !isVoice(n)),
      ids: channelIds.filter(id => !v.ids.has(id)),
      voice: names.find(isVoice) || '',
    };
  }
  function voiceResult(index, name) {
    const v = index.voices;
    return result(v.listId, v.listName, 'artist', name || v.listName, 'act');
  }

  function matchSong(index, song) {
    const s = song || {};
    const title = s.title || '';
    const artistLine = s.artistLine || '';
    let channelIds = s.channelIds || [];
    const linked = Array.isArray(s.credits) && s.credits.length ? s.credits : null;
    let normalizedCreditedArtists = credits(artistLine, linked);

    for (const credit of normalizedCreditedArtists) {
      if (index.neverSkip.has(credit)) return null;
    }

    // A voice credited alone: skipped. With anyone else: dropped, and the rest decide (a listed
    // AI artist still skips; adding names never lets one through).
    const names = linked || allNames(leadCredit(artistLine));
    const v = withoutVoices(index, names, channelIds);
    if (v) {
      if (!v.names.length) return voiceResult(index, v.voice);
      normalizedCreditedArtists = credits(v.names.join(', '), linked ? v.names : null);
      channelIds = v.ids;
    }

    return matchChain(index, title, normalizedCreditedArtists, channelIds, true, taggedSet(index, s), [title]);
  }

  function matchItem(index, item) {
    const i = item || {};
    const title = i.title || '';
    let creditsList = i.credits || [];
    let channelIds = i.channelIds || [];
    const featured = i.featured;
    let normalizedCredits = creditsList.map(normalize);

    for (const credit of normalizedCredits) {
      if (index.neverSkip.has(credit)) return null;
    }
    // A mix lists every name in it (`names`); `credits` may also hold the whole line.
    let required = featured && Array.isArray(i.names) ? i.names.map(normalize) : normalizedCredits;
    if (featured) for (const name of required) if (index.neverSkip.has(name)) return null;

    // Synthesized voices count for nothing (as in matchSong): voices only, hidden; otherwise
    // the rest decide.
    const allCredited = featured && Array.isArray(i.names) ? i.names : creditsList;
    const v = withoutVoices(index, allCredited, channelIds);
    if (v) {
      if (!v.names.length) return voiceResult(index, v.voice);
      const keep = new Set(v.names.map(normalize));
      creditsList = creditsList.filter(n => keep.has(normalize(n)));
      normalizedCredits = creditsList.map(normalize);
      required = featured ? v.names.map(normalize) : normalizedCredits;
      channelIds = v.ids;
    }

    // Several artists. A collection (a playlist or mix card listing a sample of artists) is not
    // their work: it hides only when every name shown is listed. A song, album or video credited
    // to several artists follows the song rule (2026-12-08): one listed AI artist hides it, so
    // adding names never lets an AI artist through. Text credits are split only at safe points
    // (`credits`), so "Earth, Wind & Fire" is never hidden by "Fire". Voices were dropped above.
    if (featured) {
      if (required.length === 0) return null;
      // The whole line may itself be one listed act ("Earth, Wind & Fire").
      if (i.whole) {
        const whole = matchChain(index, '', [normalize(i.whole)], [], false);
        if (whole && whole.rule === 'artist') return whole;
      }
      const collection = i.collection === true;
      const names = collection ? required : normalizedCredits;
      const found = [];
      const tagged = taggedSet(index, i);
      for (const credit of names) {
        const mine = index.userArtists.find(a => a.key === credit);
        if (mine) found.push(result('user:artists', 'Your artists', 'artist', mine.name, 'act'));
        else if (index.actArtists.has(credit)
          && sameArtist(index.actArtists.get(credit), channelIds, index.site)) {
          const act = index.actArtists.get(credit);
          found.push(result(act.listId, act.listName, 'artist', act.entry, 'act', act.confidence));
        }
        else if (index.watchArtists.has(credit)
          && sameArtist(index.watchArtists.get(credit), channelIds, index.site)) {
          const watch = index.watchArtists.get(credit);
          found.push(result(watch.listId, watch.listName, 'artist', watch.entry, 'watch'));
        }
        else if (tagged && tagged.has(credit)) found.push(labelResult(index, tagged.get(credit)));
        else if (collection) return null;
      }
      if (!found.length) return null;
      if (collection) {
        const allAct = found.every(f => f.mode === 'act');
        const first = allAct ? found[0] : found.find(f => f.mode === 'watch');
        return result(first.listId, first.listName, 'artist', first.entry, first.mode);
      }
      const first = found.find(f => f.mode === 'act') || found[0];
      return result(first.listId, first.listName, 'artist', first.entry, first.mode);
    }

    // An item credited to several artists never reaches here (it is a mix); a card for an album or
    // playlist is not a song row.
    const rowTitles = [];
    if (typeof i.songTitle === 'string') rowTitles.push(i.songTitle);
    else if (i.kind === 'song') rowTitles.push(title);
    if (Array.isArray(i.innerTitles)) for (const x of i.innerTitles) if (typeof x === 'string') rowTitles.push(x);
    return matchChain(index, title, normalizedCredits, channelIds, i.kind === 'song', taggedSet(index, i), rowTitles);
  }

  // A match sure enough for an action saved to the person's account (a dislike): the person's own
  // lists, Spotify's own label, or a listed ID that is this song's channel or artist ID. A name
  // alone on a shared list can be a same-named person, so it is not sure.
  function isSure(index, match, song) {
    try {
      if (!index || !match || typeof match.listId !== 'string') return false;
      if (match.listId.startsWith('user:')) return true;
      if (index.aiLabel && match.listId === index.aiLabel.listId) return true;
      if (match.rule === 'channel') return true;
      const ids = song && Array.isArray(song.channelIds) ? song.channelIds : [];
      return ids.some(id => { const e = index.actChannels && index.actChannels.get(id); return !!e && e.listId === match.listId; });
    } catch (e) {
      return false;
    }
  }

  // The names on a playlist or mix card (`collection: true`) that are listed to act, for the
  // page to take out of its subtitle while the card stays (owner decision, 2026-12-08): their
  // songs are hidden and skipped anyway. Names come from the credits split at ", ", " & " and
  // " and ", the same points the page trims at. Never skip wins; watch lists trim nothing.
  function listedNames(index, item) {
    if (!index || !item || item.collection !== true || !Array.isArray(item.credits)) return [];
    const ids = item.channelIds || [];
    const tagged = taggedSet(index, item);
    const out = [];
    const names = item.credits.flatMap(c => String(c).split(/ & | and /));
    for (const raw of names) {
      const name = raw.trim();
      const key = normalize(name);
      if (!key || index.neverSkip.has(key) || out.includes(name)) continue;
      const act = index.actArtists.get(key);
      const listed = index.userArtists.some(a => a.key === key)
        || (act && sameArtist(act, ids, index.site))
        || (tagged && tagged.has(key));
      if (listed) out.push(name);
    }
    return out;
  }

  globalThis.HM.match = { buildIndex, matchSong, matchItem, listedNames, isKnown, isSure };
})();
