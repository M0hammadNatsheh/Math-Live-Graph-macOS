// Playback state and timed lyric cues for the macOS web view.
// The native host provides the playback clock, media events and LRCLIB transport.
(() => {
  'use strict';

  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  const clean = value => String(value ?? '').trim();
  const normalize = value => clean(value).normalize('NFKD').toLowerCase()
    .replace(/[\p{M}\u0640]/gu, '').replace(/[^\p{L}\p{N}]+/gu, '');
  const titleKey = title => normalize(clean(title).replace(/[\[(](?:feat\.?|ft\.?|featuring)\s+[^)\]]+[)\]]/ig, ''));
  const artistKey = artist => normalize(clean(artist).split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0]);

  // Some catalogs index the same artist in a different script. Only generate
  // a Russian alias when the metadata supplies a Cyrillic hint. Require the
  // spelling to round-trip before looking it up, keeping the full title intact.
  const latin = ['a','b','v','g','d','e','yo','zh','z','i','y','k','l','m','n','o',
    'p','r','s','t','u','f','kh','ts','ch','sh','shch','yu','ya'];
  const cyrillic = Array.from('абвгдеёжзийклмнопрстуфхцчшщюя');
  const toRussian = new Map(latin.map((key,i) => [key,cyrillic[i]]));
  const toLatin = new Map(cyrillic.map((key,i) => [key,latin[i]]));
  const syllables = new RegExp([...latin].sort((a,b) => b.length-a.length).join('|'), 'gi');
  function transliterate(text, pattern, table) {
    return text.replace(pattern, token => {
      const replacement = table.get(token.toLowerCase());
      if (!replacement) return token;
      return token[0] === token[0].toLowerCase() ? replacement :
        replacement[0].toUpperCase() + replacement.slice(1);
    });
  }
  function artistAlias({title, artist}) {
    const ru = /[а-яё]/i;
    const toRu = text => transliterate(text, syllables, toRussian);
    const toEn = text => transliterate(text, /[а-яё]/gi, toLatin);
    if (ru.test(artist) && !/[a-z]/i.test(artist)) {
      const alias = toEn(artist);
      if (!ru.test(alias) && artistKey(toRu(alias)) === artistKey(artist)) return alias;
    } else if (ru.test(title) && /^[a-z][a-z .'-]*$/i.test(artist)) {
      const alias = toRu(artist);
      if (!/[a-z]/i.test(alias) && artistKey(toEn(alias)) === artistKey(artist)) return alias;
    }
    return '';
  }

  function lastCue(cues, seconds) {
    let lo = 0, hi = cues.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (cues[mid].t <= seconds) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  // Enhanced LRC contains absolute word cues. Interpolate only when the record
  // supplies line times alone. A long instrumental gap should leave the screen clear.
  function timedWords(source, start, end, shift) {
    const pieces = source.split(/<(\d{1,3}:\d{2}(?:[.,]\d+)?)>/g);
    const words = [];
    let left = start;
    for (let i = 0; i < pieces.length; i += 2) {
      const mark = pieces[i + 1];
      const right = mark ? clamp(seconds(mark) + shift, left, end) : end;
      const tokens = pieces[i].match(/\S+/gu) || [];
      if (left < end && tokens.length) {
        const span = Math.min(right - left, Math.max(1.4, tokens.length * 0.64));
        const weights = tokens.map(token => Math.sqrt(Math.max(1, normalize(token).length)));
        const unit = span / weights.reduce((a, b) => a + b, 0);
        let at = left;
        tokens.forEach((text, j) => {
          words.push({t: at, text});
          at += weights[j] * unit;
        });
      }
      left = right;
    }
    return words;
  }

  function seconds(stamp) {
    const [minutes, rest] = stamp.split(':');
    return Number(minutes) * 60 + Number(rest.replace(',', '.'));
  }

  function parseTimedText(lrc, duration) {
    const offset = Number(lrc.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000;
    const rows = new Map();
    for (const raw of lrc.split(/\r\n?|\n/)) {
      const tags = [...raw.matchAll(/\[(\d{1,3}:[0-5]\d(?:[.,]\d+)?)\]/g)];
      if (!tags.length) continue;
      const last = tags[tags.length - 1];
      const source = raw.slice(last.index + last[0].length).trim();
      for (const tag of tags) {
        const t = Math.max(0, seconds(tag[1]) - offset);
        if (t >= duration || rows.get(t)?.source) continue;
        rows.set(t, {source, shift: t - seconds(tags[0][1])});
      }
    }
    const starts = [...rows.keys()].sort((a, b) => a - b);
    const lines = [];
    starts.forEach((t, i) => {
      const {source, shift} = rows.get(t);
      const limit = starts[i + 1] ?? duration;
      const words = timedWords(source, t, limit, shift);
      if (!words.length) return; // An empty cue ends the previous line.
      const end = Math.min(limit, Math.max(t + 3, words[words.length - 1].t + 2));
      lines.push({t, end, words, text: words.map(w => w.text).join(' ')});
    });
    return lines;
  }

  // Untimed Music text has no native word clock. Give each short phrase one
  // display cue, distributed over the track by its relative length. This is a
  // reading aid only. plainActive also suppresses karaoke highlighting.
  function approximatePhrases(text, duration) {
    const phrases = [];
    for (const raw of text.split(/\r\n?|\n/)) {
      const tokens = raw.replace(/\[[^\]]+\]|<\d+:\d+(?:[.,]\d+)?>/g, '').match(/\S+/gu);
      if (!tokens) continue;
      let part = '';
      for (const token of tokens) {
        if (part && part.length + token.length > 42) {
          phrases.push(part);
          part = '';
        }
        part += (part ? ' ' : '') + token;
      }
      if (part) phrases.push(part);
    }
    const weights = phrases.map(s => Math.sqrt(Math.max(5, s.length)));
    const sum = weights.reduce((total, w) => total + w, 0);
    let position = 0;
    return phrases.map((text, index) => {
      const t = position * duration / sum;
      position += weights[index];
      return {text, t, end: position * duration / sum, words: [{text, t}]};
    });
  }

  async function findLyrics(track, current) {
    const query = artist => 'track_name=' + encodeURIComponent(track.title) +
      '&artist_name=' + encodeURIComponent(artist);
    const original = query(track.artist);
    const requests = ['get?' + original + '&duration=' + Math.round(track.duration), 'search?' + original];
    const alias = artistAlias(track);
    if (alias) requests.push('search?' + query(alias));
    const artists = new Set([track.artist, alias].filter(Boolean).map(artistKey));
    for (const request of requests) {
      // Main.swift routes these two endpoints through its restricted URLSession bridge.
      const response = await window.fetch('https://lrclib.net/api/' + request);
      if (!current()) return [];
      if (response.status === 404) continue;
      if (!response.ok) throw new Error('Lyrics service unavailable');
      const data = await response.json();
      if (!current()) return [];
      const delta = row => Math.abs(Number(row.duration) - track.duration);
      const matches = (Array.isArray(data) ? data : [data]).filter(row =>
        typeof row?.syncedLyrics === 'string' && delta(row) <= 3 &&
        titleKey(row.trackName || row.name) === titleKey(track.title) &&
        artists.has(artistKey(row.artistName)));
      matches.sort((a, b) => delta(a) - delta(b));
      for (const row of matches) {
        const lines = parseTimedText(row.syncedLyrics, track.duration);
        if (lines.length) return lines;
      }
    }
    return [];
  }

  window.createGraphPlayer = function createGraphPlayer() {
    const media = {
      title: '', artist: '', thumbnail: '', state: 0, timeline: false, gotPlayback: false,
      pos: 0, posAt: 0, dur: 0, nativeClock: false, nativeSampleAt: 0, nativeKey: '', nativeState: 0
    };
    const LY = {
      key: '', status: 'Waiting for a track', lines: [], idx: -1, wIdx: -1,
      cur: null, words: [], pres: [], plainActive: false, source: '', nudge: 0
    };
    const TL = {n: 0, w: 0};
    const LSY = {off: 0, tgt: 0};
    let enabled = false, baseDelay = 0, revision = 0, requestedDuration = 0;
    let appleText = '', pendingApple = null, checking = false;

    function mediaPos() {
      const elapsed = media.state === 1 ? Math.max(0, performance.now() - media.posAt) / 1000 : 0;
      return clamp(media.pos + elapsed, 0, media.dur || Infinity);
    }

    function lyricPos() {
      return enabled && media.timeline ? mediaPos() - baseDelay - LY.nudge : null;
    }

    function resetCues(status) {
      revision++;
      checking = false;
      requestedDuration = 0;
      Object.assign(LY, {lines: [], idx: -1, wIdx: -1, cur: null, words: [], pres: [],
        source: '', plainActive: false, status});
    }

    function lyNudge(change) {
      if (!LY.key || (change !== null && !Number.isFinite(change))) return;
      LY.nudge = change === null ? 0 : clamp(Math.round(10 * (LY.nudge + change)) / 10, -30, 30);
      try {
        if (LY.nudge) localStorage.setItem('graph-delay:' + LY.key, String(LY.nudge));
        else localStorage.removeItem('graph-delay:' + LY.key);
      } catch { /* Session-only adjustments still work in a private web view. */ }
      update();
    }

    function setTrack(event) {
      const title = clean(event.title), artist = clean(event.artist);
      // An album or genre may arrive after the initial track announcement.
      media.sceneHints = Array.isArray(event.sceneHints) ? event.sceneHints.filter(s=>typeof s==='string') : [];
      if (title === media.title && artist === media.artist) return;
      media.songAt = performance.now();
      resetCues(enabled ? 'Waiting for playback' : 'Off');
      Object.assign(media, {title, artist, thumbnail: '', pos: 0, posAt: performance.now(), dur: 0,
        timeline: false, nativeClock: false, nativeKey: '', nativeSampleAt: 0});
      LY.key = title ? title + '|' + artist : '';
      appleText = pendingApple?.key === LY.key ? pendingApple.text : '';
      pendingApple = null;
      LY.nudge = 0;
      try {
        const stored = Number(localStorage.getItem('graph-delay:' + LY.key));
        if (Number.isFinite(stored)) LY.nudge = clamp(stored, -30, 30);
      } catch { /* No stored adjustment. */ }
    }

    function setState({state}) {
      if (![0, 1, 2].includes(state)) return;
      media.pos = mediaPos();
      media.posAt = performance.now();
      media.state = state;
      media.gotPlayback = true;
      if (!state) resetCues(enabled ? 'Stopped' : 'Off');
    }

    // The Swift clock normally writes these fields directly. This listener also
    // handles timeline events delivered before the graph has been attached.
    function setTimeline(event) {
      const duration = Number(event.duration), position = Number(event.position);
      const sampledAt = Number(event.sampledAt ?? Date.now());
      if (!(duration > 0) || ![duration, position, sampledAt].every(Number.isFinite)) return;
      if (event.key && event.key !== LY.key) return;
      if (sampledAt < media.nativeSampleAt || Date.now() - sampledAt > 3000) return;
      if (event.state !== undefined) setState(event);
      const age = media.state === 1 ? Math.max(0, Date.now() - sampledAt) / 1000 : 0;
      Object.assign(media, {
        pos: clamp(position + age, 0, duration), posAt: performance.now(), dur: duration,
        nativeSampleAt: sampledAt, nativeClock: true, nativeKey: LY.key,
        nativeState: media.state, timeline: true
      });
      TL.n++;
      update();
    }

    function useLocalTiming() {
      if (!appleText || !media.dur) return false;
      const lines = parseTimedText(appleText, media.dur);
      if (!lines.length) return false;
      revision++; // Any outstanding metadata lookup must no longer replace these cues.
      checking = false;
      requestedDuration = media.dur;
      Object.assign(LY, {source: 'apple', lines, plainActive: false,
        status: 'Apple Music · timestamped lyrics'});
      return true;
    }

    function fallback(reason) {
      const lines = approximatePhrases(appleText, media.dur);
      LY.lines = lines;
      LY.plainActive = lines.length > 0;
      LY.source = LY.plainActive ? 'apple' : '';
      LY.status = LY.plainActive ? 'Apple Music · plain text, approximate phrase timing' : reason;
    }

    // Swift can deliver the text just before the corresponding track metadata.
    // Keep only the current and incoming track in memory. Never upload Music text.
    window.__macAppleLyrics = event => {
      if (!enabled || !event?.key || typeof event.text !== 'string') return;
      const text = event.text.trim();
      if (LY.key !== event.key) {
        pendingApple = {key: event.key, text};
        return;
      }
      if (appleText === text) return;
      appleText = text;
      if (!media.timeline || !media.state) return;
      if (!useLocalTiming() && !checking && LY.source !== 'lrclib') {
        if (LY.source === 'apple' && !LY.plainActive) resetCues('Checking for synced lyrics');
        else if (requestedDuration) fallback('No matching synced lyrics');
      }
      update();
    };

    function requestLyrics() {
      if (useLocalTiming()) return;
      const ticket = ++revision;
      requestedDuration = media.dur;
      if (!media.artist) {
        fallback('Missing artist for lyric lookup');
        return;
      }
      const track = {title: media.title, artist: media.artist, duration: media.dur};
      const current = () => revision === ticket && enabled &&
        media.title === track.title && media.artist === track.artist && Math.abs(media.dur - track.duration) < 0.5;
      checking = true;
      LY.status = 'Looking for synced lyrics';
      findLyrics(track, current).then(lines => {
        if (!current()) return;
        checking = false;
        if (lines.length) {
          Object.assign(LY, {source: 'lrclib', lines, plainActive: false, status: 'LRCLIB · synced lyrics'});
        } else fallback('No matching synced lyrics');
        update();
      }).catch(() => {
        if (!current()) return;
        checking = false;
        fallback('Lyrics lookup failed');
        update();
      });
    }

    function update() {
      const t = lyricPos();
      if (t === null || !media.state) return;
      if (requestedDuration && Math.abs(media.dur - requestedDuration) >= 0.5) resetCues('Track version changed');
      if (!requestedDuration && media.state === 1 && media.title && media.dur > 0) requestLyrics();
      const i = lastCue(LY.lines, t);
      const line = LY.lines[i];
      LY.idx = line && t < line.end ? i : -1;
      if (LY.idx < 0) {
        LY.cur = null;
        LY.wIdx = -1;
      } else {
        if (LY.cur?.src !== line) LY.cur = {src: line, n: i};
        LY.wIdx = lastCue(line.words, t);
      }
    }

    function apply(settings) {
      const show = !!(settings.lyrics ?? enabled);
      baseDelay = clamp(Number(settings.lyricsoffset ?? 0) || 0, -30, 30) / 10;
      if (show !== enabled) {
        enabled = !!show;
        if (!enabled) { pendingApple = null; appleText = ''; }
        resetCues(enabled ? 'Waiting for playback' : 'Off');
      }
      update();
    }

    const handlers = {
      Properties: setTrack,
      Playback: setState,
      Timeline: setTimeline,
      Thumbnail: event => {
        if (typeof event.thumbnail === 'string' && (!event.key || event.key === LY.key)) {
          media.thumbnail = event.thumbnail;
        }
      },
      Status: event => {
        if (event.enabled === false) {
          pendingApple = null;
          appleText = '';
          setState({state: 0});
          setTrack({});
          LY.status = 'Track information disabled';
        }
      }
    };
    for (const [name, callback] of Object.entries(handlers)) {
      window['wallpaperRegisterMedia' + name + 'Listener']?.(callback);
    }
    return {media, mediaPos, lyricPos, LY, TL, LSY, update, apply, lyNudge};
  };
})();
