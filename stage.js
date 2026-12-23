// Puts the bridge, the convoy and the camera crew into the world.
import * as THREE from 'three';
import { createWorld, SUN, smooth } from './world.js';
import { Beam, deckPanel, joint, anchorBlock, makeTruck, Debris, tar, tarMap, line, slab } from './models.js';
import { createLens } from './post.js';
import { LEVEL, isAnchor } from './sim.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), V = (x, y, z) => new THREE.Vector3(x, y, z), rad = Math.PI / 180;
const FRONT = 3.2;
export const QUALITY = {
  high: { msaa: 4, ao: true, rays: true, dof: true, mirror: 0.5, ratio: 2, pixels: 3.2e6 },
  balanced: { msaa: 2, ao: false, rays: true, dof: true, mirror: 0.34, ratio: 1.6, pixels: 1.7e6 },
  fast: { msaa: 2, ao: false, rays: false, dof: false, mirror: 0, ratio: 1, pixels: 1.1e6 },
};

export async function createStage(canvas, { small, calm, step }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.5, 2500); camera.layers.enable(1);
  const world = await createWorld(renderer, scene, small, step), debris = new Debris(scene, world.puff), lens = createLens(renderer); lens.sun.copy(SUN);
  let level = small ? 'balanced' : 'high', scale = 1;

  // road on both cliffs
  for (const [from, to] of [[-260, -0.12], [32.12, 300]]) {
    const L = to - from, mat = tar.clone(); mat.map = tarMap.clone(); mat.map.repeat.set(L / 6, 1); mat.map.needsUpdate = true;
    const r = new THREE.Mesh(new THREE.BoxGeometry(L, 1.2, 6.4), mat); r.position.set((from + to) / 2, -0.4, 0); r.receiveShadow = true; scene.add(r);
    const ab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.3, 7.6), slab); ab.position.set(from < 0 ? -0.9 : 32.9, -1.22, 0); ab.castShadow = ab.receiveShadow = true; scene.add(ab);
    const dash = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.012, 0.15), line, 34), m = new THREE.Matrix4(); for (let i = 0; i < 34; i++) dash.setMatrixAt(i, m.makeTranslation(from < 0 ? -2 - i * 4 : 34 + i * 4, 0.206, 0)); dash.receiveShadow = true; dash.frustumCulled = false; scene.add(dash);
    for (const z of [2.82, -2.82]) { const e = new THREE.Mesh(new THREE.BoxGeometry(L, 0.012, 0.1), line); e.position.set((from + to) / 2, 0.206, z); e.receiveShadow = true; scene.add(e); }
  }
  for (const [x, y] of LEVEL.anchors) if (y !== 0) { const b = anchorBlock(y !== -8 ? 0 : x === 0 ? -1 : 1); b.position.set(x, y, 0); scene.add(b); }
  const bridge = new THREE.Group(); scene.add(bridge);
  let panels = [], beams = [], joints = [], trucks = [], sim = null, seen = 0;
  const fleet = {}; for (const t of LEVEL.trucks) { fleet[t.kind] = makeTruck(t.kind, world.puff); await step(1); }

  // One hidden piece of each material keeps its shader ready, so drawing never stutters.
  for (const m of ['timber', 'steel', 'cable']) { const b = new Beam(m, scene, 1); b.place(60, -60, 61, -60); b.sides.forEach((q) => (q.frustumCulled = false)); }
  const clearBridge = () => {
    beams.forEach((b) => b.dispose()); panels.forEach((p) => p.removeFromParent()); joints.forEach((j) => j.g.removeFromParent());
    trucks.forEach((t) => t.removeFromParent()); beams = []; panels = []; joints = []; trucks = []; debris.clear(); view.boom = null;
  };
  function setDesign(design, heat) {
    clearBridge(); sim = null;
    for (let x = 0; x < LEVEL.gap; x += 4) { const p = deckPanel(); p.position.set(x + 2, 0, 0); bridge.add(p); panels.push(p); }
    const done = new Set();
    for (const m of design) {
      const b = new Beam(m[4], bridge, Math.hypot(m[2] - m[0], m[3] - m[1])); b.place(m[0], m[1], m[2], m[3]); b.strain(heat?.get(m.join()) || 0); beams.push(b);
      for (const [x, y] of [[m[0], m[1]], [m[2], m[3]]]) {
        const k = x + ',' + y; if (done.has(k)) continue; done.add(k);
        const g = joint(y !== 0 && !isAnchor(x, y)); g.position.set(x, y, 0); bridge.add(g); joints.push({ g, x, y });
      }
    }
    renderer.shadowMap.needsUpdate = true;
  }

  function startRun(s) {
    sim = s; seen = 0;
    for (const j of joints) j.n = sim.nodes.find((n) => n.x0 === j.x && n.y0 === j.y);
    trucks = sim.trucks.map((t) => { const g = fleet[t.kind]; g.userData.roll = 0; g.userData.puff = 0; g.visible = true; scene.add(g); return g; });
    sync(0);
  }
  const RANK = { van: 0, box: 1, tanker: 2 };
  function sync(dt) {
    const N = sim.nodes, handled = [];
    for (; seen < sim.events.length; seen++) {
      const e = sim.events[seen]; handled.push(e);
      if (e.type === 'snap') {
        const r = sim.members[e.i], p = N[r.a], q = N[r.b]; debris.shake = Math.max(debris.shake, 0.3);
        if (e.i < sim.road) { const g = panels[e.i]; if (!g.userData.gone) { g.userData.gone = true; debris.throw(g, V(0, -1, 0), V((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 1.4)); } }
        else debris.snap(beams[e.i - sim.road], p.x, p.y, q.x, q.y, e.pull);
        // a joint with nothing left to join falls too
        for (const j of joints) if (!j.gone && j.y !== 0 && !isAnchor(j.x, j.y)) { const n = N.indexOf(j.n); if (!sim.members.some((k) => !k.broken && (k.a === n || k.b === n))) { j.gone = true; debris.throw(j.g, V((Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 2), V(Math.random() * 2, 0, (Math.random() - 0.5) * 3)); } }
        if (r.mat === 'timber' || r.mat === 'road') debris.dust(e.x, e.y, 14, [0.42, 0.29, 0.19]); else debris.sparks(e.x, e.y);
      }
      if (e.type === 'fall' && !view.focus) { view.focus = trucks[RANK[e.kind]]; view.from = null; }
      if (e.type === 'splash') { debris.splash(e.x, e.big); if (e.big && e.kind === 'tanker') view.boom = 0.22; }
      if (e.type === 'crash') { debris.dust(e.x, e.y, 36, [0.40, 0.25, 0.17]); debris.shake = Math.max(debris.shake, 0.6); }
    }
    if (view.boom != null && view.boom > 0) { view.boom -= dt; if (view.boom <= 0) { const t = sim.trucks[2]; debris.explode(t.x - 6, -24.5); handled.push({ type: 'boom' }); } }
    for (let i = 0; i < sim.members.length; i++) {
      const r = sim.members[i], p = N[r.a], q = N[r.b]; if (r.broken) continue;
      if (i < sim.road) { const g = panels[i]; g.position.set((p.x + q.x) / 2, (p.y + q.y) / 2, 0); g.rotation.z = Math.atan2(q.y - p.y, q.x - p.x); }
      else { const b = beams[i - sim.road]; b.place(p.x, p.y, q.x, q.y); b.strain(r.ratio); }
    }
    for (const j of joints) if (j.n && !j.gone) j.g.position.set(j.n.x, j.n.y, 0);
    sim.trucks.forEach((t, i) => {
      const g = trucks[i], u = g.userData; if (sim.done && sim.won) t.x += 9 * dt;
      if (t.falling) u.roll += dt * 0.12;
      const bob = t.falling ? 0 : Math.sin(clock * 11 + i) * 0.008 + Math.sin(clock * 6.3 + i * 2) * 0.006;
      g.position.set(t.x, t.y + 0.21 + bob, 0); g.rotation.set(u.roll + (t.falling ? 0 : Math.sin(clock * 2.1 + i) * 0.004), 0, t.a);
      if (!t.rest) for (const w of u.wheels) w.userData.spin.rotation.z = t.x / (0.5 * w.scale.x) * w.userData.way;
      u.puff += dt; if (dt && !t.falling && u.puff > (small ? 0.09 : 0.05)) { u.puff = 0; for (const [a, b, c] of u.stacks) debris.exhaust(t.x + a, t.y + b, c, i > 0); if (t.x < -1 || t.x > 34) debris.emit(1, (r) => ({ x: t.x - 3 - r() * 4, y: 0.35, z: (r() < 0.5 ? 1 : -1) * (1 + r()), vx: 2, vy: 0.5 + r() * 0.6, vz: (r() - 0.5) * 2, g: 0.1, drag: 1.2, size: 0.7, grow: 1.5, a: 0.13, r: 0.55, gr: 0.36, b: 0.24, life: 1.6 })); }
    });
    return handled;
  }

  /* ---------- camera crew ---------- */
  const view = { mode: 'title', style: calm ? 'side' : 'film', w: 1, h: 1, top: 0, bottom: 0, left: 0, focus: null, from: null, boom: null, shot: '', cut: true, dy: 0, dp: 0, manual: false,
    pos: V(30, -14, 40), look: V(13, -1, 0), fov: 34, ox: 0, oy: 0, dof: 0 };
  const orbit = (yaw, pitch, dist, t) => V(t.x + Math.sin(yaw) * Math.cos(pitch) * dist, t.y + Math.sin(pitch) * dist, t.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  function direct() {
    const tall = view.h > view.w * 1.05, asp = view.w / view.h, t = sim ? sim.time : 0;
    // keep the same width in frame on a tall phone
    const F = (f) => (asp >= 1.5 ? f : clamp(2 * Math.atan(Math.tan(f * rad / 2) * 1.5 / Math.max(asp, 0.62)) / rad, f, 74));
    const g = { shot: view.mode, pos: V(0, 0, 0), look: V(14, -1.4, 0), fov: 30, ox: 0, oy: 0, dof: 0, k: 1.9 };
    if (view.mode === 'build') {
      const free = Math.max(120, view.h - view.top - view.bottom), s = Math.min(view.w / 42, free / 23.2); g.fov = tall ? 38 : 27;
      const d = view.h / (2 * s * Math.tan(g.fov * rad / 2)) + 3; g.pos = orbit(0, 0.035, d, g.look); g.oy = (view.bottom - view.top) / 2; g.k = 2.6; return g;
    }
    if (view.mode === 'title') {
      const a = calm ? 0 : clock * 0.045; g.pos.set(31 + Math.sin(a) * 6, -17.5 + Math.sin(a * 0.7) * 2.5, 36 + Math.cos(a) * 5); g.look.set(15, -1.5, 0); g.fov = F(40); g.dof = 0.35;
      g.ox = tall ? 0 : -view.w * 0.13; g.oy = tall ? view.h * 0.13 : 0; return g;
    }
    if (view.style === 'side' || view.manual) {
      g.shot = 'side'; g.look.set(15.5, -1.5, 0); g.fov = tall ? 50 : 36; const hf = 2 * Math.atan(Math.tan(g.fov * rad / 2) * asp);
      if (view.focus) g.look.set(clamp(view.focus.position.x - 2, 4, 28), clamp(view.focus.position.y * 0.62, -17, 0), 0);
      g.pos = orbit((view.manual ? 0.4 : 0.22) + view.dy, 0.10 + view.dp, clamp(20.5 / Math.tan(hf / 2), 36, 100) * (view.focus ? 0.85 : 1), g.look); return g;
    }
    if (view.focus) {
      const T = view.focus.position; if (!view.from) view.from = V(clamp(T.x + 13, 10, 25), clamp(T.y - 7, -12, -5), 27);
      g.shot = 'fall'; g.pos.copy(view.from); g.look.set(clamp(T.x - 2, 3, 29), clamp(T.y, -25, 2), 0); g.fov = F(44); g.dof = 0.4; g.k = 4.5;
      if (view.mode === 'result') { const a = clock * 0.05; g.k = 0.6; g.pos.set(22 + Math.sin(a) * 5, -13, 34); g.look.set(13, -9, 0); g.ox = tall ? 0 : -view.w * 0.15; g.oy = tall ? view.h * 0.2 : 0; }
      return g;
    }
    if (view.mode === 'result') { const a = clock * 0.05; g.shot = 'hero'; g.look.set(15, -2.5, 0); g.pos = orbit(0.62 + Math.sin(a) * 0.12, -0.05, tall ? 58 : 50, g.look); g.fov = F(38); g.ox = tall ? 0 : -view.w * 0.15; g.oy = tall ? view.h * 0.2 : 0; g.dof = 0.3; g.k = 0.8; return g; }
    const box = -30 + 9 * (t - 1.6), van = -10 + 9 * (t - 1.6);
    if (t < 2.7) { g.shot = 'gate'; g.pos.set(8.5 - t * 0.5, 1.55, 2.25); g.look.set(-16, 2.3, -1.0); g.fov = F(40); g.dof = 1.1; g.focus = Math.abs(8 - van); g.k = 6; }
    else if (t < 5.5) { const u = t - 2.7; g.shot = 'river'; g.pos.set(28.5 - u * 1.3, -20.2 + u * 0.6, 22); g.look.set(12 + u * 0.8, -1.5, 0); g.fov = F(46); g.dof = 0.35; g.k = 6; }
    else if (t < 8.3) { g.shot = 'track'; g.pos.set(box + 7.5, 1.4, 15.5); g.look.set(box - 1.5, 0.6, 0); g.fov = F(42); g.dof = 0.95; g.k = 7; }
    else { const u = clamp((t - 8.3) / 4.2, 0, 1); g.shot = 'wide'; g.look.set(15.5, -3, 0); g.pos = orbit(0.78 - u * 0.36, -0.03 + u * 0.05, tall ? 56 : 47, g.look); g.fov = F(40); g.dof = 0.28; g.k = 5; }
    return g;
  }
  const eye = V(0, 0, 0), aimAt = V(0, 0, 0);
  function aim(dt) {
    const g = direct(), jump = view.cut || (g.shot !== view.shot && view.mode === 'test'); view.cut = false; view.shot = g.shot;
    const k = jump ? 1 : 1 - Math.exp(-dt * g.k); view.pos.lerp(g.pos, k); view.look.lerp(g.look, k);
    for (const n of ['fov', 'ox', 'oy', 'dof']) view[n] += (g[n] - view[n]) * k;
    eye.copy(view.pos); aimAt.copy(view.look);
    if (!calm && view.mode !== 'build') { const s = 0.05, a = clock, q = debris.shake; aimAt.x += (Math.sin(a * 0.9) + Math.sin(a * 2.3) * 0.4) * s + (Math.random() - 0.5) * q; aimAt.y += (Math.sin(a * 1.1 + 2) + Math.sin(a * 2.9) * 0.3) * s + (Math.random() - 0.5) * q; eye.y += (Math.random() - 0.5) * q * 0.3; }
    place(view.w, view.h, view.ox, view.oy); lens.dof = view.dof; lens.focus = g.focus || eye.distanceTo(aimAt);
  }
  function place(w, h, ox, oy) {
    camera.position.copy(eye); camera.fov = view.fov; camera.aspect = w / h; camera.lookAt(aimAt);
    if (ox || oy) camera.setViewOffset(w, h, ox, oy, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  function size(w, h, ratio) {
    renderer.setPixelRatio(1); const W = Math.round(w * ratio), H = Math.round(h * ratio), q = QUALITY[level]; renderer.setSize(W, H, false); lens.quality = q; lens.setSize(W, H); world.reflections(q.mirror > 0, W * q.mirror, H * q.mirror); debris.points.material.uniforms.h.value = H / 2;
  }
  const fit = () => { const q = QUALITY[level], r = Math.min(devicePixelRatio || 1, q.ratio) * scale; size(view.w, view.h, Math.min(r, Math.sqrt(q.pixels / (view.w * view.h)))); };
  const resize = (w, h, top, bottom) => { const same = w === view.w && h === view.h; Object.assign(view, { w, h, top, bottom }); if (!same || !size.done) { size.done = true; fit(); } };

  const v = V(0, 0, 0), project = (x, y) => { v.set(x, y, FRONT).project(camera); return [(v.x + 1) / 2 * view.w, (1 - v.y) / 2 * view.h]; };
  let clock = 0, slow = 16, frames = 0;

  // Small pictures of the real models for the interface.
  function thumb(object, w, h, from, at, width) {
    const s = new THREE.Scene(); s.environment = scene.environment; s.environmentIntensity = 1.5; const L = new THREE.DirectionalLight(0xffe2c0, 3.4); L.position.set(4, 7, 9); s.add(L, object);
    const c = new THREE.OrthographicCamera(-width / 2, width / 2, width / 2 * h / w, -width / 2 * h / w, 0.1, 200); c.position.set(...from).add(V(...at)); c.lookAt(...at);
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.UnsignedByteType }), px = new Uint8Array(w * h * 4), old = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(s, c); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); renderer.setRenderTarget(null); rt.dispose(); renderer.shadowMap.enabled = old; s.remove(object);
    const k = document.createElement('canvas'); k.width = w; k.height = h; const x = k.getContext('2d'), im = x.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const a = ((h - 1 - y) * w + i) * 4, b = (y * w + i) * 4, al = px[a + 3] / 255; for (let q = 0; q < 3; q++) im.data[b + q] = al ? 255 * Math.pow(Math.min(1, px[a + q] / 255 / al), 1 / 2.2) : 0; im.data[b + 3] = px[a + 3]; }
    x.putImageData(im, 0, 0); return k.toDataURL();
  }
  const thumbs = {};
  for (const mat of ['timber', 'steel', 'cable']) { const g = new THREE.Group(), b = new Beam(mat, g, 4); b.place(-2, 0, 2, 0); b.sides[1].visible = false; b.sides[0].position.z = 0; if (mat === 'cable') b.sides[0].scale.set(4, 1.5, 1.5); thumbs[mat] = thumb(g, 300, 120, [3, 2.2, 5], [0, 0, 0], 3.5); }
  for (const t of LEVEL.trucks) { const L = { van: 5.8, box: 9, tanker: 14.6 }[t.kind]; fleet[t.kind].userData.glow.forEach((s) => (s.visible = false)); thumbs[t.kind] = thumb(fleet[t.kind], 420, 130, [2, 1.2, 12], [{ van: -1.75, box: -3.05, tanker: -5.5 }[t.kind], 1.9, 0], Math.max(L, 9.5) * 1.06); fleet[t.kind].userData.glow.forEach((s) => (s.visible = true)); }

  return {
    setDesign, startRun, resize, project, view, renderer, lens, thumbs, debris,
    mode(m, cut) { view.mode = m; if (cut) view.cut = true; if (m === 'build' || m === 'title') { view.focus = view.from = null; } if (m === 'test') { view.focus = view.from = null; view.manual = false; view.dy = view.dp = 0; view.cut = true; } renderer.shadowMap.needsUpdate = true; },
    settled: () => view.mode === 'build' && view.pos.distanceTo(direct().pos) < 1.6,
    orbit(dx, dy) { view.manual = true; view.dy = clamp(view.dy - dx * 0.005, -1.5, 0.75); view.dp = clamp(view.dp + dy * 0.004, -0.25, 0.55); },
    get level() { return level; }, setLevel(l) { level = l; scale = 1; frames = 0; slow = 16; fit(); renderer.shadowMap.needsUpdate = true; },
    // dt: real seconds. sdt: seconds of game time, slower during a collapse.
    update(dt, sdt) { clock += dt; const e = sim ? sync(sdt) : []; debris.update(sdt || dt); aim(dt); lens.hurt += ((view.focus ? 1 : 0) - lens.hurt) * Math.min(1, dt * 3); world.update(clock, eye.distanceTo(aimAt)); if (sim && view.mode !== 'build') renderer.shadowMap.needsUpdate = true; return e; },
    render() { lens.render(scene, camera, clock); },
    // Step down on machines that cannot keep up.
    pace(ms, auto) { if (!auto || ms > 250) return; frames++; slow = slow * 0.96 + ms * 0.04; if (frames > 80 && slow > 27) { frames = 0; slow = 16; if (scale > 0.8 && level !== 'fast') scale = 0.78; else if (level === 'high') { level = 'balanced'; scale = 1; } else if (level === 'balanced') { level = 'fast'; scale = 1; } else if (scale > 0.6) scale *= 0.85; fit(); } },
    photo(w, h) {
      const keep = { fov: view.fov }, e = eye.clone(), a = aimAt.clone(), f = lens.fade, d = lens.dof; view.fov = 40; aimAt.set(15.5, -3.2, 0); eye.copy(orbit(0.55, -0.02, 46, aimAt));
      if (view.focus) { aimAt.set(13, clamp(view.focus.position.y * 0.5, -10, -3), 0); eye.set(24, -8, 38); }
      size(w, h, 1); place(w, h, 0, 0); lens.fade = 1; lens.dof = 0.25; lens.focus = eye.distanceTo(aimAt); lens.render(scene, camera, clock);
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(canvas, 0, 0, w, h);
      view.fov = keep.fov; eye.copy(e); aimAt.copy(a); lens.fade = f; lens.dof = d; fit(); place(view.w, view.h, view.ox, view.oy); return c;
    },
  };
}
