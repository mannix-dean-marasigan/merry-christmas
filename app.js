(() => {
  const $ = s => document.querySelector(s);
  const stage = $('#stage'), scene = $('#scene'), env = $('#env'), envShadow = $('#envShadow'), flap = $('#flap');
  const letter = $('#letter'), topP = $('#top'), botP = $('#bot'), midP = $('#mid'), shadow = $('#paperShadow'), hint = $('#hint'), plain = $('#plain');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const FREE = 260;            // how far the letter is pulled before it slips free
  const REST = 5;              // a creased page never lies perfectly flat
  let LIFT = 172;              // a loose fold springs up a little, and more once it has been opened before
  let P = 300, restY = 0, scale = 1, state = 'front', busy = false, drag = null, used = false;
  const START = { turn: 180, envX: 0, envY: 0, envR: 0, tx: 0, ty: 0, flap: 0, x: 0, y: 0, r: 0, z: 5, top: 180, bot: 180, peel: 0, curl: 1, kx: 0, ky: 0, kz: 0, kr: 0, up: 0, glow: 0 };
  const v = { ...START };
  const SKEW = 5, LOOSE = 2.4;       // once used, the seal goes back a little crooked and the flap never quite shuts

  // Everything tucked inside the letter. `k` prefixes its numbers in v: x, y, r(otation), z (height), f (flipped over).
  // `from` is where it hides in the fold, `by` beside the letter, `under` below it on a narrow screen.
  const THINGS = [
    { k: 'p', el: $('#photo'), on: LETTER.photo, turns: true, from: [0, 0, -3], by: () => [365, -1.5 * P + 190, 6], under: [105, 150, 4] },
    { k: 's', el: $('#sprig'), on: LETTER.sprig, from: [-130, 10, 12], by: () => [-345, -1.5 * P + 150, -16], under: [-165, 150, 14] },
    { k: 'q', el: $('#photo2'), on: LETTER.photo2, turns: true, from: [18, 8, 4], by: () => [372, -1.5 * P + 470, -5], under: [-125, 420, -5] },
    { k: 'w', el: $('#ticket'), on: LETTER.ticket, from: [120, 30, -6], by: () => [-372, -1.5 * P + 330, 7], under: [140, 345, 7] },
    { k: 'g', el: $('#flower'), on: LETTER.flower, from: [-60, 0, 70], by: () => [-350, -1.5 * P + 510, 9], under: [115, 520, -12] },
    { k: 'n', el: $('#card'), on: LETTER.reply, from: [60, -20, 3], by: () => [372, 1.5 * P - 80, 4], under: [-120, 640, -3] }
  ].filter(t => t.on || (t.el.remove(), false));
  THINGS.forEach((t, i) => {
    t.hide = { [t.k + 'x']: t.from[0], [t.k + 'y']: t.from[1], [t.k + 'r']: t.from[2] };
    t.low = 30.3 + i * .12; t.rest = 60 + i * .6;
    Object.assign(START, t.hide, { [t.k + 'z']: t.low, [t.k + 'f']: 0 });
  });
  Object.assign(v, START);
  const hasPhoto = !!LETTER.photo;
  let held = null, placed = false, beside = true, topmost = 64, view = { w: 900, top: -400, bottom: 400 };
  const STRIPS = 7, topStrips = [], botStrips = [];
  const rad = a => a * Math.PI / 180;
  const BAKED = window.BAKED;          // the published copy comes with its artwork already drawn (see build.cjs)
  const put = (el, name, value) => {   // only touch the page when a value really changed
    const was = el.was || (el.was = {});
    if (was[name] === value) return;
    was[name] = value;
    name[0] === '-' ? el.style.setProperty(name, value) : el.style[name] = value;
  };

  const HINTS = {
    front: 'Drag the envelope to turn it over', back: 'Peel off the seal', open: 'Drag the letter out',
    out: 'Drag the fold up', half: 'Drag the last fold down', read: 'Put it back in the envelope'
  };

  /* ---------- sealed until the day ---------- */
  const [oy, om, od, oh = 0, omin = 0] = (LETTER.openOn || '').split(/[-\s:]+/).map(Number);
  const opens = oy ? new Date(oy, om - 1, od, oh, omin) : null;   // by the clock where she is
  const early = new URLSearchParams(location.search).has('open'); // add ?open to the address to try it before then
  const locked = () => !!opens && !early && new Date() < opens;
  function sealedHint() {
    const now = new Date(), sleeps = Math.round((new Date(oy, om - 1, od) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
    const time = oh || omin ? opens.toLocaleTimeString('en', { hour: 'numeric', minute: omin ? '2-digit' : undefined, hour12: true }).replace(/\s/g, ' ') : '';
    if (sleeps < 1) return `Opens ${oh >= 18 ? 'tonight' : 'today'} at ${time}.\nShake it, or lift it to the light.`;
    const day = opens.toLocaleDateString('en', { month: 'long', day: 'numeric' });
    return `${sleeps} more sleep${sleeps === 1 ? '' : 's'} until ${day}.\nShake it, or lift it to the light.`;
  }

  /* ---------- writing ---------- */
  function writing() {
    let seed = 7;
    const rnd = a => ((seed = (seed * 16807) % 2147483647) / 2147483647 - .5) * 2 * a;
    const box = document.createElement('div');
    box.className = 'writing';
    const add = (text, cls) => {
      const p = document.createElement('p');
      if (cls) p.className = cls;
      text.trim().split(/(~~.+?~~|\s+)/).forEach(t => {
        if (!t) return;
        if (/^\s+$/.test(t)) return p.append(t.includes('\n') ? document.createElement('br') : ' ');
        const struck = t.startsWith('~~');
        const w = document.createElement(struck ? 's' : 'span');
        w.className = 'w';
        w.textContent = struck ? t.slice(2, -2) : t;
        w.style.transform = `translateY(${rnd(1.6).toFixed(2)}px) rotate(${rnd(1.3).toFixed(2)}deg)`;
        w.style.opacity = (.9 + rnd(.1)).toFixed(2);
        p.append(w);
      });
      box.append(p);
    };
    LETTER.body.trim().split(/\n\s*\n/).forEach(t => add(t));
    if (LETTER.signature) add(LETTER.signature, 'sig');
    if (LETTER.ps) add(LETTER.ps);
    return box;
  }

  // Trade the live drawings for the finished pictures of them.
  function swap() {
    const pic = (name, old, id) => {
      const { src, x, y, w, h } = BAKED.img[name], i = new Image();
      i.src = src; i.alt = ''; i.draggable = false; i.decoding = 'sync';
      if (id) i.id = id;
      i.setAttribute('class', old.getAttribute?.('class') || '');
      i.style.cssText = `position:absolute;inset:auto;left:${x}px;top:${y}px;width:${w}px;height:${h}px;max-width:none;backface-visibility:hidden`;
      return i;
    };
    const trade = (name, old) => { const i = pic(name, old); old.replaceWith(i); return i; };
    $('.sealLow').remove();
    trade('inside', $('.inside'));
    const pocket = trade('pocket', $('.pocket')), wax = pic('wax', pocket, 'waxMark');
    wax.style.transform = 'translateZ(12.4px)'; wax.style.pointerEvents = 'none'; pocket.after(wax);
    trade('flapIn', $('.flapIn'));
    const out = trade('flapOut', $('.flapOut'));
    const mark = pic('mark', out, 'peelMark'), seal = pic('seal', out, 'seal');
    mark.setAttribute('class', ''); seal.setAttribute('class', '');
    out.after(mark, seal);
    const address = $('.address');
    address.replaceChildren(pic('front', document.createElement('i')));
    if ($('#sprig')) {
      const old = $('#sprig'), box = document.createElement('div');
      box.id = 'sprig'; box.className = 'thing'; box.style.filter = 'none';
      box.append(pic('sprig', document.createElement('i')));
      const t = THINGS.find(t => t.k === 's');
      old.replaceWith(box); t.el = box;
    }
  }

  function build() {
    $('.from').textContent = LETTER.from;
    $('.to').textContent = LETTER.to;
    $('.postmark text').textContent = LETTER.postmark;
    $('#sealArt text').textContent = LETTER.initial;

    [['#photo', LETTER.photo, LETTER.photoCaption, LETTER.photoNote], ['#photo2', LETTER.photo2, LETTER.photo2Caption, LETTER.photo2Note]].forEach(([id, src, caption, words]) => {
      const el = $(id); if (!el) return;
      const img = el.querySelector('img');
      img.onerror = () => console.warn('Could not find the photo ' + src);
      img.src = src;
      el.querySelector('.print p').textContent = caption || '';
      el.querySelector('.reverse p').textContent = words || '';
    });
    if ($('#ticket')) ['title', 'line', 'date'].forEach(n => { $('#ticket .t-' + n).textContent = LETTER.ticket[n] || ''; });

    // a spruce twig: bent stems, each needle a little different in length, angle and green
    let grow = 11;
    const any = (a, b) => a + ((grow = grow * 16807 % 2147483647) / 2147483647) * (b - a);
    const greens = ['#2c5341', '#3a6a51', '#4c7d5f', '#6b9272'], layers = greens.map(() => '');
    let stems = '';
    const branch = (x, y, len, lean, curve, big) => {
      let d = `M${x} ${y}`;
      for (let i = 0; i <= len; i += 2.3) {
        const t = i / len, px = x + lean * i + curve * t * t, py = y - i * (1 - Math.abs(lean) * .25);
        d += `L${px.toFixed(1)} ${py.toFixed(1)}`;
        for (const side of [-1, 1]) {
          if (any(0, 1) < .07) continue;                        // a few needles have dropped
          const n = big * (1 - t * .5) * any(.72, 1.12), a = any(.55, .95) - t * .3;
          const dx = side * Math.sin(a) * n + lean * n * .7, dy = -Math.cos(a) * n;
          layers[Math.floor(any(0, 3.99))] += `M${px.toFixed(1)} ${py.toFixed(1)}q${(dx * .6).toFixed(1)} ${(dy * .3).toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)}`;
        }
      }
      stems += d;
    };
    branch(56, 222, 196, .04, 6, 19); branch(58, 172, 84, -.5, -6, 14); branch(60, 138, 74, .5, 7, 13);
    if ($('#sprig')) $('#sprig').innerHTML = `<path d="${stems}" stroke="#5d4433" stroke-width="3.4"/>` + layers.map((d, i) => `<path d="${d}" stroke="${greens[i]}" stroke-width="1.5"/>`).join('') + `<path d="${stems}" stroke="#8a6a50" stroke-width="1" opacity=".6"/>`;

    if ($('#flower')) {                        // a cosmos, pressed flat until the petals went papery
      let art = '<path d="M60 74C64 120 52 160 60 226" stroke="#6f7a4c" stroke-width="2.2"/><path d="M60 150q-16-8-26-26M56 168q18-6 30-24M58 190q-14-4-22-18M45 138l-13-2M74 158l14-1" stroke="#7b8656" stroke-width="1.3"/>';
      for (let n = 0; n < 8; n++) {
        const a = n * 45 + any(-7, 7), l = any(44, 51), w = any(14, 17.5);
        let veins = '';
        for (let k = -3; k <= 3; k++) veins += `M${k * .8} -9Q${k * w * .2} ${-l * .6} ${k * w * .23} ${-l * .9 + Math.abs(k)}`;
        art += `<g transform="translate(60 62) rotate(${a.toFixed(1)})"><path d="M0-4C${-w * .5}-14 ${-w * 1.25} ${-l * .6} ${-w * .75} ${-l * .94}l${w * .35}-3 ${w * .4} 4 ${w * .4}-4 ${w * .35} 3C${w * 1.25} ${-l * .6} ${w * .5}-14 0-4z" fill="url(#petal)" fill-opacity=".86" stroke="#8c4a63" stroke-opacity=".4" stroke-width=".7"/><path d="${veins}" stroke="#7d3550" stroke-opacity=".28" stroke-width=".7"/></g>`;
      }
      for (let n = 0; n < 34; n++) {
        const a = any(0, 6.28), d = any(0, 8.5);
        art += `<circle cx="${(60 + Math.cos(a) * d).toFixed(1)}" cy="${(62 + Math.sin(a) * d).toFixed(1)}" r="${any(.9, 1.9).toFixed(1)}" fill="${['#a9782a', '#c79a3e', '#7d5420'][n % 3]}"/>`;
      }
      $('#flower').insertAdjacentHTML('beforeend', art);
    }

    const twig = $('#sprig') ? $('#sprig').innerHTML : '';
    if (BAKED) swap();
    buildPeel();

    const text = writing();
    text.classList.add('measure');
    document.body.append(text);
    let size = 24;
    do text.style.fontSize = size + 'px'; while (text.offsetHeight > 343 * 3 && --size >= 15);
    if (text.offsetHeight > 343 * 3) console.warn('The letter is too long for one sheet. Trim it a little.');
    P = BAKED ? BAKED.P : Math.min(343, Math.max(260, Math.ceil(text.offsetHeight / 3 / STRIPS) * STRIPS));
    text.remove();
    text.classList.remove('measure');
    master = text;

    letter.style.height = P + 'px';
    letter.style.top = -P / 2 + 'px';
    restY = -190 + 18 + P / 2;
    START.y = v.y = restY;
    buildGlow(twig);
    const slice = (face, offset) => {          // the same page of writing, seen through one window of it
      const t = text.cloneNode(true);
      t.style.top = -offset + 'px';
      face.append(t);
    };
    slice(midP.querySelector('.front'), P);
    const sh = P / STRIPS;
    [[topP, topStrips], [botP, botStrips]].forEach(([panel, strips]) => {
      let parent = panel;
      for (let i = 0; i < STRIPS; i++) {
        const strip = document.createElement('div'), front = document.createElement('div'), back = document.createElement('div'), flip = document.createElement('div');
        strip.className = 'strip'; strip.style.height = sh + 'px';
        front.className = 'face front'; back.className = 'face back';
        const offset = panel === topP ? P - (i + 1) * sh : 2 * P + i * sh;
        slice(front, offset - .5);
        flip.style.cssText = 'position:absolute;inset:0;transform:scaleY(-1)';   // ink showing faintly through
        slice(flip, offset - .5);
        back.append(flip); strip.append(front, back); parent.append(strip);
        strip.shades = [front, back].map(f => {                     // two fixed ramps; only their strength changes
          const near = document.createElement('i'), far = document.createElement('i');
          near.className = 'near'; far.className = 'far'; f.append(near, far); return [near, far];
        });
        strips.push(strip); parent = strip;
      }
    });
    topP.style.top = -P + 'px'; topP.style.bottom = P + 'px';
    botP.style.top = P + 'px'; botP.style.bottom = -P + 'px';

    const h = document.createElement('h1');
    h.textContent = 'Letter from ' + LETTER.from;
    plain.append(h);
    (LETTER.body.replace(/~~.+?~~\s*/g, '') + '\n\n' + LETTER.signature + '\n\n' + LETTER.ps + (hasPhoto ? '\n\nA photo is tucked inside. ' + (LETTER.photoCaption || '') + (LETTER.photoNote ? '\n\nOn the back: ' + LETTER.photoNote : '') : '')
      + (LETTER.photo2 ? '\n\nThere is a second photo. ' + (LETTER.photo2Caption || '') + (LETTER.photo2Note ? '\n\nOn the back: ' + LETTER.photo2Note : '') : '')
      + (LETTER.ticket ? '\n\nA ticket stub: ' + [LETTER.ticket.title, LETTER.ticket.line, LETTER.ticket.date].filter(Boolean).join(', ') : '')).split(/\n\s*\n/).forEach(t => {
      const p = document.createElement('p'); p.textContent = t; plain.append(p);
    });
  }

  /* ---------- held up to the light ---------- */
  const glows = [], loads = [], load = { x: 0, y: 0, vx: 0, vy: 0, ex: 0, ey: 0, at: 0, hit: 0 };
  function buildGlow(twig) {
    const art = (inner, blur) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="760" viewBox="0 0 560 380"><filter id="b" x="-.1" y="-.1" width="1.2" height="1.2"><feGaussianBlur stdDeviation="${blur}"/></filter>${inner}</svg>`);
    const tint = '#5a0d1e', cy = 18 + P / 2;
    const seams = art(`<g filter="url(#b)"><path d="M0 0 262 205q18 13 36 0L560 0z" fill="${tint}" opacity=".13"/><path d="M0 380 262 198q18-12 36 0L560 380z" fill="${tint}" opacity=".1"/></g>`, .8);
    const sheet = art(`<rect x="20" y="18" width="520" height="${P}" rx="2" fill="${tint}" opacity=".3" filter="url(#b)"/>`, 1.6);
    const loose = art(`<g filter="url(#b)">` + THINGS.filter(t => t.turns).map(t =>
      `<g transform="translate(${280 + t.from[0] * 3.2} ${cy + t.from[1]}) rotate(${t.from[2]})" fill="${tint}"><rect x="-105" y="-124" width="210" height="248" rx="3" opacity=".3"/><rect x="-93" y="-112" width="186" height="186" opacity=".3"/></g>`).join('')
      + (twig ? `<g transform="translate(150 ${cy + 10}) rotate(12) translate(-60 -120)" fill="none" opacity=".5">${twig.replace(/stroke="#[0-9a-f]+"/g, `stroke="${tint}"`)}</g>` : '') + '</g>', 2.2);
    ['', ' fore'].forEach(side => {
      const el = document.createElement('div'), box = document.createElement('div');
      el.className = 'glow' + side;
      const [, a, b] = [seams, sheet, loose].map(src => { const i = new Image(); i.alt = ''; i.draggable = false; i.src = src; box.append(i); return i; });
      el.append(box); env.append(el); glows.push(el); loads.push([a, b]);
    });
  }
  // The letter lies loose in the envelope: it lags behind every move and knocks against the ends.
  function rattle() {
    const now = performance.now(), dt = Math.min(.04, Math.max(.004, (now - load.at) / 1000)), l = load;
    const ex = (v.envX - l.ex) / dt, ey = (v.envY - l.ey) / dt;             // how fast the envelope itself is moving
    if (now - l.at > 200) { l.wx = l.wy = 0; } else { l.vx -= (ex - l.wx) * .55; l.vy -= (ey - l.wy) * .55; l.wx = ex; l.wy = ey; }
    l.at = now; l.ex = v.envX; l.ey = v.envY;
    l.vy += 700 * v.up * dt;                                                // held up, it sinks to the bottom
    const slow = Math.exp(-dt * 6); l.vx *= slow; l.vy *= slow;
    l.x += l.vx * dt; l.y += l.vy * dt;
    let hit = 0;
    const wall = (p, s, low, high) => {
      if (l[p] >= low && l[p] <= high) return;
      l[p] = clamp(l[p], low, high); hit = Math.max(hit, Math.abs(l[s])); l[s] *= -.22;
    };
    wall('x', 'vx', -16, 16); wall('y', 'vy', -10, 362 - P - 8);
    Sound.slide(hit ? 0 : Math.min(24, Math.hypot(l.vx, l.vy) * .03));
    if (hit > 190 && now - l.hit > 75) {
      l.hit = now; Sound.knock(Math.min(1.25, .3 + hit / 1300));
      v.envR += clamp(l.vx * .012, -1.6, 1.6);                              // and the hand feels it
    }
  }
  function drawGlow() {
    glows.forEach((el, i) => {
      const on = v.glow > .01 && (Math.cos(rad(v.turn)) > 0) === !i;         // only the side that faces her
      put(el, 'visibility', on ? 'visible' : 'hidden'); put(el, 'opacity', on ? v.glow.toFixed(3) : 0);
      if (!on) return;
      put(loads[i][0], 'transform', `translate(${load.x.toFixed(1)}px,${load.y.toFixed(1)}px)`);
      put(loads[i][1], 'transform', `translate(${(load.x * 1.7).toFixed(1)}px,${(load.y * 1.15).toFixed(1)}px) rotate(${(load.x * .12).toFixed(2)}deg)`);
    });
  }

  /* ---------- the peel-off seal ---------- */
  let master;                            // the flat page of writing everything else is cut from
  const SLICES = 11, slices = [];
  let edgeAt = 60, drawnAt = null;       // which edge comes up first, as a compass angle: 0 right, 90 bottom, 180 left, -90 top
  const turnBy = (from, to) => ((to - from + 540) % 360) - 180;
  const peel = document.createElement('div'), peelShadow = document.createElement('div');
  function buildPeel() {
    peel.id = 'peel'; peelShadow.id = 'peelShadow';
    env.append(peelShadow, peel);
    const art = (top, extra = '') => BAKED ? `<div class="turned" style="position:absolute;left:0;top:${top}px;width:110px;height:110px;background:url(${extra ? BAKED.img.under.src : BAKED.img.art.src}) 0 0/100% 100%"></div>` : `<svg viewBox="-55 -55 110 110" style="top:${top}px"><g class="turned"><use href="#sealArt"/>${extra}</g></svg>`;
    let parent = peel;
    for (let i = 0; i < SLICES; i++) {
      const el = document.createElement('div');
      el.className = 'peelSlice';
      el.innerHTML = `<div class="peelFace">${art(-i * 10 + .4)}</div><div class="peelFace under"><i>${art(-i * 10 + .4, '<circle r="35" fill="#3d6455"/><circle r="35" fill="none" stroke="#8fb3a3" stroke-opacity=".45" stroke-width="1.2"/><path d="M-24-16A30 30 0 0 1 6-29" fill="none" stroke="#dcebe4" stroke-opacity=".4" stroke-width="5" stroke-linecap="round"/>')}</i></div>`;
      parent.append(el); slices.push(el); parent = el;
    }
    // the faint mark the adhesive leaves on the paper
    const mark = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    for (const [k, x] of Object.entries({ id: 'peelMark', cx: 280, cy: 196, r: 36, fill: '#5e1020', 'fill-opacity': .16, stroke: '#e9a9b4', 'stroke-opacity': .08 })) mark.setAttribute(k, x);
    if (!BAKED) $('#seal').after(mark);
  }
  function drawPeel() {
    // The slices always curl from their own lower edge, so turn them to face the grabbed edge
    // and turn the picture on them back again.
    if (drawnAt === null || Math.abs(edgeAt - drawnAt) > .15) {
      drawnAt = edgeAt;
      peel.querySelectorAll('.turned').forEach(g => BAKED ? g.style.transform = `rotate(${(90 - edgeAt).toFixed(2)}deg)` : g.setAttribute('transform', `rotate(${(90 - edgeAt).toFixed(2)})`));
    }
    const edge = v.peel * (SLICES + 3);              // how far up the loosened edge has travelled
    let before = 0, total = 0;
    slices.forEach((el, i) => {
      total += Math.max(0, Math.min(1, (edge - (SLICES - 1 - i)) / 3)) * 36 * v.curl;
      const a = Math.min(152, total);
      put(el, 'transform', `rotateX(${a - before}deg)`);
      put(el.firstChild, 'filter', a > 2 ? `brightness(${(1 - .4 * Math.sin(rad(Math.min(90, a)))).toFixed(2)})` : '');
      before = a;
    });
    // while it still holds the flap down it rides up and down with it
    const ride = 196 * Math.sin(rad(Math.min(v.flap, 12))) * (1 - Math.min(1, Math.hypot(v.kx, v.ky) / 70));
    put(peel, 'transform', `translate3d(${v.kx}px,${v.ky}px,${17 + v.kz + ride}px) rotate(${v.kr + edgeAt - 90}deg)`);
    const high = v.kz + v.peel * v.curl * 26;
    put(peelShadow, 'transform', `translate3d(${v.kx + 3 + high * .22}px,${v.ky + 5 + high * .4}px,${15.5 + ride}px) scale(${1 + high * .004})`);
    put(peelShadow, 'opacity', env.classList.contains('peeling') ? Math.max(.25, .8 - high * .007) : 0);
  }

  /* ---------- drawing ---------- */
  // Curve a flap: it bows most when it stands upright and lies flat at either end.
  // On top of that each flap has a springy free edge that lags behind the hinge and then flutters to rest.
  const spring = { top: { x: 0, vx: 0, last: 180 }, bot: { x: 0, vx: 0, last: 180 } };
  let springing = false, clock = 0;
  function flutter(now) {
    const dt = Math.min(.033, Math.max(.001, (now - clock) / 1000)); clock = now;
    let alive = false;
    for (const key of ['top', 'bot']) {
      const f = spring[key], speed = (v[key] - f.last) / dt;
      f.last = v[key];
      const pull = Math.max(-34, Math.min(34, -speed * .075));
      for (let i = 0; i < 3; i++) {                   // small steps keep the spring stable on slow frames
        f.vx += ((pull - f.x) * 190 - f.vx * 11) * dt / 3;
        f.x += f.vx * dt / 3;
      }
      const floor = -v[key] * .8, roof = (180 - v[key]) * .8 + 2;      // the table and the page are solid
      if (f.x < floor) { f.x = floor; f.vx *= -.3; }
      if (f.x > roof + 34) f.x = roof + 34;
      if (Math.abs(f.x) + Math.abs(f.vx) * .05 + Math.abs(speed) * .01 > .06) alive = true; else f.x = f.vx = 0;
    }
    render();
    springing = alive;
    if (alive) requestAnimationFrame(flutter);
  }

  function bendFlap(strips, angle, dir, loose) {
    const bend = 44 * Math.sin(rad(angle)) + loose, step = bend / (STRIPS - 1);
    let before = 0, last = 0;
    strips.forEach((s, i) => {
      const set = 13 * Math.exp(-i * .75) * Math.max(0, 1 - angle / 120);              // the crease remembers being folded
      const a = Math.max(1, Math.min(180, angle + set - bend / 2 + i * step));     // never through the table or the page
      put(s, 'transform', `rotateX(${dir * (a - before)}deg)`);
const dark = .24 * Math.sin(rad(a)), [near, far] = s.shades[a > 90 ? 1 : 0];      // shade only the side that shows
      put(near, 'opacity', (i ? last : dark).toFixed(2)); put(far, 'opacity', dark.toFixed(2)); last = dark;
      before = a;
    });
  }

  function render() {
    put(env, 'visibility', v.envY > 1490 ? 'hidden' : 'visible'); put(envShadow, 'visibility', v.envY > 1490 ? 'hidden' : 'visible');   // fully put away
    env.classList.toggle('shut', v.flap < 8);                  // nothing inside shows while it is closed
    const air = Math.abs(Math.sin(rad(v.turn))) * 290 + Math.abs(v.envR) * 5 + v.up * 130;      // lifted off the table mid-turn
    put(env, 'transform', `translate3d(${v.envX}px,${v.envY}px,${air}px) rotate(${v.envR}deg) rotateX(${v.tx}deg) rotateY(${v.turn + v.ty}deg)`);
    put(envShadow, 'transform', `translate3d(${v.envX}px,${v.envY + air * .16}px,-20px) rotate(${v.envR}deg) scaleX(${Math.max(.05, Math.abs(Math.cos(rad(v.turn))))})`);
    envShadow.classList.toggle('aloft', v.up > .2);
    put(flap, 'transform', `translateZ(${14 - 15 * Math.min(1, v.flap / 180)}px) rotateX(${v.flap}deg)`);
    put(letter, 'transform', `translate3d(${v.x}px,${v.y}px,${v.z}px) rotate(${v.r}deg)`);
    put(topP, 'transform', `translateZ(${3 * v.top / 180}px)`);
    put(botP, 'transform', `translateZ(${1.5 * v.bot / 180}px)`);
    bendFlap(topStrips, v.top, -1, spring.top.x);
    bendFlap(botStrips, v.bot, 1, spring.bot.x);
    if (!springing && !calm && (v.top !== spring.top.last || v.bot !== spring.bot.last)) {
      springing = true; clock = performance.now(); requestAnimationFrame(flutter);
    }
    if (slices.length) drawPeel();
    if (glows.length) drawGlow();
    for (const { k, el, turns } of THINGS) {
      const air = turns ? Math.abs(Math.sin(rad(v[k + 'f']))) * 110 : 0;
      put(el, 'transform', `translate3d(${v[k + 'x']}px,${v[k + 'y']}px,${v[k + 'z'] + air}px) rotate(${v[k + 'r']}deg)` + (turns ? ` rotateY(${v[k + 'f']}deg)` : ''));
    }
    const reach = a => Math.max(0, P * Math.cos(rad(a)));
    put(shadow, 'top', 3 - reach(v.top) + 'px');
    put(shadow, 'bottom', 3 - reach(v.bot) + 'px');
    put(shadow, 'transform', `translate3d(0,${Math.max(0, v.z - 5) * .3}px,-1px)`);
  }

  function tween(to, ms, ease = t => 1 - (1 - t) ** 3, lag) {          // lag(key): the share of the time it waits first
    const from = {}; for (const k in to) from[k] = v[k];
    if (calm) ms = Math.min(ms, 1);
    return new Promise(done => {
      const t0 = performance.now();
      (function step(now) {
        const t = Math.min(1, Math.max(0, (now - t0) / ms)), e = ease(t);
        for (const k in to) {
          const w = lag ? lag(k) : 0;
          v[k] = from[k] + (to[k] - from[k]) * (w ? ease(Math.max(0, (t - w) / (1 - w))) : e);
        }
        render();
        t < 1 ? requestAnimationFrame(step) : done();
      })(t0);
    });
  }
  const back = t => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2;                    // a little past, then settle
  const flop = t => t < .5 ? (t / .5) ** 2 : 1 - .03 * Math.sin(Math.PI * (t - .5) / .5); // falls open, flutters, rests
  const wait = ms => new Promise(r => setTimeout(r, calm ? 0 : ms));
  const inOut = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

  function camera() {
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight, room = H - 64;
    let cy = 0, sw = 620, sh = 480, height = H, lift = -24;
    if (state === 'open') { cy = 150; sh = 760; }
    if (state === 'out') { sw = 570; sh = P * 2 + 60; }
    if (state === 'half') { sw = 570; sh = P * 2 + 60; cy = P / 2; }
    scale = Math.min(W / sw, room / sh, 1.25);
    if (state === 'read') {
      const size = full => { const fit = Math.min(W / 560, H / full, 1.25); return fit >= .9 ? fit : Math.min(W / 560, 1); };
      let full = P * 3 + 120, extra = 0;
      scale = size(full);
      beside = W / 2 / scale >= 480;          // room on the table next to the letter?
      if (THINGS.length && !beside) {           // air above for the buttons, table below for what was tucked inside
        extra = Math.max(...THINGS.map(t => t.under[1] + (t.turns ? 130 : t.k === 'n' ? 90 : 110))) + 90;
        full += extra; cy = 80 - extra / 2; scale = size(full);
      }
      height = Math.max(H - 90, full * scale);
      lift = 0;
      view = { w: W / 2 / scale - 50, top: -height / 2 / scale - cy + 60, bottom: height / 2 / scale - cy - 60 };
      if (placed) { Object.assign(v, home()); render(); }
      else if (THINGS.length && !busy) {                     // she has moved things: just keep them on the table
        for (const { k } of THINGS) { v[k + 'x'] = clamp(v[k + 'x'], -view.w, view.w); v[k + 'y'] = clamp(v[k + 'y'], view.top, view.bottom); }
        render();
      }
    }
    stage.style.height = height + 'px';
    scene.style.transform = `translateY(${cy * scale + lift}px) scale3d(${scale},${scale},${scale})`;
  }

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  // Where everything comes to rest: around the letter, or below it on a narrow screen.
  const home = () => Object.assign({}, ...THINGS.map(t => {
    const [x, y, r] = beside ? t.by() : [t.under[0], 1.5 * P + t.under[1], t.under[2]];
    return { [t.k + 'x']: x, [t.k + 'y']: y, [t.k + 'r']: r };
  }));

  function go(next) {
    state = next;
    document.body.classList.toggle('reading', next === 'read');
    document.documentElement.classList.toggle('scrolls', next === 'read');
    document.body.classList.toggle('back-up', next === 'back');
    hint.textContent = next === 'back' && locked() ? sealedHint() : HINTS[next];
    hint.classList.remove('off');
    plain.hidden = next !== 'read';
    camera();
  }

  /* ---------- steps ---------- */
  const toTop = () => { scrollTo({ top: 0, left: 0, behavior: 'instant' }); document.body.scrollTop = stage.scrollTop = 0; };
  async function act(fn) {
    if (busy) return;
    busy = true; hint.classList.add('off');
    await fn();
    busy = false;
  }
  const turn = () => act(async () => {
    Sound.whoosh();
    await tween({ turn: 0 }, 1050, inOut);
    Sound.land(); go('back');
  });

  const PARK = { kx: 172, ky: 120, kz: 0, kr: 16, curl: 0 };      // she sticks it on the corner of the envelope
  async function sealOff() {                                      // the last of the adhesive lets go
    Sound.peel?.(0); Sound.pop ? Sound.pop() : Sound.crack();
    navigator.userActivation?.hasBeenActive && navigator.vibrate?.(14);
    v.peel = 1;
  }
  function wear() {                                               // an opened envelope never looks new again
    used = true; env.classList.add('used');
    BAKED ? $('#seal').style.transform = `rotate(${SKEW}deg)` : $('#seal').setAttribute('transform', `rotate(${SKEW} 280 196)`);
  }
  async function openFlap() {
    document.body.classList.remove('back-up');
    wear();
    await tween({ ...PARK, kz: 14, flap: 6 }, 480, inOut);       // nothing holds the flap now, so it springs up
    await tween({ kz: 0 }, 130, t => t * t);
    Sound.land();
    letter.style.visibility = 'visible';
    await wait(160);
    state = 'open'; camera();
    Sound.crinkle(1, .1); Sound.whoosh(); Sound.startMusic();
    await tween({ flap: 180 }, 1150, t => back(inOut(t)));
    Sound.crinkle(.3, .07);
    await tween({ y: restY - 26 }, 600, back);
    go('open');
  }
  async function finishPeel() {
    Sound.peel?.(9);
    await tween({ peel: 1 }, 750 * (1 - v.peel) + 80, t => t * t * (3 - 2 * t));
    await sealOff();
    await tween({ kz: 55, kx: v.kx - Math.cos(rad(edgeAt)) * 26, ky: v.ky - Math.sin(rad(edgeAt)) * 26, curl: .07, kr: -6 }, 320);
  }
  const breakSeal = () => locked() ? peek() : act(async () => {
    aim.x = aim.y = 0;
    env.classList.add('peeling');
    await tween({ tx: 0, ty: 0 }, 120);
    await finishPeel();
    await openFlap();
  });
  // With a keyboard: pick it up, shake it twice, hold it to the light, put it down.
  const peek = () => act(async () => {
    let on = true;
    (function inside() { if (on) { rattle(); requestAnimationFrame(inside); } })();
    await tween({ envY: -90, up: 1 }, 420, inOut);
    for (const x of [70, -70, 60, -40]) await tween({ envX: x }, 130, inOut);
    await tween({ envX: 0, envY: -130, envR: 0, glow: 1 }, 600, inOut);
    await wait(2200);
    on = false; Sound.slide(0);
    await tween({ envX: 0, envY: 0, envR: 0, up: 0, glow: 0 }, 520, inOut);
    Sound.land(); hint.classList.remove('off');
  });
  // Lift one edge for a moment to show that it peels.
  async function tease(at) {
    if (busy || grip || flip || state !== 'back') return;
    if (at !== undefined) edgeAt = at;
    env.classList.add('peeling');
    await tween({ peel: locked() ? .14 : .3 }, 260);
    if (!grip && state === 'back' && !busy) await tween({ peel: 0 }, 420, back);
    if (!grip && state === 'back' && !busy) env.classList.remove('peeling');
  }

  let grip = null;
  env.addEventListener('pointerdown', e => {
    if (busy || grip || e.button || state !== 'back') return;
    const r = (env.classList.contains('peeling') ? $('#peelShadow') : $('#seal')).getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, reach = Math.max(34, 62 * scale);
    if (Math.hypot(e.clientX - cx, e.clientY - cy) > reach) return;
    e.preventDefault();
    env.setPointerCapture(e.pointerId);
    env.classList.add('peeling'); document.body.classList.add('peel-held');
    aim.x = aim.y = 0;
    const g = grip = { id: e.pointerId, px: e.clientX, py: e.clientY, dx: 0, dy: 0, from: v.peel, moved: false, off: false };
    const gx = e.clientX - cx, gy = e.clientY - cy;
    g.centre = Math.hypot(gx, gy) < 13 * scale;                 // held in the middle: the pull decides the edge
    if (v.peel < .04 && !g.centre) edgeAt = Math.atan2(gy, gx) * 180 / Math.PI;
    g.start = edgeAt;
    g.reach = () => {                                           // pulling back over the seal peels it best
      const d = Math.max(0, Math.hypot(g.dx, g.dy) - 4); if (!d) return g.from;
      const over = -(g.dx * Math.cos(rad(g.start)) + g.dy * Math.sin(rad(g.start))) / Math.hypot(g.dx, g.dy);
      return Math.min(1, g.from + Math.pow(d * (.78 + .22 * over) / (used ? 68 : 100), 1.12));      // old adhesive gives way sooner
    };
    (function pull() {
      if (grip !== g) return;
      v.tx *= .8; v.ty *= .8;
      const dist = Math.hypot(g.dx, g.dy), old = v.peel;
      if (!g.off) {
        if (dist > 8) {
          const behind = Math.atan2(-g.dy, -g.dx) * 180 / Math.PI;       // the edge trailing the hand
          if (g.centre) { g.centre = false; if (v.peel < .04) edgeAt = g.start = behind; }
          const swing = Math.max(-55, Math.min(55, turnBy(g.start, behind)));
          if (Math.abs(turnBy(g.start, behind)) < 110) edgeAt += turnBy(edgeAt, g.start + swing) * .07;
        }
        let want = g.reach();
        if (locked()) {                                         // it will not give: the whole envelope comes along instead
          want = .15 * (1 - Math.exp(-want * 4));
          v.envX += (clamp(g.dx * .1, -22, 22) - v.envX) * .2; v.envY += (clamp(g.dy * .1, -22, 22) - v.envY) * .2;
        }
        v.peel += (want - v.peel) * .4;                        // the adhesive resists a little
        v.kr = (used ? SKEW : 0) + Math.max(-7, Math.min(7, g.dx * .06)) * v.peel;
        Sound.peel?.(Math.abs(v.peel - old) * 320);
        if (v.peel > .97) { g.off = true; g.x0 = g.dx; g.y0 = g.dy; sealOff(); hint.classList.add('off'); }
      } else {
        const ox = v.kx;
        v.kx += (g.dx - g.x0 - v.kx) * .3; v.ky += (g.dy - g.y0 - 14 - v.ky) * .3;
        v.kz += (62 - v.kz) * .16; v.curl += (.07 - v.curl) * .14;
        v.kr += (Math.max(-16, Math.min(16, (v.kx - ox) * .9)) - v.kr) * .15;
      }
      render();
      requestAnimationFrame(pull);
    })();
  });
  env.addEventListener('pointermove', e => {
    if (!grip || e.pointerId !== grip.id) return;
    grip.dx = (e.clientX - grip.px) / scale; grip.dy = (e.clientY - grip.py) / scale;
    if (Math.hypot(grip.dx, grip.dy) > 6) grip.moved = true;
  });
  const letGo = e => {
    if (!grip || e.pointerId !== grip.id) return;
    const g = grip; grip = null;
    document.body.classList.remove('peel-held');
    Sound.peel?.(0);
    v.tx = v.ty = 0;
    if (g.off) return act(openFlap);
    if (!g.moved) return tease();
    const pulled = Math.max(v.peel, g.reach());
    if (e.type === 'pointerup' && pulled > .62 && !locked()) return act(async () => { await finishPeel(); await openFlap(); });
    act(async () => {                                           // not far enough: it sticks itself down again
      await tween({ peel: 0, kr: used ? SKEW : 0, envX: 0, envY: 0 }, 420, back);
      if (locked()) { hint.textContent = sealedHint(); Sound.land(); }
      env.classList.remove('peeling'); hint.classList.remove('off');
    });
  };
  env.addEventListener('pointerup', letGo);
  env.addEventListener('pointercancel', letGo);

  const settleOut = async () => {
    state = 'out'; camera();
    await tween({ x: 0, y: 0, r: 0, z: 30, top: LIFT }, 850, back);
    Sound.land(); go('out');
  };
  const leave = ms => tween({ envY: 1500, envR: 7 }, ms, t => t * t);
  const slipFree = () => act(async () => {
    Sound.slide(20);
    if (Math.abs(v.envY) < 40) {
      const out = tween({ y: Math.min(v.y, restY - FREE - 60) }, 550);
      out.then(() => Sound.slide(0));
      await wait(250); await Promise.all([out, leave(750)]);
    }
    Sound.slide(0);
    await settleOut();
  });
  const unfold = async (key, next) => {
    Sound.crinkle(.55, .18);
    const down = wait(380).then(Sound.land);
    await tween(next === 'half' ? { top: REST, bot: LIFT, r: 0 } : { [key]: REST + 2, r: 0 }, 800, flop);
    await down;
  };
  const openTop = () => act(async () => { state = 'half'; camera(); await unfold('top', 'half'); THINGS.forEach(t => { t.el.style.visibility = 'visible'; }); go('half'); });
  const openBottom = () => act(async () => { await unfold('bot', 'read'); toTop(); go('read'); plain.focus({ preventScroll: true });
    LIFT = 160;                              // next time the folds will spring up further
    if (!THINGS.length) return;
    hint.classList.add('off');               // nothing to click until it has all landed
    THINGS.forEach(t => { v[t.k + 'z'] = t.rest; });     // it slips off the page onto the table
    topmost = 64;
    await wait(350);
    Sound.slide(14);
    const order = THINGS.map(t => t.k);
    await tween(home(), 900 + 160 * order.length, back, k => order.indexOf(k[0]) * .07);
    Sound.slide(0); Sound.land();
    placed = true; hint.classList.remove('off');
  });
  const putBack = () => act(async () => {
    toTop(); state = 'out'; document.body.classList.remove('reading'); document.documentElement.classList.remove('scrolls'); plain.hidden = true; camera();
    Sound.stopMusic();
    if (THINGS.length) {
      placed = false;
      THINGS.forEach(t => { t.glide = 0; });
      const over = Object.fromEntries(THINGS.filter(t => v[t.k + 'f']).map(t => [t.k + 'f', 0]));
      if (Object.keys(over).length) { Sound.whoosh(.6); await tween(over, 450, inOut); }
      await tween(Object.assign({}, ...THINGS.map(t => t.hide)), 700, inOut);
      await tween(Object.fromEntries(THINGS.map(t => [t.k + 'z', t.low])), 120);
    }
    Sound.crinkle(.5, .14); await tween({ bot: 180 }, 650, inOut);
    Sound.crinkle(.5, .14); await tween({ top: 180 }, 650, inOut);
    THINGS.forEach(t => { t.el.style.visibility = 'hidden'; });
    state = 'open'; camera();
    await tween({ y: restY - FREE - 90 }, 500); v.z = 5;
    await tween({ envY: 0, envR: 0 }, 750);
    Sound.slide(16); await tween({ y: restY }, 650); Sound.slide(0);
    Sound.whoosh(); await tween({ flap: 7 }, 800, inOut); Sound.land();
    letter.style.visibility = 'hidden';
    v.curl = .07;
    await tween({ kx: 0, ky: 0, kz: 24, kr: SKEW }, 480, inOut);       // press the seal back down, not quite straight
    await tween({ kz: 0, peel: 0, curl: 1, flap: LOOSE }, 200); Sound.land();
    env.classList.remove('peeling');
    state = 'front'; camera();
    Sound.whoosh(); await tween({ turn: 180 }, 1000, inOut); Sound.land();
    go('front');
  });
  const STEP = { front: turn, back: breakSeal, open: slipFree, out: openTop, half: openBottom, read: putBack };
  // With a keyboard or screen reader the hint performs the step. With a mouse or finger she has to do it
  // herself: a click only makes the thing stir, to show where it gives.
  hint.addEventListener('click', e => { if (state === 'read' || e.detail === 0) STEP[state](); else stir(); });
  async function stir(side = 1) {
    if (busy || grip || drag || flip || held) return;
    if (state === 'back') return tease(60);
    const moves = {
      front: [{ turn: 180 + side * 13 }, { turn: 180 }], open: [{ y: Math.min(v.y, restY - 60) }, { y: Math.min(v.y, restY - 26) }],
      out: [{ top: LIFT - 26 }, { top: LIFT }], half: [{ bot: LIFT - 26 }, { bot: LIFT }]
    }[state];
    if (!moves) return;
    const was = state;
    await tween(moves[0], 220);
    if (state === was && !busy && !drag && !flip) tween(moves[1], 420, back);
  }

  /* ---------- turning the envelope by hand ---------- */
  let flip = null;
  const roll = p => Math.acos(1 - 2 * Math.max(0, Math.min(1, p))) * 180 / Math.PI;      // so the paper stays under the hand
  env.addEventListener('pointerdown', e => {
    if (busy || grip || flip || e.button || !['front', 'back'].includes(state)) return;
    e.preventDefault();
    env.setPointerCapture(e.pointerId);
    document.body.classList.add('peel-held');
    const r = env.getBoundingClientRect();
    const f = flip = { id: e.pointerId, px: e.clientX, py: e.clientY, dx: 0, dy: 0, p: 0, base: state === 'front' ? 180 : 0, side: e.clientX < r.left + r.width / 2 ? 1 : -1, moved: false };
    f.roof = Math.max(80, r.top / scale + 60); f.high = Math.min(160, f.roof);       // never out of sight
    aim.x = aim.y = 0;
    let last = v.turn;
    (function hand() {
      if (flip !== f) return;
      if (f.lift) {                                             // up off the table, wherever the hand goes
        v.turn += (f.base - v.turn) * .25; v.tx *= .85; v.ty *= .85;
        const was = v.envX;
        v.envX += (f.dx - v.envX) * .42; v.envY += (Math.max(-f.roof, f.dy) - v.envY) * .42;
        v.up += (1 - v.up) * .16;
        v.envR += (clamp((v.envX - was) * .22, -7, 7) - v.envR) * .2;
        v.glow += (clamp((-v.envY / f.high - .25) / .55, 0, 1) - v.glow) * .14;          // the light comes from above
        rattle(); render(); return requestAnimationFrame(hand);
      }
      const want = f.base + Math.sign(f.dx) * roll(f.p);
      v.turn += (want - v.turn) * .45;
      v.tx += (Math.max(-9, Math.min(9, -f.dy * .05)) - v.tx) * .15; v.ty *= .8;
      Sound.slide(Math.abs(v.turn - last) * .7); last = v.turn;
      render(); requestAnimationFrame(hand);
    })();
  });
  env.addEventListener('pointermove', e => {
    if (!flip || e.pointerId !== flip.id) return;
    flip.dx = (e.clientX - flip.px) / scale; flip.dy = (e.clientY - flip.py) / scale;
    flip.p = Math.max(0, Math.abs(flip.dx) - 5) / 430;
    if (flip.lift) return;
    const f = flip, now = performance.now();
    if (!f.moved && Math.hypot(f.dx, f.dy) > 8) { f.moved = true; f.lift = Math.abs(f.dy) > Math.abs(f.dx) * 1.2; f.far = f.dx; f.way = Math.sign(f.dx); f.turns = []; }
    if (f.moved && !f.lift) {                                   // quick changes of direction are a shake, not a turn
      if ((f.dx - f.far) * f.way > 0) f.far = f.dx;
      else if (Math.abs(f.dx - f.far) > 22) { f.way *= -1; f.far = f.dx; f.turns.push(now); }
      const t = f.turns; if (t.length > 1 && now - t[t.length - 2] < 700) f.lift = true;
    }
    if (f.lift) { hint.classList.add('off'); Sound.slide(0); Sound.crinkle(.2, .06); }
  });
  const endTurn = e => {
    if (!flip || e.pointerId !== flip.id) return;
    const f = flip, over = e.type === 'pointerup' && f.p > .42; flip = null;
    document.body.classList.remove('peel-held'); Sound.slide(0);
    if (!f.moved) return state === 'front' ? stir(f.side) : tween({ tx: 5 }, 160).then(() => { if (!busy && !grip && !flip) tween({ tx: 0 }, 360, back); });
    if (f.lift) return act(async () => {
      await tween({ envX: 0, envY: 0, envR: 0, up: 0, glow: 0, turn: f.base, tx: 0, ty: 0 }, 480, inOut);
      Sound.land(); hint.classList.remove('off');
    });
    act(async () => {
      if (over) {
        Sound.whoosh(.7);
        await tween({ turn: f.base + Math.sign(f.dx) * 180, tx: 0, ty: 0 }, 420 + 300 * (1 - f.p));
        v.turn = f.base ? 0 : 180; render();
        Sound.land(); go(f.base ? 'back' : 'front');
      } else { await tween({ turn: f.base, tx: 0, ty: 0 }, 380, back); Sound.land(); hint.classList.remove('off'); }
    });
  };
  env.addEventListener('pointerup', endTurn);
  env.addEventListener('pointercancel', endTurn);

  const soundBtn = $('#sound');
  soundBtn.addEventListener('click', () => {
    const on = Sound.toggle();
    soundBtn.textContent = on ? 'Sound on' : 'Sound off';
    soundBtn.setAttribute('aria-pressed', on);
  });

  const candle = $('#candle');
  function glow() {
    const r = candle.querySelector('svg').getBoundingClientRect();
    $('#dusk').style.setProperty('--cx', r.left + r.width / 2 + 'px');
    $('#dusk').style.setProperty('--cy', r.top + r.height / 2 + 'px');
  }
  candle.addEventListener('click', () => {
    const lit = candle.getAttribute('aria-pressed') !== 'true';
    glow(); Sound.strike(lit); Sound.room(lit);
    setTimeout(() => document.body.classList.toggle('night', candle.getAttribute('aria-pressed') === 'true'), lit ? 180 : 0);   // light follows the flare
    candle.querySelector('span').textContent = lit ? 'Blow it out' : 'Light the candle';
    candle.setAttribute('aria-pressed', lit);
  });
  addEventListener('resize', glow);
  addEventListener('scroll', glow, { passive: true });

  // Redraw the letter as one flat picture she can keep.
  const K = 2.5;
  function inkOn(g, colour, solid) {
    const page = master.cloneNode(true);
    page.style.cssText += ';position:fixed;top:0;left:0;visibility:hidden;filter:none';
    document.body.append(page);
    g.fillStyle = g.strokeStyle = colour; g.lineWidth = 1.8; g.lineCap = 'round'; g.textBaseline = 'alphabetic';
    page.querySelectorAll('.w').forEach(w => {
      const css = getComputedStyle(w), m = new DOMMatrix(css.transform), W = w.offsetWidth, H = w.offsetHeight;
      g.save();
      g.font = css.fontSize + ' ' + css.fontFamily;
      g.globalAlpha = solid ? 1 : +w.style.opacity;
      g.translate(w.offsetLeft + W / 2, w.offsetTop + H / 2 + m.f); g.rotate(Math.atan2(m.b, m.a));
      const t = g.measureText(w.textContent);
      g.fillText(w.textContent, -W / 2, (t.fontBoundingBoxAscent - t.fontBoundingBoxDescent) / 2);
      if (w.tagName === 'S') { g.beginPath(); g.moveTo(-W / 2 - 3, 2); g.lineTo(W / 2 + 3, -3); g.moveTo(-W / 2 - 2, 2); g.lineTo(W / 2 + 3, 5); g.stroke(); }
      g.restore();
    });
    page.remove();
  }
  function sheet() {
    const c = document.createElement('canvas');
    c.width = 520 * K; c.height = Math.round(P * 3 * K);
    return c;
  }
  // The writing as one transparent picture, with the pen's wobble where the browser can draw it.
  function penned(colour, solid) {
    const raw = sheet(), g = raw.getContext('2d');
    g.scale(K, K); inkOn(g, colour, solid);
    const out = sheet(), h = out.getContext('2d');
    if (!('filter' in h)) return raw;
    h.filter = 'url(#ink)'; h.drawImage(raw, 0, 0);
    return out;
  }
  // Every slice of the letter shares that picture, which is far lighter to move than live text.
  async function bake() {
    if (BAKED) {
      letter.style.setProperty('--day', `url(${BAKED.img.day.src})`);
      letter.style.setProperty('--night', `url(${BAKED.img.night.src})`);
      return paste();
    }
    const url = c => new Promise((ok, no) => c.toBlob(b => b ? ok(URL.createObjectURL(b)) : no(), 'image/png'));
    const rest = () => new Promise(r => window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 200));
    const make = async (name, ...how) => {
      await rest();
      const u = await url(penned(...how)), i = new Image();
      i.src = u; await i.decode();
      letter.style.setProperty(name, `url(${u})`);
    };
    await make('--day', '#17254f');
    await make('--night', '#10162e', true);
    paste();
  }
  function paste() {
    letter.querySelectorAll('.writing').forEach(w => {
      const d = document.createElement('div');
      d.className = 'baked'; d.style.top = w.style.top; d.style.height = P * 3 + 'px';
      w.replaceWith(d);
    });
  }
  function picture() {
    const c = sheet(), g = c.getContext('2d');
    g.scale(K, K);
    g.fillStyle = '#f7f5ef'; g.fillRect(0, 0, 520, P * 3);
    [P, 2 * P].forEach(y => {
      const s = g.createLinearGradient(0, y - 12, 0, y + 10);
      s.addColorStop(0, '#2b3f4a00'); s.addColorStop(.5, '#2b3f4a26'); s.addColorStop(.52, '#ffffff'); s.addColorStop(1, '#ffffff00');
      g.fillStyle = s; g.fillRect(0, y - 12, 520, 22);
    });
    g.drawImage(BAKED ? BAKED.img.day.el : penned('#17254f'), 0, 0, 520, P * 3);
    return c;
  }
  $('#keep').addEventListener('click', () => picture().toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'letter.png'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }));

  // The closed envelope tips gently toward the mouse.
  const aim = { x: 0, y: 0 };
  let tipping = false;
  function tip() {
    if (busy || grip || flip || !['front', 'back'].includes(state)) return tipping = false;
    v.tx += (aim.y - v.tx) * .09; v.ty += (aim.x - v.ty) * .09;
    render();
    if (Math.abs(aim.y - v.tx) + Math.abs(aim.x - v.ty) < .02) return tipping = false;
    requestAnimationFrame(tip);
  }
  addEventListener('pointermove', e => {
    if (calm || e.pointerType !== 'mouse' || busy || grip || flip || !['front', 'back'].includes(state)) return;
    aim.x = (e.clientX / innerWidth - .5) * 12; aim.y = (.5 - e.clientY / innerHeight) * 10;
    if (!tipping) { tipping = true; tip(); }
  });

  setInterval(() => {
    if (state === 'back' && !busy && !grip) hint.textContent = locked() ? sealedHint() : HINTS.back;    // midnight may pass while she waits
    if (!calm && !locked()) tease(60);
  }, 5200);
  // If she hesitates, the letter peeks up a little to show it can be pulled.
  setInterval(async () => {
    if (calm || state !== 'open' || busy || drag || restY - v.y > 40) return;
    await tween({ y: restY - 44 }, 350);
    if (state === 'open' && !busy && !drag) tween({ y: restY - 26 }, 500, back);
  }, 4500);

  /* ---------- hands on the paper ---------- */
  // The paper trails the hand slightly, as if it has weight and drag.
  // It grips the envelope at first, so both come along a little; then it lets go and slides in small catches.
  const GRIP = 30;
  const give = p => p < GRIP ? p * .12 : 3.6 + (p - GRIP) * .84 + 9 * Math.sin((p - GRIP) / 21);
  const strain = p => p <= 0 ? 0 : p < GRIP ? p * .5 : 15 * Math.exp(-(p - GRIP) / 16);
  function follow() {
    if (!drag || state !== 'open') return;
    const d = drag, k = calm ? 1 : d.free ? .45 : .36, oldX = v.x, oldY = v.y;
    const pull = -d.dy;
    if (!d.free) {
      if (pull > GRIP && !d.slipped) { d.slipped = true; Sound.crinkle(.3, .13); }
      v.envY += (-strain(pull) - v.envY) * (d.slipped ? .4 : .3);
      v.envR += (-d.side * strain(pull) * .09 - v.envR) * .3;
    }
    v.y += ((d.free ? d.y + d.dy : Math.min(restY, d.y - (pull > 0 ? give(pull) + strain(pull) : pull))) - v.y) * k;
    const slack = d.free ? 1 : Math.min(1, Math.max(0, restY - v.y) / FREE) * .12;
    v.x += (d.x + d.dx * slack - v.x) * k;
    const lean = Math.max(-9, Math.min(9, (d.free ? (v.x - oldX) * .5 : 0) - d.side * Math.max(0, restY - v.y) / FREE * 2.5));
    v.r += (lean - v.r) * .14;
    Sound.slide(d.free ? 0 : Math.abs(v.y - oldY));
    if (!d.free && restY - v.y >= FREE) {
      d.free = true; d.x = v.x - d.dx;
      hint.classList.add('off');
      Sound.crinkle(.35, .12);
      d.gone = leave(850);
    }
    if (d.free && v.envY > 350) v.z += (70 - v.z) * .1;
    render();
    requestAnimationFrame(follow);
  }

  letter.addEventListener('pointerdown', e => {
    if (busy || drag || e.button || !['open', 'out', 'half'].includes(state)) return;
    e.preventDefault();
    letter.setPointerCapture(e.pointerId);
    letter.classList.add('held');
    const r = midP.getBoundingClientRect();
    drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x: v.x, y: v.y, dx: 0, dy: 0, moved: false, free: false, side: (e.clientX - r.left) / r.width - .5 };
    if (state === 'open') follow();
  });

  letter.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = (e.clientX - drag.px) / scale, dy = (e.clientY - drag.py) / scale;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    if (state === 'open') {
      drag.dx = dx; drag.dy = dy;
      return;
    } else {
      const up = state === 'out';
      const p = Math.max(0, Math.min(1, (up ? -dy : dy) / (P * 1.5)));
      Sound.slide(Math.abs(p - (drag.p || 0)) * 220);
      clearTimeout(drag.hush); drag.hush = setTimeout(() => Sound.slide(0), 60);
      drag.p = p;
      v.r = drag.side * (up ? 1 : -1) * 2.6 * Math.sin(Math.PI * Math.min(1, p));
      v[up ? 'top' : 'bot'] = Math.max(REST, LIFT - (LIFT / 180) * Math.acos(1 - 2 * p) * 180 / Math.PI);
    }
    render();
  });

  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    clearTimeout(d.hush); Sound.slide(0);
    letter.classList.remove('held');
    if (state === 'open') {
      if (d.free) act(async () => {
        await d.gone;
        await settleOut();
      });
      else if (restY - v.y > FREE * .7) slipFree();
      else if (v.envY || v.envR) tween({ envY: 0, envR: 0, r: 0 }, 260, back);
      if (!d.free && !d.moved) tween({ y: restY - 60 }, 200).then(() => { if (!drag && state === 'open' && !busy) tween({ y: restY - 26 }, 350); });
      return;
    }
    const up = state === 'out';
    if (!d.moved) return stir();
    if (e.type === 'pointerup' && d.p > .45) up ? openTop() : openBottom();
    else act(async () => { await tween({ [up ? 'top' : 'bot']: LIFT, r: 0 }, 350); hint.classList.remove('off'); });
  };
  letter.addEventListener('pointerup', drop);
  letter.addEventListener('pointercancel', drop);
  /* ---------- picking things up, turning them, letting them slide ---------- */
  function glide(t, vx, vy) {                        // speeds in letter units a second
    const k = t.k, id = t.glide = performance.now() + Math.random();
    const speed = Math.hypot(vx, vy), most = 2600;
    if (speed > most) { vx *= most / speed; vy *= most / speed; }
    if (calm || speed < 60) vx = vy = 0;
    let spin = clamp(vx * .05, -70, 70), last = performance.now(), down = false;
    const rest = topmost = topmost > 90 ? 70 : topmost + .5;
    (function slip(now) {
      if (t.glide !== id) return;
      const dt = Math.min(.04, Math.max(0, (now - last) / 1000)); last = now;
      v[k + 'z'] += (rest - v[k + 'z']) * Math.min(1, dt * 16);
      if (!down && v[k + 'z'] - rest < 8) { down = true; Sound.land(); }
      const slow = Math.exp(-dt * (down ? 5.2 : 1.5));           // wood slows it once it is down
      vx *= slow; vy *= slow; spin *= slow;
      v[k + 'x'] += vx * dt; v[k + 'y'] += vy * dt; v[k + 'r'] += spin * dt;
      const x = clamp(v[k + 'x'], -view.w, view.w), y = clamp(v[k + 'y'], view.top, view.bottom);
      if (x !== v[k + 'x']) { v[k + 'x'] = x; vx *= -.25; spin *= -.4; }        // never off the table
      if (y !== v[k + 'y']) { v[k + 'y'] = y; vy *= -.25; }
      const going = Math.hypot(vx, vy);
      if (!held) Sound.slide(down ? going * .012 : 0);
      render();
      if (going > 6 || v[k + 'z'] - rest > .2) requestAnimationFrame(slip);
      else { v[k + 'z'] = rest; render(); if (!held) Sound.slide(0); t.glide = 0; }
    })(last);
  }

  const handle = () => THINGS.forEach(t => {
    const { k, el, turns } = t, X = k + 'x', Y = k + 'y', Z = k + 'z', A = k + 'r', F = k + 'f';
    el.addEventListener('pointerdown', e => {
      if (busy || held || e.button || state !== 'read') return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add('held');
      t.glide = 0;                                   // caught mid-slide
      const b = el.getBoundingClientRect(), off = (e.clientX - b.left) / b.width - .5;
      const h = held = { t, edge: turns && Math.abs(off) > .27 ? Math.sign(off) : 0, base: v[F], p: 0, turning: false, id: e.pointerId, cx: e.clientX, cy: e.clientY + scrollY, x: v[X], y: v[Y], r: v[A], dx: 0, dy: 0, moved: false, trail: [] };
      (function carry() {
        if (held !== h) return;
        if (h.turning) {
          v[F] += (h.base + Math.sign(h.dx) * roll(h.p) - v[F]) * .3;
          v[Z] += (100 - v[Z]) * .2;
          render(); return requestAnimationFrame(carry);
        }
        const old = v[X];
        v[X] += (h.x + h.dx - v[X]) * .55; v[Y] += (h.y + h.dy - v[Y]) * .55;
        v[Z] += (115 - v[Z]) * .2;
        v[A] += (h.r + clamp((v[X] - old) * .7, -12, 12) - v[A]) * .15;
        render(); requestAnimationFrame(carry);
      })();
    });
    el.addEventListener('pointermove', e => {
      const h = held;
      if (!h || h.t !== t || e.pointerId !== h.id) return;
      h.dx = (e.clientX - h.cx) / scale; h.dy = (e.clientY + scrollY - h.cy) / scale;
      const now = performance.now();
      h.trail.push([now, h.dx, h.dy]);
      while (h.trail.length > 2 && now - h.trail[0][0] > 90) h.trail.shift();
      if (!h.moved && Math.hypot(h.dx, h.dy) > 6) {
        h.moved = true;                              // an edge pulled inward turns a photo; anything else carries it
        h.turning = !!h.edge && Math.sign(h.dx) === -h.edge && Math.abs(h.dx) > Math.abs(h.dy) * 1.2;
      }
      if (h.moved && !h.turning) placed = false;
      h.p = Math.max(0, Math.abs(h.dx) - 6) / 150;
    });
    const putDown = e => {
      const h = held;
      if (!h || h.t !== t || e.pointerId !== h.id) return;
      held = null;
      el.classList.remove('held');
      if (h.moved && !h.turning) {
        const a = h.trail[0], z = h.trail[h.trail.length - 1], dt = (z[0] - a[0]) / 1000;
        const live = e.type === 'pointerup' && dt > .008 && performance.now() - z[0] < 60;      // still moving as she let go?
        return glide(t, live ? (z[1] - a[1]) / dt : 0, live ? (z[2] - a[2]) / dt : 0);
      }
      if (k === 'n' && !h.moved && e.type === 'pointerup') { glide(t, 0, 0); return writeBack(); }
      act(async () => {
        if (h.turning) {
          const over = e.type === 'pointerup' && h.p > .42;
          if (over) Sound.whoosh(.6);
          await tween({ [F]: h.base + (over ? Math.sign(h.dx) * 180 : 0), [Z]: t.rest }, 420, over ? undefined : back);
          v[F] = ((v[F] % 360) + 360) % 360; render();
        } else if (turns) {                          // a click only lifts an edge, to show that it turns
          await tween({ [F]: h.base - (h.edge || 1) * 24, [Z]: t.rest, [X]: h.x, [Y]: h.y, [A]: h.r }, 220);
          await tween({ [F]: h.base }, 380, back);
        } else {
          await tween({ [A]: h.r + 4, [X]: h.x, [Y]: h.y }, 160);
          await tween({ [A]: h.r, [Z]: t.rest }, 320, back);
        }
        Sound.land();
        hint.classList.remove('off');
      });
    };
    el.addEventListener('pointerup', putDown);
    el.addEventListener('pointercancel', putDown);
  });

  /* ---------- writing back ---------- */
  const note = $('#note'), words = $('#words'), send = $('#send'), said = $('#said'), replyBtn = $('#reply');
  const to = (LETTER.replyTo || '').trim();
  const way = /^https?:/i.test(to) ? 'link' : /^[^\s@]+@[^\s@]+$/.test(to) ? 'mail' : /^[+\d][\d\s()-]{5,}$/.test(to) ? 'text' : 'copy';
  function onCard() {
    const p = $('#card p'), text = words.value.trim();
    if (p) { p.textContent = text || 'Write back'; p.classList.toggle('full', !!text); }
  }
  function writeBack() {
    said.textContent = '';
    send.textContent = way === 'copy' ? 'Copy my message' : 'Send it';
    note.showModal(); words.focus();
  }
  const copy = async text => {
    try { await navigator.clipboard.writeText(text); return true; }
    catch { words.focus(); words.select(); return document.execCommand('copy'); }
  };
  if (LETTER.reply) {
    try { words.value = localStorage.getItem('reply') || ''; } catch {}
    onCard();
    words.addEventListener('input', () => { try { localStorage.setItem('reply', words.value); } catch {} onCard(); });
    replyBtn.addEventListener('click', writeBack);
    $('#later').addEventListener('click', () => note.close());
    note.addEventListener('click', e => { if (e.target === note) note.close(); });
    send.addEventListener('click', async () => {
      const text = words.value.trim();
      if (!text) { said.textContent = 'Write something on the card first.'; return words.focus(); }
      if (way === 'mail') location.href = `mailto:${to}?subject=${encodeURIComponent('Re: your letter')}&body=${encodeURIComponent(text)}`;
      else if (way === 'text') location.href = `sms:${to.replace(/[^+\d]/g, '')}?&body=${encodeURIComponent(text)}`;
      else {
        const copied = copy(text), chat = way === 'link' ? open('', '_blank') : null;       // opened now, or the browser blocks it
        const ok = await copied;
        if (chat) { chat.opener = null; chat.location = to; }
        said.textContent = !ok ? 'Copying did not work. Select the words and copy them by hand.' : way === 'link' ? 'Copied. Paste it into the chat.' : 'Copied. Now paste it in a message to me.';
        return;
      }
      said.textContent = 'Your message is ready to send in the app that opened.';
    });
  } else replyBtn.remove();

  addEventListener('resize', () => { if (!drag) camera(); });

  window.inMotion = () => busy || drag || grip || flip || held;      // the snow waits while something moves

  Promise.race([
    document.fonts.load('24px "Nothing You Could Do"').catch(() => {}),
    new Promise(r => setTimeout(r, 2500))
  ]).then(async () => {
    if (BAKED) await Promise.all(Object.values(BAKED.img).map(i => { i.el = new Image(); i.el.src = i.src; return i.el.decode().catch(() => {}); }));
    Sound.warm();
    build(); handle(); if (BAKED) bake(); render(); go('front'); scene.getBoundingClientRect(); document.body.classList.add('ready');
    if (!BAKED) setTimeout(() => bake().catch(() => {}), calm ? 0 : 1400);      // once the envelope has landed

    if (calm) return;
    Object.assign(v, { envX: 620, envY: -980, envR: 38 }); render();       // an empty table, then it is slid across to her
    act(async () => {
      if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true }));
      await wait(800);
      await tween({ envX: -10, envY: 12, envR: -2.6 }, 1500, t => 1 - (1 - t) ** 3.4);
      await tween({ envX: 0, envY: 0, envR: 0 }, 520, inOut);               // and straightened up
      hint.classList.remove('off');
    });
  });
})();
