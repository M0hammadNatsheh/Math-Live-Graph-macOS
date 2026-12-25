// The native host supplies 64 frequency bands per channel. Smooth them in time,
// align the time-domain trace, then splice lyric geometry into the sampled path.
(() => {
  'use strict';

  const {min, max, abs, sin, cos, exp, PI} = Math;
  const tau = 2 * PI;
  const clamp = (n, lo = 0, hi = 1) => max(lo, min(n, hi));
  const interpolate = (a, b, f) => a + (b - a) * f;
  const follow = (a, b, speed, dt) => interpolate(a, b, 1 - exp(-speed * dt));
  const element = id => document.getElementById(id);
  const canvas = element('wave');
  const ctx = canvas.getContext('2d', {alpha: false});
  const player = window.createGraphPlayer();
  const {media, LY} = player;
  const S = {
    bg: '#080809', curve: '#aecfee', lyrics: true, layers: true, safe: false,
    macMode: 'cinematic', macReact: 1, macPalette: true, macAmbient: true, macParticles: 0
  };
  const A = {beats: [], mids: [], lastBeat: -Infinity, drive: 0, energy: 0, bass: 0, mid: 0, high: 0, t: 0, beat: 0};
  const F = {bpm: 0, e: 0, b: 0, label: 'quiet'};
  const SE = {state: 'quiet'};
  const PS = {lvl: 0};
  const profiles = {calm: 0.58, normal: 1, wild: 1.37, hardcore: 1.7, custom: 1};
  let style = 1;
  function setPreset(name) {
    style = profiles[name] || 1;
    S.hardcore = name === 'hardcore';
  }

  // Attach before the scene modules run. Main.swift updates the player clock
  // directly on this object between frames.
  const g = window.LG = {
    ...player, S, A, SE, F, PS, SCENES: {}, META: {}, GN: {}, GL3: {}, setPreset,
    EQ: window.GraphWave.eq, EP: {}, BGL: {}, G: {}, drawOneBg: paintWeather,
    stageBusy(ignoreReservation=false) {
      return !!(motif || g.BGL.k || (!ignoreReservation && window.LyricStage?.reserved));
    }
  };

  const settings = {
    preset: 'auto', macmode: 'cinematic', showclock: true, showdate: true, showseconds: true,
    clock24: true, clockstyle: 'auto', showmedia: true, macmouse: true, maclyricfx: true,
    lyrics: true, lyricsmotion: true, lyricslayout: 'words', lyricsopacity: 50,
    wordscenes: true, wordduration: 2.8, wordsize: 100, wordamount: 'often',
    intensity: 100, amplitude: 100, linewidth: 1.6, photosensitivity: 'high', floatingequations: true,
    beatflashes: false
  };
  let fps = 30, budget = Infinity, width, height, pixelRatio, samples, xs, ys, count, clockDirty = true;
  const SP = {on:false, str:false, segs:[]};
  function apply(values) {
    Object.assign(settings, values);
    S.lyrics = !!settings.lyrics;
    S.wordScenes = !!settings.wordscenes;
    S.wordChance = 1;
    S.wordRepeat = 'hits';
    S.wordOpacity = .85;
    S.wordDur = settings.wordduration;
    S.wordAmount = settings.wordamount;
    S.wordKinds = 'both';
    S.macMode = settings.macmode;
    PS.lvl = max(settings.reduceflashing ? 2 : 0,
      ['low', 'medium', 'high', 'max'].indexOf(settings.photosensitivity));
    S.safe = PS.lvl >= 2;
    if (settings.preset !== 'auto') setPreset(settings.preset);
    player.apply(settings);
    clockDirty = true;
  }
  window.wallpaperPropertyListener = {
    applyUserProperties(properties) {
      const flat = {};
      for (const [key, entry] of Object.entries(properties)) flat[key] = entry?.value ?? entry;
      apply(flat);
    },
    applyGeneralProperties(values) {
      fps = clamp(Number(values.fps) || 30, 8, 60);
      const next = values.macPixelBudget || Infinity;
      if (budget !== next) { budget = next; resize(); }
    }
  };

  function resize() {
    width = max(1, innerWidth);
    height = max(1, innerHeight);
    pixelRatio = min(clamp(devicePixelRatio || 1, 1, 2), Math.sqrt(budget/(width*height)));
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    count = Math.round(clamp(width * .85, 720, 2432));
    samples = new Float32Array(count);
    xs = new Float32Array(count);
    ys = new Float32Array(count);
    Object.assign(SP,{px:xs,py:ys,sx:new Float32Array(count),sy:new Float32Array(count)});
    clockDirty = true;
  }
  addEventListener('resize', resize);
  resize();

  const input = new Float32Array(64);
  A.spectrum = g.EQ.bins;
  let audioTime = -Infinity, lastHit = -Infinity, floor = 0, accentEnd = 0;
  let lastFlash = -Infinity, flashLevel = 0;
  const intervals = [];
  window.wallpaperRegisterAudioListener?.(values => {
    for (let i = 0; i < input.length; i++) {
      input[i] = clamp((Number(values[i]) + Number(values[i + 64] ?? values[i])) * .5 || 0);
    }
    audioTime = performance.now();
  });
  function sound(now, dt) {
    S.reduced = S.safe || !!reducedMotion?.matches;
    const canFlash = settings.beatflashes === true && settings.photosensitivity === 'low'
      && PS.lvl === 0 && !S.reduced;
    if (!canFlash) flashLevel = 0;
    window.GraphWave.analyze(input,dt,now-audioTime<360,1);
    A.bass = g.EQ.low;
    A.mid = g.EQ.mid;
    A.high = g.EQ.high;
    A.energy = Math.sqrt((22*A.bass**2+28*A.mid**2+14*A.high**2)/64);
    A.drive = follow(A.drive,clamp(A.energy*2.3),4,dt);
    A.beat *= exp(-6 * dt);
    const drive = .8 * A.bass + .2 * A.mid;
    floor = follow(floor, drive, 3.6, dt);
    F.e = follow(F.e, A.energy, .75, dt);
    F.b = follow(F.b, A.bass, .75, dt);
    if (now - lastHit > 260 && drive > floor * 1.25 + .023) {
      const gap = now - lastHit;
      if (gap < 1150) {
        intervals.push(gap);
        if (intervals.length > 12) intervals.shift();
        const sorted = [...intervals].sort((a,b) => a - b);
        if (sorted.length >= 4) F.bpm = Math.round(60000 / sorted[Math.floor(sorted.length / 2)]);
      } else intervals.length = 0;
      A.lastBeat = lastHit = now;
      A.beats.push(now);
      if(A.beats.length>20)A.beats.shift();
      A.beat = clamp((drive - floor) * 5 + .36);
      // Keep the cooldown across tracks, mode changes and preference updates.
      if (canFlash && A.beat > .55 && now - lastFlash >= 400) {
        lastFlash = now;
        flashLevel = .09 * A.beat;
      }
      if (A.energy > max(.12, F.e * 1.32)) accentEnd = now + 1800;
    }
    if (now - lastHit > 4200) F.bpm = 0;
    F.label = F.e < .03 ? 'quiet' : F.e > .4 ? 'intense' : F.b > .28 ? 'punchy' : 'steady';
    SE.state = now < accentEnd ? 'drop' : F.e < .01 ? 'quiet' : 'verse';
    A.hitAge = (now - lastHit) / 1000;
    A.rush = S.hardcore && !S.reduced && S.macMode !== 'ambient'
      ? clamp(S.macReact * settings.intensity / 100 * (A.energy * 1.3 + A.beat * .85)) : 0;
    A.t += dt * (.56 + style * (.4 + A.energy * 2.4) + A.rush * 6) * (S.reduced ? .72 : 1);
  }

  function beatLight(now) {
    const age = (now - lastFlash) / 165;
    if (!flashLevel || age >= 1) return;
    // A single decaying highlight across the wave, below the lyrics and clock.
    ctx.save();
    ctx.globalAlpha = flashLevel * (1 - age) ** 2;
    const light = ctx.createLinearGradient(0, height * .28, 0, height * .72);
    light.addColorStop(0, 'rgba(238,248,255,0)');
    light.addColorStop(.5, '#eef8ff');
    light.addColorStop(1, 'rgba(238,248,255,0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, height * .28, width, height * .44);
    ctx.restore();
  }

  const pointer = {x: .5, y: .5, at: -Infinity, weight: 0};
  addEventListener('mousemove', e => {
    pointer.x = clamp(e.clientX / width);
    pointer.y = clamp(e.clientY / height);
    pointer.at = performance.now();
  });

  let motif = null, lastMotif = -Infinity, lastCue = '', lastTrack = '', lastPosition = -1;
  function cue(now) {
    const pos = player.mediaPos();
    if (lastTrack !== LY.key || abs(lastPosition - pos) > .8 || media.state !== 1 || !S.lyrics) {
      if (lastTrack !== LY.key) {
        A.beats.length=0;
        A.lastBeat=lastHit=-Infinity;
        accentEnd=0;
        intervals.length = 0;
        F.bpm = 0;
      }
      motif = null;
      lastMotif = -Infinity;
      lastTrack = LY.key;
      lastCue = '';
    }
    lastPosition = pos;
    const line = LY.lines[LY.idx];
    const word = line?.words[LY.wIdx];
    if (!word || media.state !== 1 || !S.lyrics) return;
    const id = LY.idx + '/' + LY.wIdx;
    if (id === lastCue) return;
    lastCue = id;
    if (player.lyricPos() - word.t > .45) return; // Never replay old cues after a seek.
    if (!settings.wordscenes || !settings.maclyricfx || PS.lvl >= 3) return;
    const hit = window.LyricStage.tokens(line)[LY.wIdx];
    if(hit?.feature || hit?.accent)return;
    window.Cinema.trigger(word.text);
    if (motif || g.BGL.k || window.LyricStage.near || !window.Cinema.motifAllowed) return;
    const key = window.MacVisuals?.lyricFX(word.text);
    const scene = g.SCENES[key];
    if (!scene?.wave) return;
    const interval = {rare: 20, normal: 9, often: 4.5, max: 1.5, always: 0}[settings.wordamount] ?? 4.5;
    if (now - lastMotif < 1000 * interval) return;
    motif = {sc:scene, at: now};
    lastMotif = now;
    window.MacVisuals.markLyricFX(key);
  }

  // Morph each point between its current wave position and the corresponding
  // point along the shape. The endpoints match exactly throughout the transition.
  function bend(now, center, step, dt) {
    if (!motif) return null;
    const age = (now - motif.at) / 1000;
    const duration = clamp(settings.wordduration, 1, 8);
    if (age >= duration || !settings.maclyricfx || !settings.wordscenes || !S.lyrics ||
        window.Cinema.active || PS.lvl>=3) { motif = null; return null; }
    const v = clamp(min(age, duration - age) / min(.55, duration * .38));
    const radius = min(width * .158, height * .14 * settings.wordsize / 100, height * .16);
    const mid = Math.floor(count / 2);
    const half = Math.round(radius * 1.58 / step);
    if(half<6){motif=null;return null;}
    return window.WaveLines.splice(motif,SP,i=>ys[i],0,step,center,dt,
      mid-half,mid+half,width/2,radius,v*v*(3-2*v));
  }

  // A field of typeset fragments recedes behind the sampled curve. Each
  // fragment moves along a fixed ray with perspective scale proportional to 1/z.
  const equations = [
    'ω = 2πf', '∫ x² dx', 'x² + y² = r²', 'sin² θ + cos² θ = 1',
    'φ(t)', 'y = A sin(ωt + φ)', 'Δt → 0', 'aₙ cos(nθ)', 'π / 2',
    'eⁱˣ = cos x + i sin x', '∂u / ∂t', 'r = aθ', '√(a² + b²)',
    'λ = v / f', 'x(t + τ)', 'f′(x)', '∫ sin x dx', 'cos(2πft)',
    'Σ aₙ sin(nθ)', 'T = 1 / f', 'θ ∈ [0, 2π]', 'aₙ + ibₙ', 'Δφ'
  ];
  const rays = Array.from({length: 30}, (_, i) => {
    const angle = (i + .35) * PI * (3 - Math.sqrt(5));
    const radius = .52 / max(abs(cos(angle)), abs(sin(angle)));
    return {x: radius * cos(angle), y: radius * sin(angle), start: (i * .431) % 1};
  });
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let flight = 0, presence = 0, velocity = 0;
  function paintEquations(dt, palette) {
    if (!settings.floatingequations) { presence = 0; return; }
    const playing = media.state === 1 || A.energy > .008;
    const visible = playing && !window.Cinema?.active && !window.LyricStage?.active;
    presence = follow(presence, visible ? 1 : 0, visible ? 2.6 : 8, dt);
    if (presence < .01) return;
    const calm = S.safe || reducedMotion?.matches;
    const drive = clamp((A.energy * 1.7 + A.beat * .45) * S.macReact);
    velocity = follow(velocity, calm ? .023 : .048 + drive * .086, 3, dt);
    if (PS.lvl < 3 && !reducedMotion?.matches) flight += dt * velocity;
    const lyrics = S.lyrics && media.state === 1 && LY.idx >= 0;
    const system = S.macMode === 'system';
    const field = min(height, width * .72);
    const density = clamp(Math.floor(field / 35), 12, rays.length);
    const opacity = presence * (S.macMode === 'ambient' ? .72 : 1);
    const boxes = [];
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'ltr';
    for (let i = 0; i < density; i++) {
      const ray = rays[i];
      const progress = flight + ray.start;
      const age = progress % 1;
      const depth = 1 / (3.8 - 2.85 * age);
      const u = .5 + ray.x * depth, v = .5 + ray.y * depth;
      const alpha = clamp(age * 5) * clamp((1 - age) * 6);
      if (alpha < .04 || v < .035 || v > .955) continue;
      // Highlight one term of the underlying harmonic curve.
      const turn = Math.floor(progress);
      const active = !calm && i % 7 === 1 && age > .01;
      const text = active ? (turn % 2 ? '0.36 sin(2.3θ − 0.91t)' : '0.22 cos(1.4θ + 0.64t)')
        : equations[(i + turn * 7) % equations.length];
      const size = Math.round(clamp(field * (.012 + depth * .02) * (active ? 1.12 : 1), 11, 36));
      ctx.font = 'italic ' + size + 'px "STIX Two Math", "Times New Roman", serif';
      const half = ctx.measureText(text).width / (2 * width), margin = size / height;
      const left = u - half, right = u + half;
      if (left < .015 || right > .985) continue;
      if (v < .236 && left < .71 && right > .29) continue;
      if (settings.macstats && v < .145 && right > .64) continue;
      if (system && v < .29 + 140 / height && (left < .364 || right > .636)) continue;
      if (lyrics && left < .94 && right > .06) {
        if (abs(v - .293) < .055 + margin || abs(v - (system ? .784 : .711)) < .055 + margin) continue;
        if (v > .78 && (S.macMode === 'karaoke' || S.macMode === 'cinematic')) continue;
      }
      if (boxes.some(b => abs(v - b.v) < margin + b.margin &&
          left < b.right + .014 && right > b.left - .014)) continue;
      boxes.push({v, left, right, margin});
      ctx.globalAlpha = opacity * alpha * (active ? .39 : .12 + depth * .15);
      ctx.fillStyle = palette ? palette.word(u, depth, i) : S.curve;
      ctx.fillText(text, u * width, v * height);
    }
    ctx.restore();
  }

  function wave(now, dt, palette) {
    const mode = S.macMode;
    const center = height * (mode === 'system' ? .57 : .502);
    const step = width / (count - 1);
    const unit = height * .077 * clamp(settings.amplitude / 100, .2, 3);
    const time = A.t;
    const response = S.macReact * (.65+.35*style) * settings.intensity / 100;
    const reach = settings.macmouse && now - pointer.at < 1250 ? 1 : 0;
    pointer.weight = follow(pointer.weight, reach, 4, dt);
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1), phase = tau * u;
      const drift = sin(phase * 2.3 - time * .91) * .36 + cos(phase * 1.4 + time * .64) * .22;
      const pull = pointer.weight * (pointer.y - .5) * exp(-130 * (u - pointer.x) ** 2);
      samples[i] = drift - 2.4*pull;
    }
    const lines = window.WaveLines;
    window.GraphWave.compose(samples,count,0,step,width,g.EQ,response,S.reduced);
    if (mode === 'ambient' || S.macAmbient) lines.ambient(samples, count, A, dt, S);
    lines.fitSignal(samples, count, unit, height, mode);
    lines.settle(samples,count,dt,mode,width,height,A.beat);
    window.GraphDiscord.wave(samples,count,dt,height,unit);
    for (let i = 0; i < count; i++) {
      xs[i] = i * step;
      ys[i] = center - unit * samples[i];
    }
    const segment = bend(now, center, step, dt);
    SP.segs.length=0;SP.on=SP.str=!!segment;
    if(segment)SP.segs.push(segment);
    const lw = clamp(settings.linewidth, .5, 5) * (1 + .13 * A.beat);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = palette ? palette.wave(ctx, 0, width, time, false, S.reduced) : S.curve;
    ctx.lineWidth = lw;
    const curveA = 1 - (g.BGL.a||0)*.44;
    window.GraphWave.ribbons(ctx, {ys: samples,n:count,x0p:0,step,cy:center,uy:unit,lw,SP,curveA,S,
      W:width,H:height,eq:g.EQ,drop:A.beat});
    ctx.globalAlpha=curveA;
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < count; i++) ctx.lineTo(xs[i], ys[i]);
    ctx.stroke();
    if (segment?.branch) {
      const [lo,hi]=segment.branch;
      ctx.beginPath();ctx.moveTo(SP.sx[lo],SP.sy[lo]);
      for(let i=lo+1;i<=hi;i++)ctx.lineTo(SP.sx[i],SP.sy[i]);
      ctx.stroke();
    }
    if (S.macParticles && !S.safe && mode !== 'ambient') {
      ctx.fillStyle = S.curve;
      const total = Math.ceil(70 * S.macParticles);
      for (let j = 0; j < total; j++) {
        const age = (j * .618 + time * .32) % 1;
        const point = Math.floor((j * .347 + time * .022) % 1 * (count - 1));
        ctx.globalAlpha = sin(age * PI) * (.26 + .37 * A.beat);
        ctx.beginPath();
        ctx.arc(xs[point], ys[point] + age * height * (j % 2 ? .09 : -.09), 1.25, 0, tau);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Draw small groups of words rather than squeezing an entire verse into
  // the gap between clock and wave. Canvas shapes the complete Arabic word.
  const rtlText = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
  function paintLyrics(palette) {
    const line = LY.lines[LY.idx];
    if (!S.lyrics || media.state !== 1 || !line || LY.wIdx < 0) return;
    const p = player.lyricPos();
    const rtl = rtlText.test(line.text);
    const family = rtl ? window.MacVisuals?.arabicFont() || 'sans-serif' : 'system-ui, sans-serif';
    const fullLine = settings.lyricslayout === 'line';
    const limit = fullLine ? line.words.length : 4;
    const first = Math.floor(LY.wIdx / limit) * limit;
    const group = line.words.slice(first, first + limit);
    const x = width * (window.LyricStage.moonLayout(line) ? .33 : .5);
    const low = S.macMode === 'system' || (LY.idx + first / limit) % 2 === 1;
    const sky = window.LyricStage.active==='city'||window.Cinema.active==='amman';
    const y = height * (sky ? .30 : S.macMode === 'system' ? .784 : low ? .711 : .293);
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.direction = rtl ? 'rtl' : 'ltr';
    const font = size => (rtl ? '500 ' : '400 ') + size.toFixed(2) + 'px ' + family;
    const base = min(height * (rtl ? .073 : .057), width * .077);
    ctx.font = font(base);
    const lengths = group.map(word => ctx.measureText(word.text).width);
    const gap = base * .32;
    const total = lengths.reduce((a, b) => a + b, 0) + gap * (lengths.length - 1);
    const scale = min(1, width * (sky?.43:x<width*.49?.58:.82) / max(total, 1));
    let cursor = x + (rtl ? 1 : -1) * scale * total / 2;
    const bottom = clamp((line.end - p) / .30);
    const bright = clamp(settings.lyricsopacity / 100);
    group.forEach((word, index) => {
      const age = p - word.t, current = index + first === LY.wIdx;
      const direction = rtl ? -1 : 1;
      const at = cursor + direction * lengths[index] * scale / 2;
      cursor += direction * (lengths[index] + gap) * scale;
      if (age < 0 && !fullLine) return;
      const rise = settings.lyricsmotion && !S.safe ? exp(-max(age, 0) * 10) : 0;
      const pop = age < 0 ? 0 : rise * .13 * sin(age * 19 - .6);
      ctx.font = font(base * scale * (1 + pop));
      ctx.fillStyle = palette ? palette.word(at / width, max(age, 0), LY.idx) : S.curve;
      ctx.globalAlpha = bottom * clamp(bright * (current ? 1.78 : age < 0 ? .48 : 1.12));
      ctx.fillText(word.text, at, y + (age < 0 ? 0 : rise * base * .32));
    });
    ctx.restore();
  }

  const top = element('top'), calendar = element('calendar'), clock = element('clock');
  const dial = element('dial'), mediaNode = element('media'), track = element('mtext');
  const bar = element('bar'), progress = bar.querySelector('i');
  const two = value => String(value).padStart(2, '0');
  const dateFormat = new Intl.DateTimeFormat(undefined, {weekday: 'long', month: 'long', day: 'numeric'});
  let lastSecond = -1, lastName = '', color = '', face = '';
  function drawDial(hours, minutes, seconds) {
    const size = Math.round(min(height * .126, width * .26));
    const pixels = Math.round(size * pixelRatio);
    if (dial.width !== pixels) {
      dial.width = dial.height = pixels;
      dial.style.width = dial.style.height = size + 'px';
    }
    const pen = dial.getContext('2d');
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, pixels, pixels);
    pen.translate(pixels / 2, pixels / 2);
    pen.scale(pixels / 100, pixels / 100);
    pen.lineCap = 'round';
    const hand = (turn, start, end, weight, ink) => {
      pen.save();
      pen.rotate(turn * tau);
      pen.beginPath();
      pen.moveTo(0, -start);
      pen.lineTo(0, -end);
      pen.strokeStyle = ink;
      pen.lineWidth = weight;
      pen.stroke();
      pen.restore();
    };
    for (let i = 0; i < 60; i++) {
      const hour = i % 5 === 0;
      hand(i / 60, hour ? 41 : 46, 48, hour ? 2 : .8, hour ? S.curve : '#8d9099');
    }
    hand((hours + minutes / 60) / 12, -2, 24, 3.8, '#f5f6f8');
    hand((minutes + seconds / 60) / 60, -2, 36, 2.4, '#f5f6f8');
    if (settings.showseconds) hand(seconds / 60, -6, 39, 1.1, S.curve);
  }

  function drawHeader() {
    const now = new Date();
    const second = now.getSeconds();
    const name = media.title && media.state ? [media.title, media.artist].filter(Boolean).join(' · ') : '';
    const show = !!(settings.showmedia && name);
    if (show && media.dur > 0) progress.style.width = (100 * clamp(player.mediaPos() / media.dur)).toFixed(2) + '%';
    if (!clockDirty && second === lastSecond && name === lastName && color === S.curve) return;
    lastSecond = second;
    if (!face || name !== lastName || clockDirty) {
      const styles = ['minimal', 'editorial', 'studio'];
      let seed = 0;
      for (const letter of name) seed = (seed * 31 + letter.codePointAt(0)) >>> 0;
      face = settings.clockstyle === 'auto' ? styles[seed % 3] : settings.clockstyle;
    }
    clockDirty = false;
    lastName = name;
    color = S.curve;
    top.dataset.style = face;
    top.style.setProperty('--accent', color);
    const useDial = face === 'dial';
    const hour = now.getHours(), minute = now.getMinutes();
    dial.style.display = settings.showclock && useDial ? 'block' : 'none';
    clock.style.display = settings.showclock && !useDial ? 'flex' : 'none';
    calendar.style.display = settings.showdate ? 'block' : 'none';
    calendar.textContent = dateFormat.format(now);
    if (settings.showclock && useDial) drawDial(hour, minute, second);
    if (settings.showclock && !useDial) {
      clock.style.fontFamily = face === 'editorial' ? 'Didot, Georgia, serif' :
        face === 'studio' ? 'ui-monospace, Menlo, monospace' : 'system-ui, sans-serif';
      const digits = document.createElement('span');
      digits.textContent = two(settings.clock24 ? hour : hour % 12 || 12) + ':' + two(minute);
      clock.replaceChildren(digits);
      const suffix = [settings.showseconds ? two(second) : '',
        settings.clock24 ? '' : hour >= 12 ? 'PM' : 'AM'].filter(Boolean).join(' ');
      if (suffix) {
        const detail = document.createElement('small');
        detail.textContent = suffix;
        detail.style.color = color;
        clock.append(detail);
      }
    }
    track.textContent = name;
    mediaNode.style.display = show ? 'flex' : 'none';
    bar.style.display = show && media.dur > 0 ? 'block' : 'none';
  }

  // The same particle coordinates survive frame-rate and size changes.
  // Batch each depth plane into one path without per-particle allocations.
  function paintWeather({bg},state,alpha,dt,color) {
    const t=state.age=(state.age||0)+dt*(state.calm?.48:1);
    ctx.save();
    ctx.strokeStyle=bg==='rain'?color:'#d7e8ff';
    ctx.lineCap='round';
    if(bg==='thunder'){
      const scale=min(width,height);
      for(let branch=0;branch<3;branch++){
        ctx.globalAlpha=alpha*(branch?.28:.53)*exp(-t*.88);
        ctx.lineWidth=branch?.9:1.9;
        ctx.beginPath();
        let x=width*.82, y=0;
        for(let k=0;k<29;k++){
          if(!k)ctx.moveTo(x,y);
          x+=scale*(.019*sin(k*1.9)-.004+(branch && k>9?branch===1?-.012:.016:0));
          y+=scale*(.019+.007*cos(k*2.7));
          if(!branch||k>9)ctx.lineTo(x,y);else ctx.moveTo(x,y);
        }
        ctx.stroke();
      }
    }else{
      const snow=bg==='snow', n=state.low?44:84;
      for(let layer=0;layer<3;layer++){
        ctx.globalAlpha=alpha*(.23+layer*.18);
        ctx.lineWidth=.72+layer*.38;
        ctx.beginPath();
        for(let i=0;i<n;i++){
          const seed=layer*n+i+1;
          const speed=(.74+layer*.31+.25*sin(seed*9.7));
          const x=((seed*.75487766+t*(snow?.008:-.061)*speed)%1+1)%1*(width+64)-32+
            (snow?13*sin(t*1.3+seed):0);
          const y=((seed*.56984029+t*speed*(snow?.071:.57))%1)*(height+64)-32;
          if(snow && layer===2 && i%6===0){
            for(let arm=0;arm<3;arm++){
              const a=t*.3+seed+PI*arm/3,dx=cos(a)*3.2,dy=sin(a)*3.2;
              ctx.moveTo(x-dx,y-dy);ctx.lineTo(x+dx,y+dy);
            }
          }else{
            ctx.moveTo(x,y);
            ctx.lineTo(x-(snow?0:2.2*speed),y+(snow?.67:12.5*speed));
          }
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  let previous = -1;
  function frame(now) {
    requestAnimationFrame(frame);
    if (window.__mlgCovered){previous=-1;return;}
    if (previous >= 0 && now - previous < 1000 / fps - 1) return;
    const dt = previous < 0 ? 1 / fps : clamp((now - previous) / 1000, 0, .14);
    previous = now;
    player.update();
    sound(now, dt);
    window.LyricStage.update(dt,()=>!window.Cinema.active && !motif && !g.BGL.k);
    cue(now);
    window.Cinema.update(dt);
    const active=window.Cinema.active;
    const wheel=window.WheelTheme.update(dt,active!=='wheel',g.EQ,window.Cinema.wheelFade,
      F.bpm,window.Cinema.idleWheel,A.beats,A.mids,window.Cinema.raceTrack,
      PS.lvl>=3 || !!(active && active!=='wheel'));
    drawHeader();
    ctx.fillStyle = S.bg;
    ctx.fillRect(0, 0, width, height);
    if (!window.WaveLines) return;
    const palette = window.WaveLines.palette(S);
    const shot=window.LyricStage.active;
    if(!window.Cinema.opaque){
      if(shot==='city')window.LyricStage.paint(ctx,width,height,dt);
      paintEquations(dt,palette);
      wave(now,dt,palette);
      if(shot && shot!=='city')window.LyricStage.paint(ctx,width,height,dt);
    }
    if(wheel)window.WheelTheme.draw(ctx,width,height,g.EQ,S.curve,S.bg,S.safe,palette,A.t);
    window.Cinema.paint(ctx,width,height);
    window.LyricAtmosphere.paint(ctx,width,height,dt,window.Cinema.active?.55:1);
    beatLight(now);
    paintLyrics(palette);
  }
  apply(settings);
  requestAnimationFrame(frame);
})();
