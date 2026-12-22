/**
 * AERIS — interactions and 3D scroll story
 * - WebGL product model (Three.js) with scroll-driven choreography
 * - Scroll reveals, counters, sticky story, mode switcher, form
 */
let THREE = null;
async function loadThree() {
  if (THREE) return THREE;
  const urls = [
    './vendor/three.module.js',
    'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js',
    'https://unpkg.com/three@0.160.0/build/three.module.js',
    'https://esm.sh/three@0.160.0'
  ];
  for (const url of urls) {
    try {
      const mod = await import(/* @vite-ignore */ url);
      THREE = mod;
      return THREE;
    } catch (e) {
      console.warn('[Aeris] Three.js load failed for', url, e);
    }
  }
  return null;
}

/* -------------------------------------------
   Utilities
------------------------------------------- */
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const lerp = (a, b, t) => a + (b - a) * t;

const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isFinePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/* -------------------------------------------
   Header / nav
------------------------------------------- */
function initHeader() {
  const header = document.querySelector('[data-header]');
  const toggle = document.querySelector('[data-menu-toggle]');
  const nav = document.querySelector('[data-nav]');
  if (!header) return;

  const onScroll = () => {
    header.classList.toggle('scrolled', window.scrollY > 10);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      nav.classList.toggle('is-open', !open);
      document.body.classList.toggle('nav-open', !open);
    });

    // close on nav link click
    $$('.nav-link', nav).forEach((link) => {
      link.addEventListener('click', () => {
        toggle.setAttribute('aria-expanded', 'false');
        nav.classList.remove('is-open');
        document.body.classList.remove('nav-open');
      });
    });

    // close on outside click
    document.addEventListener('click', (e) => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      if (!open) return;
      if (header.contains(e.target)) return;
      toggle.setAttribute('aria-expanded', 'false');
      nav.classList.remove('is-open');
      document.body.classList.remove('nav-open');
    });

    // close on Escape
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (toggle.getAttribute('aria-expanded') !== 'true') return;
      toggle.setAttribute('aria-expanded', 'false');
      nav.classList.remove('is-open');
      document.body.classList.remove('nav-open');
      toggle.focus();
    });
  }
}

