// The native host supplies 64 frequency bands per channel. Smooth them in time,
// drive an oscillator bank, then splice lyric geometry into the sampled path.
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
  const A = {energy: 0, bass: 0, mid: 0, high: 0, t: 0, beat: 0};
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
    ...player, S, A, SE, F, PS, SCENES: {}, META: {}, GN: {}, GL3: {}, setPreset
  };

  const settings = {
    preset: 'auto', macmode: 'cinematic', showclock: true, showdate: true, showseconds: true,
    clock24: true, clockstyle: 'auto', showmedia: true, macmouse: true, maclyricfx: true,
    lyrics: true, lyricsmotion: true, lyricslayout: 'words', lyricsopacity: 50,
    wordscenes: true, wordduration: 2.8, wordsize: 100, wordamount: 'often',
    intensity: 100, amplitude: 100, linewidth: 1.6, photosensitivity: 'high', floatingequations: true,
    beatflashes: false
  };
  let fps = 30, width, height, pixelRatio, samples, xs, ys, count, clockDirty = true;
  function apply(values) {
    Object.assign(settings, values);
    S.lyrics = !!settings.lyrics;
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
    applyGeneralProperties(values) { fps = clamp(Number(values.fps) || 30, 8, 60); }
  };

  function resize() {
    width = max(1, innerWidth);
    height = max(1, innerHeight);
    pixelRatio = clamp(devicePixelRatio || 1, 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    count = Math.round(clamp(width * .85, 720, 2432));
    samples = new Float32Array(count);
    xs = new Float32Array(count);
    ys = new Float32Array(count);
    clockDirty = true;
  }
  addEventListener('resize', resize);
  resize();

  const input = new Float32Array(64);
  const spectrum = new Float32Array(64);
  A.spectrum = spectrum;
  let audioTime = -Infinity, lastHit = -Infinity, floor = 0, accentEnd = 0;
  let lastFlash = -Infinity, flashLevel = 0;
  const intervals = [];
  window.wallpaperRegisterAudioListener?.(values => {
    for (let i = 0; i < input.length; i++) {
      input[i] = clamp((Number(values[i]) + Number(values[i + 64] ?? values[i])) * .5 || 0);
    }
    audioTime = performance.now();
  });
  function rms(from, to) {
    let sum = 0;
    for (let i = from; i < to; i++) sum += spectrum[i] * spectrum[i];
    return Math.sqrt(sum / (to - from));
  }
  function sound(now, dt) {
    S.reduced = S.safe || !!reducedMotion?.matches;
    const canFlash = settings.beatflashes === true && settings.photosensitivity === 'low'
      && PS.lvl === 0 && !S.reduced;
    if (!canFlash) flashLevel = 0;
    for (let i = 0; i < spectrum.length; i++) {
      const target = now - audioTime < 360 ? input[i] : 0;
      spectrum[i] = follow(spectrum[i], target, target > spectrum[i] ? 33 : 8, dt);
    }
    A.bass = rms(0, 17);
    A.mid = rms(17, 44);
    A.high = rms(44, 64);
    A.energy = rms(0, 64);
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
      lastHit = now;
      A.beat = clamp((drive - floor) * 5 + .36);
      // Keep the cooldown across tracks, mode changes and preference updates.
      if (canFlash && A.beat > .55 && now - lastFlash >= 400) {
        lastFlash = now;
        flashLevel = .32 * A.beat;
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
    window.Cinema?.trigger(word.text);
    if (!settings.wordscenes || !settings.maclyricfx) return;
    const key = window.MacVisuals?.lyricFX(word.text);
    const scene = g.SCENES[key];
    if (!scene?.wave) return;
    const interval = {rare: 20, normal: 9, often: 4.5, max: 1.5, always: 0}[settings.wordamount] ?? 4.5;
    if (now - lastMotif < 1000 * interval) return;
    motif = {scene, at: now};
    lastMotif = now;
    window.MacVisuals.markLyricFX(key);
  }

  // Morph each point between its current wave position and the corresponding
  // point along the shape. The endpoints match exactly throughout the transition.
  function bend(now, center, step) {
    if (!motif || !settings.maclyricfx || !settings.wordscenes || !S.lyrics) return null;
    const age = (now - motif.at) / 1000;
    const duration = clamp(settings.wordduration, 1, 8);
    if (age >= duration) { motif = null; return null; }
    const v = clamp(min(age, duration - age) / min(.55, duration * .38));
    const k = v * v * (3 - 2 * v);
    const pulse = motif.scene.pulse && !S.safe ? 1 + .072 * A.beat : 1;
    const radius = min(width * .158, height * .14 * settings.wordsize / 100, height * .16) * pulse;
    const mid = Math.floor(count / 2);
    const half = Math.round(radius * 1.58 / step);
    const iA = max(1, mid - half), iB = min(count - 2, mid + half);
    if (iB <= iA) return null;
    const path = window.WaveLines.join(motif.scene.wave, width / 2, center, radius,
      xs[iA], ys[iA], xs[iB], ys[iB], (ys[iA]-ys[iA-1])/step, (ys[iB+1]-ys[iB])/step);
    const last = path.length / 2 - 1;
    for (let i = iA + 1; i < iB; i++) {
      const index = last * (i - iA) / (iB - iA);
      const j = Math.floor(index) * 2, fraction = index % 1;
      xs[i] = interpolate(xs[i], interpolate(path[j], path[j+2], fraction), k);
      ys[i] = interpolate(ys[i], interpolate(path[j+1], path[j+3], fraction), k);
    }
    return {iA, iB, k};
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
    const visible = playing && !window.Cinema?.active;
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
      // Occasionally highlight an actual component of the wave equation below.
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
    const step = width * .95 / (count - 1), start = width * .025;
    const unit = height * .077 * clamp(settings.amplitude / 100, .2, 3);
    const response = S.macReact * style * settings.intensity / 100 * (S.safe ? .55 : 1);
    const time = A.t;
    const gain = .34 + response * (A.energy * 2.2 + .49 * A.beat);
    const reach = settings.macmouse && now - pointer.at < 1250 ? 1 : 0;
    pointer.weight = follow(pointer.weight, reach, 4, dt);
    for (let i = 0; i < count; i++) {
      const u = i / (count - 1), phase = tau * u;
      const bin = abs(u - .5) * 124, left = Math.floor(bin);
      const level = interpolate(spectrum[left], spectrum[left + 1], bin % 1);
      const sweep = time + .66 * sin(phase * 1.8 + time * .47)
        + A.rush * (.52 * sin(phase * 5 - time * 2) + .76 * sin(phase * 1.8 + time * 2.2));
      const drift = sin(phase * 2.3 - time * .91) * .36 + cos(phase * 1.4 + time * .64) * .22;
      const main = gain * sin(phase * (3 + .56 * sin(time * .32)) + sweep);
      const overtone = response * (level * sin(phase * 11 - 2 * time) + A.high * sin(phase * 31 + time));
      const pull = pointer.weight * (pointer.y - .5) * exp(-130 * (u - pointer.x) ** 2);
      samples[i] = (main + drift + overtone - pull * 2.4) * (.42 + .58 * sin(PI*u));
    }
    const lines = window.WaveLines;
    if (mode === 'ambient' || (S.macAmbient && A.energy < .01)) lines.ambient(samples, count, A, dt, S);
    lines.fitSignal(samples, count, unit, height, mode);
    for (let i = 0; i < count; i++) {
      xs[i] = start + i * step;
      ys[i] = center - unit * samples[i];
    }
    const segment = bend(now, center, step);
    const SP = {on: !!segment, str: !!segment, px: xs, py: ys, segs: segment ? [segment] : []};
    const lw = clamp(settings.linewidth, .5, 5) * (1 + .13 * A.beat);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = palette ? palette.wave(ctx, start, width-start, time, true, S.safe) : S.curve;
    ctx.lineWidth = lw;
    lines.strands(ctx, {ys: samples, n: count, x0p: start, step, cy: center, uy: unit,
      lw, SP, curveA: 1, A, SE, S, dt, W: width, H: height, mode});
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < count; i++) ctx.lineTo(xs[i], ys[i]);
    ctx.stroke();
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
    const x = width * .5;
    const low = S.macMode === 'system' || (LY.idx + first / limit) % 2 === 1;
    const y = height * (S.macMode === 'system' ? .784 : low ? .711 : .293);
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
    const scale = min(1, width * .82 / max(total, 1));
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

  let previous = -1;
  function frame(now) {
    requestAnimationFrame(frame);
    if (previous >= 0 && now - previous < 1000 / fps - 1) return;
    const dt = previous < 0 ? 1 / fps : clamp((now - previous) / 1000, 0, .14);
    previous = now;
    player.update();
    sound(now, dt);
    cue(now);
    window.Cinema?.update(dt);
    drawHeader();
    ctx.fillStyle = S.bg;
    ctx.fillRect(0, 0, width, height);
    if (!window.WaveLines) return;
    const palette = window.WaveLines.palette(S);
    paintEquations(dt, palette);
    wave(now, dt, palette);
    window.Cinema?.paint(ctx, width, height);
    beatLight(now);
    paintLyrics(palette);
  }
  apply(settings);
  requestAnimationFrame(frame);
})();
