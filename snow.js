// Paint the SVG textures once into bitmaps, so folding and scrolling never re-run their filters.
(() => {
  const root = document.documentElement, css = getComputedStyle(root);
  const bake = async (name, w, h, type) => {
    if (window.BAKED) {                                     // already drawn in the published copy
      if (name !== '--sun') return;
      const img = new Image(); img.src = BAKED.sun; await img.decode(); return img;
    }
    const src = css.getPropertyValue(name).trim().replace(/^url\(["']?|["']?\)$/g, '');
    if (!src) return;
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, type, .9));
    if (!blob) return;
    const ready = new Image(); ready.src = URL.createObjectURL(blob); await ready.decode();
    root.style.setProperty(name, `url("${ready.src}")`);
    return ready;
  };
  const skip = () => {};                                    // the SVG itself stays in place if anything fails
  bake('--tooth', 680, 451, 'image/jpeg').catch(skip);
  bake('--wood', 792, 960, 'image/jpeg').catch(skip);
  const sun = bake('--sun', 500, 500, 'image/png').catch(skip);

  // Shadows of snow falling past the window, sliding across the patches of sun.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const K = 5, c = document.querySelector('#snow'), g = c.getContext('2d');
  let W, H, panes = null;
  const size = () => { W = c.width = Math.ceil(c.clientWidth / K); H = c.height = Math.ceil(c.clientHeight / K); };
  size(); addEventListener('resize', size);
  sun.then(img => { panes = img; });

  const dot = document.createElement('canvas'); dot.width = dot.height = 32;
  const d = dot.getContext('2d'), soft = d.createRadialGradient(16, 16, 0, 16, 16, 16);
  soft.addColorStop(0, 'rgba(70,88,98,1)'); soft.addColorStop(.45, 'rgba(70,88,98,.5)'); soft.addColorStop(1, 'rgba(70,88,98,0)');
  d.fillStyle = soft; d.fillRect(0, 0, 32, 32);

  // near = close to the glass: a smaller, crisper, quicker shadow
  const flakes = Array.from({ length: 80 }, () => { const near = Math.random(); return { x: Math.random(), y: Math.random(), near, r: 2.6 - near * 1.2, p: Math.random() * 7 }; });
  let last = performance.now();
  (function fall(now) {
    requestAnimationFrame(fall);
    if (now - last < 30 || window.inMotion?.()) return;      // slow shadows need no more than 30 pictures a second
    const dt = Math.min(60, Math.max(0, now - last)) / 1000; last = now;
    if (!panes || document.body.classList.contains('night')) return;
    g.globalCompositeOperation = 'source-over';
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    for (const f of flakes) {
      const vy = 17 + f.near * 15, vx = 4 + Math.sin(now / 900 + f.p) * 5;
      f.y += dt * vy / H; f.x += dt * vx / W;
      if (f.y > 1.03) { f.y = -.03; f.x = Math.random(); }
      if (f.x > 1.03) f.x = -.03;
      const a = Math.atan2(vy, vx), cos = Math.cos(a), sin = Math.sin(a);
      g.setTransform(cos, sin, -sin, cos, f.x * W, f.y * H);
      g.globalAlpha = .2 + f.near * .2;
      g.drawImage(dot, -f.r * 1.9, -f.r, f.r * 3.8, f.r * 2);
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-in';          // no sun, no shadow
    const w = Math.max(W, 900 / K);
    g.drawImage(panes, (W - w) / 2, 0, w, 1300 / K);
  })(last);
})();
