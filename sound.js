// Every sound is made live in the browser, so there are no audio files to load or license.
// Each effect is "painted" into a short buffer from hundreds of tiny random snaps, then played as one
// source. That keeps the number of audio nodes tiny, and no two sounds are ever the same.
const Sound = (() => {
  let ctx, out, desk, send, SR, on = true, song;
  let ticker, tune, fire;                             // the running parts: scheduler, music, candle
  const live = new Set(), MAX = 28;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a, b) => a * (b / a) ** Math.random();                     // random pitch, even across octaves
  const gap = mean => -Math.log(1 - Math.random()) * mean;                 // random wait between events

  /* ---------- the room ---------- */
  function gain(value, ...to) {
    const g = ctx.createGain(); g.gain.value = value; to.forEach(n => g.connect(n)); return g;
  }
  function wake(early) {                       // browsers only allow sound after a click or tap
    if (LETTER.sounds === false && !LETTER.music && !LETTER.song) return false;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC(); SR = ctx.sampleRate;
      out = gain(on ? 1 : 0, ctx.destination);
      const soft = ctx.createWaveShaper(), curve = new Float32Array(2049);  // last resort: rounds off, never clips
      for (let i = 0; i < 2049; i++) {
        const x = i / 1024 - 1, a = Math.abs(x);
        curve[i] = Math.sign(x) * (a < .6 ? a : .6 + .3 * Math.tanh((a - .6) / .3));
      }
      soft.curve = curve; soft.connect(out);
      const level = ctx.createDynamicsCompressor();
      level.threshold.value = -12; level.knee.value = 8; level.ratio.value = 4; level.attack.value = .004; level.release.value = .16;
      level.connect(gain(.6, soft));                                       // undoes the compressor's built-in boost
      const room = ctx.createConvolver(); room.buffer = smallRoom();
      room.connect(level);
      desk = gain(1, level); send = gain(.2, room);
      desk.connect(send);
    }
    if (!early && ctx.state !== 'running' && !document.hidden) ctx.resume();
    return true;
  }
  const fx = () => LETTER.sounds !== false && wake();

  function smallRoom() {                  // a few early bounces off wood, then a short dull tail
    const b = blank(.34);
    [b.L, b.R].forEach((d, side) => {
      let low = 0;
      for (let i = Math.floor(.006 * SR); i < b.n; i++) {
        const t = i / SR, dull = Math.min(.75, .25 + t * 2.2);
        low += (Math.random() * 2 - 1 - low) * (1 - dull);
        d[i] = low * .3 * Math.exp(-t / .055) * Math.min(1, t / .02);
      }
      [2.9, 4.7, 7.3, 11.2, 15.8, 21.5].forEach((ms, k) => {
        const at = Math.floor((ms + side * rnd(.3, .9)) / 1000 * SR), a = (k % 2 ? -.55 : .7) * .8 ** k;
        d[at] += a; d[at + 1] += a * .6; d[at + 2] += a * .25;
      });
    });
    return buffer(b);
  }

  /* ---------- painting ---------- */
  const blank = dur => { const n = Math.ceil(dur * SR); return { n, L: new Float32Array(n), R: new Float32Array(n) }; };
  const buffer = b => { const a = ctx.createBuffer(2, b.n, SR); a.getChannelData(0).set(b.L); a.getChannelData(1).set(b.R); return a; };
  const scrap = new Float32Array(8192);
  function stamp(b, at, len, scale, pan, wrap) {
    const l = scale * Math.cos((pan + 1) * Math.PI / 4) * 1.414, r = scale * Math.sin((pan + 1) * Math.PI / 4) * 1.414;
    let j = Math.max(0, Math.floor(at * SR));
    for (let i = 0; i < len; i++, j++) {
      if (j >= b.n) { if (!wrap) return; j -= b.n; }
      b.L[j] += scrap[i] * l; b.R[j] += scrap[i] * r;
    }
  }
  // One micro-snap: a grain of noise lasting about `tau` seconds, ringing at `hz`.
  function snap(b, at, hz, tau, amp, pan = 0, q = 3, wrap = false) {
    const r = Math.exp(-Math.PI * hz / (q * SR)), c = 2 * r * Math.cos(2 * Math.PI * Math.min(hz, SR * .45) / SR), r2 = r * r;
    const fall = Math.exp(-1 / (tau * SR)), len = Math.min(8192, Math.ceil((tau * 6 + q / hz * 2) * SR));
    let y1 = 0, y2 = 0, x1 = 0, e = 1, peak = 1e-9;
    for (let i = 0; i < len; i++) {
      const x = (Math.random() * 2 - 1) * e; e *= fall;
      const y = x - x1 + c * y1 - r2 * y2; x1 = x; y2 = y1; y1 = y;
      scrap[i] = y; if (Math.abs(y) > peak) peak = Math.abs(y);
    }
    stamp(b, at, len, amp / peak, pan, wrap);
  }
  // A struck body: one dying tone.
  function ring(b, at, hz, tau, amp, pan = 0, wrap = false) {
    const len = Math.min(8192, Math.ceil(tau * 6 * SR)), w = 2 * Math.PI * hz / SR, rise = .0006 * SR;
    for (let i = 0; i < len; i++) scrap[i] = Math.sin(w * i) * Math.exp(-i / (tau * SR)) * Math.min(1, i / rise);
    stamp(b, at, len, amp, pan, wrap);
  }
  // Moving air: filtered noise. `shape` and `hz` are functions of 0..1 through the sound.
  function air(b, at, dur, amp, shape, hz, q = .6) {
    const n = Math.min(b.n - Math.floor(at * SR), Math.floor(dur * SR)), j = Math.floor(at * SR), two = [new Float32Array(n), new Float32Array(n)];
    const s = [0, 0, 0, 0], dull = [0, 0];
    let soft = 0, peak = 1e-9, a1 = 0, a2 = 0, a3 = 0, env = 0, step = 0;
    for (let i = 0; i < n; i++) {
      if (i % 64 === 0) {
        const g = Math.tan(Math.PI * Math.min(.4, hz(i / n) / SR));
        soft = 1 - Math.exp(-2 * Math.PI * Math.min(.2, hz(i / n) * 1.8 / SR)); a1 = 1 / (1 + g * (g + 1 / q)); a2 = g * a1; a3 = g * a2;
        step = (Math.max(0, shape(Math.min(1, (i + 64) / n))) - env) / 64;
      }
      env += step;
      const mid = Math.random() * 2 - 1;
      for (let c = 0; c < 2; c++) {
        const x = mid * .8 + (Math.random() * 2 - 1) * .6, k = c * 2, v3 = x - s[k + 1];
        const v1 = a1 * s[k] + a2 * v3, v2 = s[k + 1] + a2 * s[k] + a3 * v3;
        s[k] = 2 * v1 - s[k]; s[k + 1] = 2 * v2 - s[k + 1];
        dull[c] += soft * (v1 - dull[c]);                      // air has little above its own pitch
        const y = two[c][i] = dull[c] * env;
        if (Math.abs(y) > peak) peak = Math.abs(y);
      }
    }
    for (let i = 0; i < n; i++) { b.L[j + i] += two[0][i] * amp / peak; b.R[j + i] += two[1][i] * amp / peak; }
  }
  // Creasing paper: snaps arrive in little clusters that share a resonance, most of them faint.
  function paper(b, at, dur, amp, clusters, shape) {
    for (let k = 0; k < clusters; k++) {
      let u = Math.random();
      for (let tries = 0; tries < 8 && Math.random() > shape(u); tries++) u = Math.random();
      const hz = pick(1100, 6200), pan = rnd(-.45, .45), loud = amp * (.1 + .9 * Math.random() ** 2.6) * (.35 + .65 * shape(u));
      let t = at + u * dur;
      for (let i = 0, n = 2 + Math.floor(Math.random() ** 2 * 9); i < n && t < at + dur; i++) {
        snap(b, t, hz * rnd(.75, 1.35), pick(.0003, .0025), loud * rnd(.35, 1) * .88 ** i, pan + rnd(-.1, .1), rnd(1.5, 6));
        t += .0012 + gap(.0055);
      }
    }
  }
  const swell = (peak, sharp = 1.3) => t => Math.sin(Math.PI * t ** (Math.log(.5) / Math.log(peak))) ** sharp;

  function play(sound, at = 0, to = desk, level = 1) {
    if (live.size >= MAX) return null;
    const s = ctx.createBufferSource(), g = gain(level, to);
    s.buffer = sound.n ? buffer(sound) : sound;
    s.connect(g); live.add(s);
    s.onended = () => { s.disconnect(); g.disconnect(); live.delete(s); };
    s.start(Math.max(ctx.currentTime, at));
    return s;
  }

  /* ---------- effects ---------- */
  const whoosh = (dur = .9) => {                       // a light thing turning over in the air
    if (!fx()) return;
    const b = blank(dur), top = rnd(800, 1150), mid = rnd(.45, .55), bell = swell(mid, 1.7), w = rnd(5, 8), p = rnd(0, 6);
    air(b, 0, dur, .05, t => bell(t) * (.82 + .18 * Math.sin(p + t * dur * w * 6.28)), t => 380 + top * bell(t), .7);
    paper(b, dur * .2, dur * .6, .022, 7, bell);
    play(b);
  };
  const land = (weight = 1) => {                       // paper patting down on wood
    if (!fx()) return;
    const b = blank(.42), a = .17 * weight * rnd(.85, 1.1), k = rnd(.92, 1.1), pan = rnd(-.15, .15);
    ring(b, .004, 108 * k, .024, a * .42, pan); ring(b, .004, 196 * k, .017, a * .45, pan); ring(b, .005, 342 * k, .009, a * .3, pan);
    snap(b, .003, rnd(520, 760), .007, a * .95, pan, .8);
    snap(b, rnd(.012, .026), rnd(700, 1100), .004, a * .28, -pan, 1);      // the far edge touches a moment later
    air(b, .008, rnd(.16, .24), a * .22, t => Math.min(1, t * 9) * (1 - t) ** 2.2, t => 900 - 480 * t, .6);
    paper(b, .004, .09, a * .22, 5, t => 1 - t);
    play(b);
  };
  const thuds = [];
  const thud = () => {                                 // what is inside slides up against the end of the envelope
    const b = blank(.26), a = .13 * rnd(.85, 1.15), k = rnd(.9, 1.12), pan = rnd(-.3, .3);
    ring(b, .003, 172 * k, .016, a * .55, pan); ring(b, .003, 310 * k, .01, a * .4, pan);
    snap(b, .002, rnd(700, 1050), .005, a, pan, .9);
    snap(b, rnd(.014, .03), rnd(1500, 2300), .0016, a * .5, -pan, 1.6);    // the photos catch up with the letter
    paper(b, .004, .14, a * .4, 6, t => (1 - t) ** 1.4);
    return buffer(b);
  };
  const knock = (hard = 1) => {
    if (!fx()) return;
    if (thuds.length < 5) thuds.push(thud());
    play(thuds[Math.floor(Math.random() * thuds.length)], 0, desk, hard);
    navigator.userActivation?.hasBeenActive && navigator.vibrate?.(8);
  };
  const crack = () => {                                // the wax lets go, then crumbs fall on the table
    if (!fx()) return;
    const b = blank(1.6), k = rnd(.92, 1.1);
    const split = (at, a, pan) => {
      snap(b, at, rnd(2600, 3800), .0007, a * .8, pan, .9);
      snap(b, at + .0004, rnd(5200, 7000), .0012, a * .25, pan, 2);
      ring(b, at, rnd(1250, 1600) * k, .0045, a * .34, pan);
      ring(b, at, rnd(2500, 3100) * k, .0028, a * .24, pan);
    };
    split(.002, .52, 0);
    snap(b, .002, 640 * k, .005, .2, 0, 1.2);
    ring(b, .002, 158 * k, .024, .19); ring(b, .002, 285 * k, .013, .12);
    let t = .002;
    for (let i = 0, n = Math.random() < .5 ? 2 : 3; i < n; i++) { t += rnd(.016, .055); split(t, rnd(.13, .29) * .82 ** i, rnd(-.35, .35)); }
    for (let i = 0, n = 4 + Math.floor(rnd(0, 4)); i < n; i++) {            // each crumb bounces a time or two
      let at = rnd(.22, 1.15), hop = rnd(.045, .1), a = pick(.012, .045);
      const hz = pick(2300, 5200), pan = rnd(-.7, .7);
      for (let j = 0; j < 3 && a > .005 && at < 1.5; j++) {
        snap(b, at, hz * rnd(.95, 1.05), .0006, a, pan, 4); ring(b, at, rnd(620, 900), .004, a * .5, pan);
        at += hop; hop *= rnd(.45, .65); a *= rnd(.35, .55);
      }
    }
    play(b);
    navigator.vibrate?.(18);
  };
  const strike = lit => {
    if (!fx()) return;
    if (!lit) {                                        // one short breath
      const b = blank(.42), f = rnd(.9, 1.15);
      air(b, 0, .4, .085, t => Math.min(1, t * 7) * (1 - t) ** 1.6, t => (1250 - 650 * t) * f, .45);
      air(b, 0, .3, .05, t => Math.min(1, t * 9) * (1 - t) ** 2, () => 260 * f, .6);
      return play(b);
    }
    const b = blank(1.25), drag = rnd(.17, .23), flare = drag - .02;
    for (let t = 0; t < drag; t += .0007 + gap(.0011)) {                    // match head over grit
      const u = t / drag, stick = .45 + .55 * Math.abs(Math.sin(t * 210 + Math.sin(t * 47) * 2));
      snap(b, t, pick(1900, 6800), pick(.0003, .0014), .13 * (.3 + .7 * u) * stick * rnd(.2, 1), -.25 + u * .4, rnd(1, 3));
    }
    air(b, flare, 1, .17, t => Math.min(1, t * 22) * ((1 - t) ** 5 + .07 * (1 - t)), t => 700 + 1900 * Math.exp(-t * 7), .5);
    air(b, flare, .45, .09, t => Math.min(1, t * 10) * (1 - t) ** 2.4, () => 210, .7);
    for (let i = 0; i < 16; i++) snap(b, flare + .03 + Math.random() ** 1.8 * .8, pick(1500, 5500), .001, pick(.008, .05), rnd(-.3, .3), 2);
    play(b);
  };
  const crinkle = (dur = .6, vol = .16) => {           // busiest while the sheet is moving fastest
    if (!fx()) return;
    const b = blank(dur + .12), bell = swell(rnd(.52, .64), 1.2), s = [0, 0, 0, 0, 0, 0, 0].map(() => rnd(.35, 1));
    const shape = t => { const x = t * 5.99, i = Math.floor(x); return bell(t) * (s[i] + (s[i + 1] - s[i]) * (x - i)); };
    paper(b, .015, dur, vol * 1.35, Math.round(dur * rnd(62, 78)), shape);
    paper(b, 0, .05, vol * .6, 3, t => 1 - t);                              // the crease lets go first
    for (let i = 0; i < 3; i++) snap(b, dur * rnd(.3, .75), rnd(380, 720), .006, vol * rnd(.12, .25), rnd(-.2, .2), 1.5);   // the sheet itself booms softly
    play(b);
  };

  // Sounds that last as long as a hand keeps moving: a painted strip, heard only while `speed` is above 0.
  function moving(paint, { full, loud, dark, bright, slow, fast }) {
    let strip, run;
    const feel = speed => {
      const s = Math.min(1, Math.max(0, speed || 0) / full), quiet = s < .004;
      if (!run) {
        if (quiet || !fx()) return;
        strip ||= paint();
        const src = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), g = gain(0, desk);
        src.buffer = strip; src.loop = true; src.playbackRate.value = slow;
        tone.type = 'lowpass'; tone.Q.value = .4; tone.frequency.value = dark;
        src.connect(tone).connect(g); src.start(0, Math.random() * strip.duration);
        src.onended = () => { src.disconnect(); tone.disconnect(); g.disconnect(); };
        run = { src, tone, g, s: 0 };
      }
      const r = run, t = ctx.currentTime;
      if (quiet ? r.s === 0 : Math.abs(s - r.s) < .01) return;
      r.s = quiet ? 0 : s;
      r.g.gain.setTargetAtTime(quiet ? 0 : loud * s ** .75, t, .03);
      clearTimeout(r.rest);
      if (quiet) return r.rest = setTimeout(() => { if (run === r) run = null; r.src.stop(); }, 450);
      r.tone.frequency.setTargetAtTime(dark + (bright - dark) * s, t, .06);
      r.src.playbackRate.setTargetAtTime(slow + (fast - slow) * s, t, .08);
    };
    feel.warm = () => { strip ||= paint(); };
    return feel;
  }
  const slide = moving(() => {                         // paper on paper: tiny catches and slips
    const b = blank(3.7);
    let grip = 1;
    for (let t = 0; t < 3.7;) {
      const wait = rnd(.009, .026); grip += (rnd(.35, 1.2) - grip) * .35;
      for (let u = 0; u < wait; u += .0009 + gap(.0016))
        snap(b, t + u, pick(1300, 5600), pick(.0003, .0016), grip * (.25 + .75 * Math.exp(-u / .006)) * Math.random() ** 1.6, rnd(-.35, .35), rnd(.9, 2.6), true);
      t += wait;
    }
    return buffer(b);
  }, { full: 28, loud: .2, dark: 2600, bright: 7800, slow: .8, fast: 1.2 });

  const peel = moving(() => {                          // glue letting go one strand at a time
    const b = blank(3.3);
    let hold = .6, body = 1300;
    for (let t = 0; t < 3.3;) {
      hold += (rnd(.15, 1.1) - hold) * .3; body += (pick(750, 2300) - body) * .2;
      const a = hold * (.2 + .8 * Math.random() ** 1.8), pan = rnd(-.2, .2);
      snap(b, t, body * rnd(.8, 1.3), pick(.0007, .0022), a, pan, rnd(1.2, 3), true);
      if (Math.random() < .4) snap(b, t + .0008, pick(2800, 5200), .0005, a * .4, pan, 2, true);
      if (Math.random() < .3) ring(b, t, rnd(170, 330), rnd(.006, .012), a * .4, pan, true);      // the paper stretching
      t += Math.random() < .06 ? rnd(.025, .06) : .0025 + gap(.0075 / (.5 + hold));
    }
    return buffer(b);
  }, { full: 20, loud: .24, dark: 2200, bright: 5600, slow: .6, fast: 1.25 });
  const pop = () => {                                  // the last of the glue gives, and the paper springs back
    if (!fx()) return;
    const b = blank(.5), k = rnd(.9, 1.12), at = rnd(.03, .042);
    for (let t = 0; t < at - .004; t += rnd(.005, .011) * (1.2 - t / at)) snap(b, t, pick(900, 2200), .001, .05 + .1 * t / at, rnd(-.2, .2), 2);
    snap(b, at, 880 * k, .0026, .4, 0, 1.1);
    snap(b, at + .0005, rnd(2100, 2900), .0009, .16, 0, 1.5);
    ring(b, at, 215 * k, .015, .2); ring(b, at, 430 * k, .009, .15);
    let t = at, hop = rnd(.028, .038), a = .1;
    for (let i = 0; i < 4; i++) { t += hop; hop *= rnd(.7, .85); snap(b, t, rnd(600, 1300), .0035, a, rnd(-.2, .2), 1.2); a *= rnd(.45, .65); }
    paper(b, at + .01, .22, .07, 11, t => (1 - t) ** 1.6);
    play(b, 0, desk, .8);
    navigator.vibrate?.(12);
  };

  /* ---------- candle ---------- */
  function flicker() {                                 // a few seconds of flame: a faint flutter and rare ticks
    const len = rnd(3.5, 5), b = blank(len), beat = rnd(1.6, 2.6), p = rnd(0, 6);
    air(b, 0, len, .007, t => Math.min(1, t * 8, (1 - t) * 8) * (.6 + .25 * Math.sin(p + t * len * beat * 6.28) + .15 * Math.sin(p * 2 + t * len * 11)), () => 240, .5);
    for (let t = rnd(.1, .8); t < len - .2; t += .05 + gap(.75)) {
      let at = t;
      for (let i = 0, n = 1 + Math.floor(Math.random() ** 3 * 5); i < n && at < len - .05; i++) {
        snap(b, at, pick(1100, 4200), pick(.0004, .0016), pick(.004, .022), rnd(-.2, .2), 2); at += .006 + gap(.025);
      }
    }
    fire.last = play(b, fire.next, fire.bus); fire.next += len * .88;
  }
  function room(lit) {
    if (!lit) {
      if (!fire) return;
      const f = fire; fire = null; rest();
      f.bus.gain.setTargetAtTime(0, ctx.currentTime, .04);
      setTimeout(() => f.bus.disconnect(), 500);
      return;
    }
    if (fire || !fx()) return;
    fire = { bus: gain(0, desk), next: ctx.currentTime + .7 };
    fire.bus.gain.setTargetAtTime(1, ctx.currentTime + .7, .5);
    tick();
  }

  /* ---------- music box ---------- */
  // "Silent Night" (Gruber, 1818, public domain). [note, length], six counts to the bar.
  const N = { C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71, C5: 72, D5: 74, E5: 76, F5: 77 };
  const MELODY = ('G4 3 A4 1 G4 2 E4 6 G4 3 A4 1 G4 2 E4 6 D5 4 D5 2 B4 6 C5 4 C5 2 G4 6 ' +
    'A4 4 A4 2 C5 3 B4 1 A4 2 G4 3 A4 1 G4 2 E4 6 A4 4 A4 2 C5 3 B4 1 A4 2 G4 3 A4 1 G4 2 E4 6 ' +
    'D5 4 D5 2 F5 3 D5 1 B4 2 C5 6 E5 6 C5 2 G4 2 E4 2 G4 3 F4 1 D4 2 C4 6 - 6').split(' ');
  const CHORDS = 'CCCCGGCCFFCCFFCCGGCCCGCC';
  const TRIAD = { C: [48, 55, 64], F: [53, 60, 69], G: [55, 62, 71] };
  const tines = {}, TR = 22050;
  function tine(midi) {                                // a steel tooth: not quite in tune with itself, over a wooden box
    if (tines[midi]) return tines[midi];
    const hz = 440 * 2 ** ((midi - 69) / 12) * 2 ** (rnd(-4, 4) / 1200), tau = .62 * (800 / hz) ** .55, n = Math.floor(Math.min(3, tau * 5) * TR);
    const a = ctx.createBuffer(1, n, TR), d = a.getChannelData(0);
    [[1, 1, tau], [1 + .7 / hz, .16, tau * 1.2], [2.004, .045, tau * .35], [5.42 * rnd(.99, 1.01), .075, .07], [240 / hz, .07, .016]].forEach(([m, amp, len]) => {
      const w = 2 * Math.PI * hz * m / TR;
      if (w > 2.6) return;
      for (let i = 0; i < n; i++) { const t = i / TR; if (t > len * 8) break; d[i] += Math.sin(w * i) * amp * Math.exp(-t / len) * Math.min(1, t / .0012); }
    });
    let last = 0;
    for (let i = 0; i < .006 * TR; i++) { const x = Math.random() * 2 - 1; d[i] += (x - last) * .035 * Math.exp(-i / (.0012 * TR)); last = x; }   // the pin letting go
    for (let i = 0; i < 400; i++) d[n - 1 - i] *= i / 400;
    return tines[midi] = a;
  }
  function score() {                                   // one turn of the cylinder, a little different each time
    const notes = [];
    let at = 0;
    for (let i = 0; i < MELODY.length; at += +MELODY[i + 1], i += 2)
      if (MELODY[i] !== '-') notes.push({ at, midi: N[MELODY[i]] + 12, vel: (at % 6 ? .78 : 1) * (.86 + .14 * Math.sin(Math.PI * (at % 24) / 24)) * rnd(.88, 1.08) });
    [...CHORDS].forEach((c, bar) => TRIAD[c].forEach((n, k) => {
      const at = bar * 6 + k * 2, midi = n + 12;
      if (k && Math.random() < .12 || notes.some(m => m.at === at && m.midi === midi)) return;
      notes.push({ at, midi, vel: (k ? .24 : .34) * rnd(.8, 1.15) });
    }));
    return notes.sort((a, b) => a.at - b.at);
  }
  function pluck({ midi, vel }, at) {
    if (live.size >= MAX) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(vel * .029), p = ctx.createStereoPanner?.();
    s.buffer = tine(midi); s.playbackRate.value = rnd(.9992, 1.0008);
    f.type = 'lowpass'; f.Q.value = .3; f.frequency.value = 1900 + 3600 * vel;
    s.connect(f).connect(g);
    if (p) { p.pan.value = Math.max(-.35, Math.min(.35, (midi - 76) * .022)); g.connect(p).connect(tune.bus); } else g.connect(tune.bus);
    live.add(s);
    s.onended = () => { [s, f, g, p].forEach(n => n?.disconnect()); live.delete(s); };
    s.start(Math.max(ctx.currentTime, at));
  }
  function turnCylinder() {
    const m = tune, n = m.notes[m.i];
    const bar = Math.floor(m.at / 6), late = (m.at % 24) / 24;
    let pace = .345 * m.drift * (1 + .09 * Math.max(0, late - .7) / .3);      // eases at the end of each phrase
    if (bar >= 21) pace *= 1.1;                                               // and most at the very end
    if (n) {
      m.time += (n.at - m.at) * pace;
      if (n.at > m.at) m.drift = Math.max(.975, Math.min(1.025, m.drift + rnd(-.006, .006)));
      m.at = n.at; m.i++;
      pluck(n, m.time + rnd(0, .014));
    } else {
      m.time += (144 - m.at) * pace + rnd(.3, 1.1);
      m.at = m.i = 0; m.notes = score();
    }
  }

  // Looks about a second ahead by the audio clock, so nothing piles up while the tab is hidden.
  function tick() {
    const now = ctx.currentTime;
    if (tune) { if (tune.time < now) tune.time = now + .05; while (tune.time < now + 1.3) turnCylinder(); }
    if (fire) { if (fire.next < now) fire.next = now + .05; if (fire.next < now + 1.3) flicker(); }
    ticker ||= setInterval(tick, 400);
  }
  function rest() { if (!tune && !fire) { clearInterval(ticker); ticker = 0; } }

  function startMusic() {
    if (tune || song) return;
    if (LETTER.song) {
      song = new Audio(LETTER.song); song.loop = true; song.volume = .5; song.muted = !on;
      song.play().catch(() => console.warn('Could not play ' + LETTER.song));
      return;
    }
    if (!LETTER.music || !wake()) return;
    const bus = gain(1.7, desk), wet = gain(.5, send);    // a little further off than the paper
    bus.connect(wet);
    tune = { bus, wet, notes: score(), i: 0, at: 0, drift: 1, time: ctx.currentTime + .25 };
    tick();
  }
  function stopMusic() {
    if (song) { song.pause(); song = null; }
    if (tune) {
      const { bus, wet } = tune; tune = null; rest();
      bus.gain.setTargetAtTime(0, ctx.currentTime, .5);
      setTimeout(() => { bus.disconnect(); wet.disconnect(); }, 3500);
    }
  }
  function toggle() {
    on = !on;
    if (out) out.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, .05);
    if (song) song.muted = !on;
    return on;
  }
  document.addEventListener('visibilitychange', () => {
    if (ctx) document.hidden ? ctx.suspend() : ctx.resume();
    if (song) document.hidden ? song.pause() : song.play();
  });
  // Make the long sounds while the table is still empty, so the first touch has nothing to wait for.
  const warm = () => { try { if (LETTER.sounds !== false && wake(true)) { slide.warm(); peel.warm(); while (thuds.length < 5) thuds.push(thud()); } } catch {} };
  return { warm, strike, whoosh, land, knock, crack, crinkle, slide, peel, pop, room, startMusic, stopMusic, toggle };
})();