/* -------------------------------------------
   Reveal on scroll
------------------------------------------- */
function initReveal() {
  const items = $$('[data-reveal]');
  if (!items.length) return;

  const show = (el) => el.classList.add('is-visible');

  if (prefersReduced() || !('IntersectionObserver' in window)) {
    items.forEach(show);
    return;
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        show(entry.target);
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  items.forEach((el) => io.observe(el));

  const revealNow = () => {
    const vh = window.innerHeight || 800;
    items.forEach((el) => {
      if (el.classList.contains('is-visible')) return;
      const r = el.getBoundingClientRect();
      if (r.top < vh * 0.96 && r.bottom > -40) show(el);
    });
  };

  revealNow();
  requestAnimationFrame(revealNow);
  window.setTimeout(revealNow, 120);
  window.addEventListener('load', revealNow, { once: true });
}

/* -------------------------------------------
   Counters
------------------------------------------- */
function initCounters() {
  const counters = $$('[data-count]');
  if (!counters.length) return;

  const format = (value, decimals) => {
    if (decimals > 0) return value.toFixed(decimals);
    return Math.round(value).toString();
  };

  const animateCount = (el) => {
    const target = parseFloat(el.dataset.count || '0');
    const decimals = (el.dataset.count || '').includes('.') 
      ? (el.dataset.count.split('.')[1] || '').length 
      : 0;
    const duration = prefersReduced() ? 0 : 1400;
    if (duration === 0) {
      el.textContent = format(target, decimals);
      return;
    }
    const start = performance.now();
    const from = 0;
    const tick = (now) => {
      const t = clamp((now - start) / duration, 0, 1);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      const val = from + (target - from) * eased;
      el.textContent = format(t === 1 ? target : val, decimals);
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  if (prefersReduced() || !('IntersectionObserver' in window)) {
    counters.forEach(animateCount);
    return;
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        animateCount(entry.target);
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.4 });

  counters.forEach((el) => io.observe(el));
}

/* -------------------------------------------
   Scroll story (text + progress + visual states)
------------------------------------------- */
function initStory() {
  const section = $('.story');
  const pin = $('[data-story-pin]');
  const steps = $$('[data-story-step]');
  const progressFill = $('[data-story-progress]');
  const labels = $$('[data-progress-label]');
  const frame = $('.story-visual-frame');
  const caption = $('[data-story-caption]');

  if (!section || !steps.length) return { getProgress: () => 0 };

  const captions = [
    'Watching the room',
    'Filtering every breath',
    'Restoring calm'
  ];

  const frameStates = ['is-sensing', 'is-capturing', 'is-restoring'];

  let activeIndex = 0;

  const setActive = (index) => {
    if (index === activeIndex) return;
    const prev = activeIndex;
    activeIndex = index;

    steps.forEach((step, i) => {
      step.classList.toggle('is-active', i === index);
      step.classList.toggle('is-exit-up', i < index);
      if (i > index) step.classList.remove('is-exit-up');
    });

    labels.forEach((label, i) => {
      label.classList.toggle('is-active', i === index);
    });

    if (frame) {
      frameStates.forEach((cls, i) => frame.classList.toggle(cls, i === index));
    }
    if (caption) {
      caption.textContent = captions[index] || captions[0];
    }
  };

  // initialize
  steps.forEach((step, i) => {
    step.classList.toggle('is-active', i === 0);
  });
  labels.forEach((l, i) => l.classList.toggle('is-active', i === 0));
  if (frame) frame.classList.add('is-sensing');
  if (caption) caption.textContent = captions[0];

  function getProgress() {
    const rect = section.getBoundingClientRect();
    const vh = window.innerHeight;
    const total = rect.height - vh;
    if (total <= 0) return 0;
    const scrolled = -rect.top;
    return clamp(scrolled / total, 0, 1);
  }

  function update() {
    const p = getProgress();
    if (progressFill) {
      progressFill.style.transform = `scaleX(${p})`;
    }

    // divide progress into segments
    const seg = 1 / steps.length;
    const index = clamp(Math.floor(p / seg), 0, steps.length - 1);
    // small offset so the first step holds a moment
    const adjusted = p < 0.08 ? 0 : index;
    setActive(adjusted);

    // expose for 3D
    storyState.progress = p;
    storyState.activeIndex = adjusted;
  }

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();

  return { getProgress: () => storyState.progress, getActive: () => storyState.activeIndex };
}


/* -------------------------------------------
   Hero 3D product (interactive)
------------------------------------------- */
async function initHero3D() {
  // Replaced by the grassland hero scene (hero-scene.js). Kept as a no-op.
  return null;
}

const storyState = { progress: 0, activeIndex: 0, smoothProgress: 0 };
/* -------------------------------------------
   Static visual fallback (when WebGL is unavailable)
------------------------------------------- */
function showStoryFallback() {
  const frame = $('.story-visual-frame');
  const canvas = $('#aeris-canvas');
  if (!frame) return;
  if (canvas) canvas.style.display = 'none';
  frame.classList.add('is-sensing', 'show-fallback');
  if (frame.querySelector('.story-fallback-visual')) return;

  const source = document.querySelector('#hero-product .product-svg');
  const holder = document.createElement('div');
  holder.className = 'story-fallback-visual';
  holder.setAttribute('aria-hidden', 'true');
  if (source) {
    const clone = source.cloneNode(true);
    clone.removeAttribute('role');
    clone.setAttribute('aria-hidden', 'true');
    const ids = Array.from(clone.querySelectorAll('[id]')).map((el) => el.id);
    let markup = clone.outerHTML;
    ids.forEach((id) => { markup = markup.replace(new RegExp('\\b' + id + '\\b', 'g'), id + '-story'); });
    holder.innerHTML = markup;
  } else {
    holder.innerHTML = '<div class="story-fallback-note" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#5F635D;font-family:DM Sans,system-ui,sans-serif;font-size:14px;letter-spacing:.02em;padding:24px;text-align:center;">Aeris One &mdash; 3D view unavailable on this device.</div>';
  }
  frame.insertBefore(holder, frame.firstChild);
}

/* -------------------------------------------
   3D Product (Three.js)
------------------------------------------- */
async function initAeris3D() {
  const canvas = $('#aeris-canvas');
  const frame = $('.story-visual-frame');
  if (!canvas || !frame) return null;

  const THREE_NS = await loadThree();
  if (!THREE_NS) {
    console.warn('[Aeris] Three.js unavailable, using static fallback');
    showStoryFallback();
    return null;
  }
  const THREE = THREE_NS;

  const reduced = prefersReduced();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  // subtle fog for depth
  scene.fog = new THREE.FogExp2(0xe7ebe7, 0.035);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0.25, 7.2);
  camera.lookAt(0, 0, 0);

  // Lights
  const ambient = new THREE.AmbientLight(0xffffff, 0.72);
  scene.add(ambient);

  const key = new THREE.DirectionalLight(0xfff6ea, 1.25);
  key.position.set(3.5, 5, 4);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xd9e6f2, 0.65);
  fill.position.set(-4, 1.5, 3);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xbfd6c7, 0.9);
  rim.position.set(-2.5, 3, -4);
  scene.add(rim);

  const under = new THREE.PointLight(0xa9c7b5, 0.0, 10);
  under.position.set(0, -1.8, 1.2);
  scene.add(under);

  // Group
  const root = new THREE.Group();
  scene.add(root);
  root.position.y = -0.35;

  const materials = {
    shell: new THREE.MeshPhysicalMaterial({
      color: 0xe7e4dd,
      metalness: 0.18,
      roughness: 0.32,
      clearcoat: 0.55,
      clearcoatRoughness: 0.35,
      reflectivity: 0.5,
      envMapIntensity: 0.7
    }),
    shellInner: new THREE.MeshStandardMaterial({
      color: 0xd8d5ce,
      metalness: 0.1,
      roughness: 0.5,
      side: THREE.BackSide
    }),
    dark: new THREE.MeshStandardMaterial({
      color: 0x2a2d29,
      metalness: 0.25,
      roughness: 0.65
    }),
    vent: new THREE.MeshStandardMaterial({
      color: 0x3a3e3a,
      metalness: 0.35,
      roughness: 0.55
    }),
    accent: new THREE.MeshStandardMaterial({
      color: 0x93ad9c,
      metalness: 0.2,
      roughness: 0.4,
      emissive: 0x93ad9c,
      emissiveIntensity: 0.25
    }),
    filter1: new THREE.MeshStandardMaterial({ color: 0xf0eeea, metalness: 0.05, roughness: 0.75 }),
    filter2: new THREE.MeshStandardMaterial({ color: 0xdfe8e2, metalness: 0.05, roughness: 0.7 }),
    filter3: new THREE.MeshStandardMaterial({ color: 0xcfd7d1, metalness: 0.08, roughness: 0.6 }),
    base: new THREE.MeshStandardMaterial({ color: 0xc9c6bf, metalness: 0.15, roughness: 0.45 })
  };

  // Main body shell (lathe for nice profile)
  const profile = [];
  const h = 2.6;
  const rBottom = 0.82;
  const rTop = 0.72;
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = -h / 2 + t * h;
    // subtle barrel shape
    const bulge = Math.sin(t * Math.PI) * 0.08;
    const r = lerp(rBottom, rTop, t) + bulge;
    // round top/bottom edges
    let edge = 0;
    if (t < 0.08) edge = (0.08 - t) * 0.25;
    if (t > 0.92) edge = (t - 0.92) * 0.3;
    profile.push(new THREE.Vector2(Math.max(0.2, r - edge), y));
  }
  const shellGeo = new THREE.LatheGeometry(profile, 96);
  shellGeo.computeVertexNormals();
  const shell = new THREE.Mesh(shellGeo, materials.shell);
  shell.castShadow = false;
  shell.receiveShadow = false;
  root.add(shell);

  // inner cavity (darker)
  const innerGeo = new THREE.CylinderGeometry(0.62, 0.68, 1.85, 64, 1, true);
  const inner = new THREE.Mesh(innerGeo, materials.dark);
  inner.position.y = 0.05;
  root.add(inner);

  // vent slats (thin rings)
  const slats = new THREE.Group();
  const slatCount = 18;
  for (let i = 0; i < slatCount; i++) {
    const t = i / (slatCount - 1);
    const y = -0.75 + t * 1.5;
    const radius = 0.635 + Math.sin((t * 0.8 + 0.1) * Math.PI) * 0.04;
    const geo = new THREE.TorusGeometry(radius, 0.012, 8, 90);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x5a5e5a,
      metalness: 0.35,
      roughness: 0.5,
      transparent: true,
      opacity: 0.65
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    slats.add(ring);
  }
  root.add(slats);

  // top cap
  const capGeo = new THREE.CylinderGeometry(0.58, 0.72, 0.14, 64);
  const cap = new THREE.Mesh(capGeo, materials.shell);
  cap.position.y = h / 2 + 0.06;
  root.add(cap);

  const capTopGeo = new THREE.CylinderGeometry(0.46, 0.58, 0.06, 64);
  const capTop = new THREE.Mesh(capTopGeo, new THREE.MeshStandardMaterial({ color: 0xdedbd4, metalness: 0.15, roughness: 0.35 }));
  capTop.position.y = h / 2 + 0.15;
  root.add(capTop);

  // base
  const baseGeo = new THREE.CylinderGeometry(0.86, 0.92, 0.16, 64);
  const base = new THREE.Mesh(baseGeo, materials.base);
  base.position.y = -h / 2 - 0.08;
  root.add(base);

  const baseInnerGeo = new THREE.CylinderGeometry(0.78, 0.84, 0.06, 64);
  const baseInner = new THREE.Mesh(baseInnerGeo, new THREE.MeshStandardMaterial({ color: 0xbab7b0, metalness: 0.12, roughness: 0.5 }));
  baseInner.position.y = -h / 2 - 0.02;
  root.add(baseInner);

  // control ring
  const controlGeo = new THREE.TorusGeometry(0.16, 0.018, 16, 80);
  const control = new THREE.Mesh(controlGeo, new THREE.MeshStandardMaterial({ color: 0xaeb1ab, metalness: 0.5, roughness: 0.3 }));
  control.rotation.x = Math.PI / 2;
  control.position.set(0, -h / 2 + 0.42, 0.78);
  root.add(control);

  const controlDotGeo = new THREE.SphereGeometry(0.028, 20, 20);
  const controlDot = new THREE.Mesh(controlDotGeo, materials.accent);
  controlDot.position.set(0, -h / 2 + 0.42, 0.78);
  root.add(controlDot);

  // sensor glow ring (inside)
  const glowGeo = new THREE.TorusGeometry(0.58, 0.025, 16, 100);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xa9cbb6,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const glowRing = new THREE.Mesh(glowGeo, glowMat);
  glowRing.rotation.x = Math.PI / 2;
  glowRing.position.y = -0.25;
  root.add(glowRing);

  // Filter layers (for "capture" explosion)
  const filters = new THREE.Group();
  root.add(filters);

  function makeFilterLayer(radius, height, y, mat, detailColor) {
    const g = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 72, 1, true), mat);
    g.add(cyl);
    const top = new THREE.Mesh(new THREE.RingGeometry(radius - 0.08, radius, 72), new THREE.MeshStandardMaterial({ color: detailColor, metalness: 0.05, roughness: 0.7, side: THREE.DoubleSide }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = height / 2;
    g.add(top);
    const bot = top.clone();
    bot.position.y = -height / 2;
    g.add(bot);

    // inner honeycomb-ish rings
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(radius - 0.08 - i * 0.12, 0.008, 8, 70);
      const rMat = new THREE.MeshBasicMaterial({ color: detailColor, transparent: true, opacity: 0.35 });
      const rr = new THREE.Mesh(rGeo, rMat);
      rr.rotation.x = Math.PI / 2;
      rr.position.y = -height/2 + (i+1) * (height/4);
      g.add(rr);
    }
    g.position.y = y;
    g.userData.baseY = y;
    filters.add(g);
    return g;
  }

  const filterA = makeFilterLayer(0.58, 0.34, 0.58, materials.filter1, 0xdad8d2); // pre-filter
  const filterB = makeFilterLayer(0.56, 0.52, 0.0, materials.filter2, 0xd0ddd5);  // HEPA
  const filterC = makeFilterLayer(0.54, 0.34, -0.55, materials.filter3, 0xc5ccc7); // carbon

  // Tiny floating dust particles (instanced)
  const dustCount = 90;
  const dustGeo = new THREE.SphereGeometry(0.012, 8, 8);
  const dustMat = new THREE.MeshBasicMaterial({ color: 0xb8c9be, transparent: true, opacity: 0.0 });
  const dust = new THREE.InstancedMesh(dustGeo, dustMat, dustCount);
  const dustData = [];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dustCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const rr = 0.95 + Math.random() * 1.0;
    const y = (Math.random() - 0.5) * 2.8;
    dustData.push({
      a,
      r: rr,
      y,
      speed: 0.15 + Math.random() * 0.25,
      drift: (Math.random() - 0.5) * 0.2,
      phase: Math.random() * Math.PI * 2
    });
    dummy.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
    dummy.scale.setScalar(0.6 + Math.random() * 0.9);
    dummy.updateMatrix();
    dust.setMatrixAt(i, dummy.matrix);
  }
  dust.instanceMatrix.needsUpdate = true;
  scene.add(dust);

  // Ground shadow plane
  const shadowGeo = new THREE.CircleGeometry(1.25, 64);
  // custom radial via canvas texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d');
  const grad = sctx.createRadialGradient(64, 64, 10, 64, 64, 64);
  grad.addColorStop(0, 'rgba(30,32,29,0.22)');
  grad.addColorStop(0.55, 'rgba(30,32,29,0.10)');
  grad.addColorStop(1, 'rgba(30,32,29,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadow = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.85, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -h / 2 - 0.18;
  root.add(shadow);

  // sizing
  function resize() {
    const rect = frame.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const hpx = Math.max(1, Math.floor(rect.height));
    renderer.setSize(w, hpx, false);
    camera.aspect = w / hpx;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  // pointer parallax
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  function onPointerMove(e) {
    const rect = frame.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    pointer.tx = (x - 0.5) * 2;
    pointer.ty = (y - 0.5) * 2;
  }
  if (isFinePointer() && !reduced) {
    frame.addEventListener('pointermove', onPointerMove);
    frame.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; });
  }

  // visibility gate
  let visible = true;
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => { visible = entry.isIntersecting; });
  }, { threshold: 0.05 }) : null;
  if (io) io.observe(frame);

  // expose state
  const state = {
    progress: 0,
    activeIndex: 0,
    targetRotY: 0
  };

  let time = 0;
  let raf = 0;

  function render() {
    raf = requestAnimationFrame(render);
    if (!visible) return;

    const dt = 0.016;
    time += dt;

    // smooth story progress
    const targetP = storyState.progress;
    state.progress = reduced ? targetP : lerp(state.progress, targetP, 0.08);
    const p = state.progress;

    // pointer smoothing
    pointer.x = lerp(pointer.x, pointer.tx, 0.05);
    pointer.y = lerp(pointer.y, pointer.ty, 0.05);

    // base rotation + scroll choreography
    // phase 0 (0-0.33): sense - gentle rotate, upright
    // phase 1 (0.33-0.66): capture - rotate to show internals, explode filters
    // phase 2 (0.66-1): restore - settle, calm
    const p1 = clamp((p - 0.02) / 0.30, 0, 1); // sense progression
    const p2 = clamp((p - 0.34) / 0.28, 0, 1); // capture progression
    const p3 = clamp((p - 0.68) / 0.28, 0, 1); // restore progression

    // rotation
    const autoSpin = reduced ? 0 : time * 0.18;
    const scrollRot = p * Math.PI * 1.2;
    const senseWobble = Math.sin(p1 * Math.PI) * 0.18;
    const captureTurn = easeInOut(p2) * 0.85;
    const restoreReturn = easeInOut(p3) * -0.35;
    root.rotation.y = autoSpin + scrollRot * 0.35 + senseWobble + captureTurn + restoreReturn + pointer.x * 0.25;
    root.rotation.x = lerp(0.06, -0.02, p2) + pointer.y * -0.08;

    // float
    const floatY = reduced ? 0 : Math.sin(time * 0.9) * 0.03;
    root.position.y = -0.35 + floatY + lerp(0, 0.06, Math.sin(p * Math.PI));

    // camera subtle move
    camera.position.z = lerp(7.2, 6.7, p2) + lerp(0, 0.35, p3);
    camera.position.y = lerp(0.25, 0.35, p2) - lerp(0, 0.1, p3);
    camera.lookAt(0, 0.05, 0);

    // Filter explosion during capture
    const explode = easeOutBack(clamp((p2 - 0.1) / 0.75, 0, 1)) * (1 - easeInOut(clamp((p3 - 0.05) / 0.8, 0, 1)));
    const spread = 0.85;
    filterA.position.y = filterA.userData.baseY + explode * spread * 0.95;
    filterB.position.y = filterB.userData.baseY + explode * spread * 0.05;
    filterC.position.y = filterC.userData.baseY - explode * spread * 0.95;

    // rotate filters slightly when exploded
    filterA.rotation.y = explode * 0.35;
    filterB.rotation.y = -explode * 0.25;
    filterC.rotation.y = explode * 0.4;

    // shell openness cue: fade shell slightly during capture to reveal layers
    materials.shell.transparent = true;
    materials.shell.opacity = lerp(1, 0.28, explode);
    materials.shell.needsUpdate = true;
    slats.children.forEach((slat) => {
      slat.material.opacity = lerp(0.65, 0.12, explode);
    });
    cap.material.transparent = true;
    cap.material.opacity = lerp(1, 0.35, explode);
    capTop.material.transparent = true;
    capTop.material.opacity = lerp(1, 0.35, explode);

    // glow behavior per phase
    const senseGlow = easeOut(p1) * (1 - easeInOut(p2) * 0.7);
    const captureGlow = easeInOut(p2) * 0.9;
    const restoreGlow = lerp(captureGlow, 0.25, easeInOut(p3));
    const glow = Math.max(senseGlow * 0.8, restoreGlow);
    glowMat.opacity = 0.12 + glow * 0.7 + (reduced ? 0 : Math.sin(time * 1.8) * 0.06 * (0.3 + glow));
    glowRing.scale.setScalar(1 + glow * 0.08 + (reduced ? 0 : Math.sin(time * 1.2) * 0.01));
    under.intensity = glow * 1.8;

    // dust particles: more visible during capture, calm in restore
    const dustOpacity = clamp(0.05 + p1 * 0.35 + p2 * 0.45 - p3 * 0.55, 0, 0.75);
    dustMat.opacity = dustOpacity;
    if (!reduced) {
      for (let i = 0; i < dustCount; i++) {
        const d = dustData[i];
        // during capture, pull inward; during restore, drift outward/up
        const pull = easeInOut(p2) * (1 - easeInOut(p3));
        const settle = easeInOut(p3);
        d.a += dt * d.speed * (0.3 + pull * 1.2);
        const rTarget = d.r - pull * 0.45 + settle * 0.25;
        const yTarget = d.y + Math.sin(time * 0.6 + d.phase) * 0.05 + settle * (0.2 + (i % 5) * 0.02);
        const x = Math.cos(d.a) * rTarget;
        const z = Math.sin(d.a) * rTarget;
        dummy.position.set(x, yTarget, z);
        const s = (0.6 + (i % 4) * 0.15) * (1 - pull * 0.25);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        dust.setMatrixAt(i, dummy.matrix);
      }
      dust.instanceMatrix.needsUpdate = true;
    }

    renderer.render(scene, camera);
  }

  if (reduced) {
    // Render a few frames to settle, then stop
    let frames = 0;
    const tick = () => {
      renderOnce();
      frames++;
      if (frames < 3) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.addEventListener('scroll', () => { requestAnimationFrame(renderOnce); }, { passive: true });
  } else {
    render();
  }

  function renderOnce() {
    const targetP = storyState.progress;
    state.progress = targetP;
    const p = state.progress;
    root.rotation.y = p * Math.PI * 0.5;
    root.rotation.x = 0.06;
    const p2 = clamp((p - 0.34) / 0.28, 0, 1);
    const p3 = clamp((p - 0.68) / 0.28, 0, 1);
    const explode = easeOutBack(clamp((p2 - 0.1) / 0.75, 0, 1)) * (1 - easeInOut(clamp((p3 - 0.05) / 0.8, 0, 1)));
    filterA.position.y = filterA.userData.baseY + explode * 0.8;
    filterB.position.y = filterB.userData.baseY;
    filterC.position.y = filterC.userData.baseY - explode * 0.8;
    materials.shell.transparent = true;
    materials.shell.opacity = lerp(1, 0.28, explode);
    slats.children.forEach((slat) => { slat.material.opacity = lerp(0.65, 0.12, explode); });
    cap.material.transparent = true; cap.material.opacity = lerp(1, 0.35, explode);
    capTop.material.transparent = true; capTop.material.opacity = lerp(1, 0.35, explode);
    glowMat.opacity = 0.15 + (0.3 + explode * 0.5) * 0.5;
    dustMat.opacity = 0.1 + explode * 0.3;
    renderer.render(scene, camera);
  }

  function destroy() {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    if (io) io.disconnect();
    renderer.dispose();
  }

  return { destroy };
}

/* easing helpers */
function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function easeOut(t) {
  return 1 - Math.pow(1 - t, 3);
}
function easeOutBack(t) {
  const c1 = 1.2;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
/* -------------------------------------------
   Mode switcher (ritual section)
------------------------------------------- */
function initModeSwitcher() {
  const buttons = $$('[data-mode]');
  const titleEl = $('[data-mode-title]');
  const textEl = $('[data-mode-text]');
  const dialValue = $('[data-dial-value]');
  const dialScore = $('[data-dial-score]');
  const dialProgress = $('[data-dial-progress]');
  const pills = $$('[data-app-pill]');
  const noiseEl = $('[data-app-noise]');
  const filterEl = $('[data-app-filter]');

  if (!buttons.length) return;

  const modes = {
    auto: {
      title: 'Auto mode',
      text: 'Senses your air and adjusts in real time. The set-and-forget setting for everyday life.',
      dial: 'Excellent',
      score: '12',
      noise: '22 dB',
      filter: '98%',
      progress: 108, // dashoffset (lower = fuller)
      color: '#8FAF98'
    },
    sleep: {
      title: 'Sleep mode',
      text: 'Dims the light, lowers the sound, and keeps the air clean through the night.',
      dial: 'Calm',
      score: '9',
      noise: '18 dB',
      filter: '98%',
      progress: 80,
      color: '#A7BDB0'
    },
    boost: {
      title: 'Boost mode',
      text: 'A deeper clean when cooking, cleaning, or when the day brings more into the air.',
      dial: 'Clearing',
      score: '28',
      noise: '42 dB',
      filter: '98%',
      progress: 210,
      color: '#7E9A88'
    }
  };

  function applyMode(mode, focusBtn) {
    const data = modes[mode];
    if (!data) return;

    buttons.forEach((btn) => {
      const isActive = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-checked', String(isActive));
      btn.setAttribute('tabindex', isActive ? '0' : '-1');
    });

    pills.forEach((pill) => {
      pill.classList.toggle('is-active', pill.dataset.appPill === mode);
    });

    if (titleEl) titleEl.textContent = data.title;
    if (textEl) textEl.textContent = data.text;

    if (dialValue) {
      dialValue.classList.add('is-swapping');
      window.setTimeout(() => {
        dialValue.textContent = data.dial;
        dialValue.classList.remove('is-swapping');
      }, 120);
    }
    if (dialScore) dialScore.textContent = data.score;
    if (noiseEl) noiseEl.textContent = data.noise;
    if (filterEl) filterEl.textContent = data.filter;
    if (dialProgress) {
      dialProgress.style.strokeDashoffset = String(data.progress);
      dialProgress.style.stroke = data.color;
    }
  }

  buttons.forEach((btn, index) => {
    btn.addEventListener('click', () => applyMode(btn.dataset.mode, btn));
    btn.addEventListener('keydown', (e) => {
      let nextIndex = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIndex = (index + 1) % buttons.length;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIndex = (index - 1 + buttons.length) % buttons.length;
      if (nextIndex === null) return;
      e.preventDefault();
      const next = buttons[nextIndex];
      applyMode(next.dataset.mode);
      next.focus();
    });
  });

  // init
  applyMode('auto');
}

/* -------------------------------------------
   Reserve form
------------------------------------------- */
function initReserveForm() {
  const form = $('[data-reserve-form]');
  const note = $('[data-form-note]');
  const input = $('#email');
  if (!form || !input || !note) return;

  const defaultNote = note.textContent;

  const setNote = (msg, state) => {
    note.textContent = msg;
    note.classList.toggle('is-success', state === 'success');
    note.classList.toggle('is-error', state === 'error');
  };

  input.addEventListener('input', () => {
    input.classList.remove('has-error');
    if (note.classList.contains('is-error')) {
      setNote(defaultNote, null);
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = input.value.trim();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

    if (!value) {
      input.classList.add('has-error');
      setNote('Please enter your email address to reserve your Aeris.', 'error');
      input.focus();
      return;
    }

    if (!valid) {
      input.classList.add('has-error');
      setNote('That doesn\'t look like a valid email. Please check and try again.', 'error');
      input.focus();
      return;
    }

    input.classList.remove('has-error');
    setNote('You\'re on the list. We\'ll email you when early orders open.', 'success');
    form.reset();

    // soften the success note back after a while
    window.setTimeout(() => {
      if (note.classList.contains('is-success')) {
        setNote('Want to reserve another email? We\'ll keep you posted.', null);
      }
    }, 8000);
  });
}

/* -------------------------------------------
   Subtle hero parallax for atmosphere image
------------------------------------------- */
function initParallax() {
  const img = $('[data-parallax]');
  if (!img || prefersReduced()) return;

  let ticking = false;
  function update() {
    ticking = false;
    const rect = img.parentElement.getBoundingClientRect();
    const vh = window.innerHeight;
    if (rect.bottom < -100 || rect.top > vh + 100) return;
    const p = (rect.top + rect.height / 2 - vh / 2) / (vh / 2);
    const shift = clamp(p * -18, -24, 24);
    img.style.transform = `translateY(${shift}px)`;
  }

  window.addEventListener('scroll', () => {
    if (!ticking) {
      requestAnimationFrame(update);
      ticking = true;
    }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
}

/* -------------------------------------------
   Smooth anchor offset for fixed header
------------------------------------------- */
function initAnchorOffset() {
  // handle hash on load
  if (window.location.hash) {
    const target = document.querySelector(window.location.hash);
    if (target) {
      setTimeout(() => {
        const top = target.getBoundingClientRect().top + window.scrollY - 90;
        window.scrollTo({ top: Math.max(0, top), behavior: prefersReduced() ? 'auto' : 'smooth' });
      }, 60);
    }
  }
}

/* -------------------------------------------
   Init
------------------------------------------- */
function safe(name, fn) {
  try { return fn(); }
  catch (err) { console.warn('[Aeris] ' + name + ' failed:', err); }
}

function init() {
  document.documentElement.classList.add('reveal-ready');
  // Never leave the page blank if observers fail to fire.
  window.setTimeout(() => {
    const hidden = document.querySelectorAll('[data-reveal]:not(.is-visible)');
    const total = document.querySelectorAll('[data-reveal]').length;
    if (total > 0 && hidden.length === total) {
      document.documentElement.classList.add('reveal-fallback');
    }
  }, 900);
  safe('header', initHeader);
  safe('reveal', initReveal);
  safe('counters', initCounters);
  safe('story', initStory);
  safe('modes', initModeSwitcher);
  safe('form', initReserveForm);
  safe('parallax', initParallax);
  safe('anchor', initAnchorOffset);

  requestAnimationFrame(() => {
    Promise.resolve(initHero3D()).catch((err) => {
      console.warn('Hero 3D failed to initialize:', err);
      const wrap = $('#hero-product');
      if (wrap) wrap.classList.add('show-fallback');
    });

    Promise.resolve(initAeris3D()).catch((err) => {
      console.warn('Aeris 3D failed to initialize:', err);
      showStoryFallback();
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

