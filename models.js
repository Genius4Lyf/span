// Bridge parts, trucks and flying debris.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const std = (o) => new THREE.MeshStandardMaterial(o);
const shade = (m) => { m.castShadow = m.receiveShadow = true; return m; };
const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = shade(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)); m.position.set(x, y, z); return m; };

const canvasTex = (w, h, paint, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
const rnd = (i, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

// Join every still part that shares a material, so a detailed truck stays cheap to draw.
function bake(group, keep = []) {
  group.updateMatrixWorld(true); const inv = group.matrixWorld.clone().invert(), by = new Map(), gone = [];
  group.traverse((o) => { if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (keep.includes(p)) return; if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(o); gone.push(o); });
  for (const [mat, list] of by) {
    const parts = list.map((o) => { let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(inv.clone().multiply(o.matrixWorld)); for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); return g; });
    group.add(shade(new THREE.Mesh(mergeGeometries(parts), mat)));
  }
  gone.forEach((o) => o.removeFromParent()); return group;
}

/* ---------- beams: each geometry runs from 0 to 1 along x ---------- */
function iBeam() {
  const h = 0.25, w = 0.18, t = 0.05, s = new THREE.Shape();
  s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, -h + t); s.lineTo(t / 2, -h + t); s.lineTo(t / 2, h - t); s.lineTo(w, h - t); s.lineTo(w, h);
  s.lineTo(-w, h); s.lineTo(-w, h - t); s.lineTo(-t / 2, h - t); s.lineTo(-t / 2, -h + t); s.lineTo(-w, -h + t); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.rotateY(Math.PI / 2);
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), Math.abs(n.getY(i)) > 0.5 ? (p.getZ(i) + w) / (w * 2) : (p.getY(i) + h) / (h * 2));
  return g;
}
const GEO = {
  steel: iBeam(),
  timber: new THREE.BoxGeometry(1, 0.36, 0.32).translate(0.5, 0, 0),
  cable: new THREE.CylinderGeometry(0.09, 0.09, 1, 10).rotateZ(Math.PI / 2).translate(0.5, 0, 0),
};
const woodMap = canvasTex(512, 128, (x, w, h) => {
  x.fillStyle = '#a8713f'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { x.strokeStyle = `rgba(${50 + rnd(i) * 70},${26 + rnd(i, 1) * 34},12,${0.05 + rnd(i, 2) * 0.22})`; x.lineWidth = 0.5 + rnd(i, 3) * 2; const y = rnd(i, 4) * h; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + rnd(i, 5) * 8 - 4, w * 0.7, y - rnd(i, 6) * 8 + 4, w, y); x.stroke(); }
  for (let i = 0; i < 4; i++) { const X = rnd(i, 9) * w, Y = rnd(i, 10) * h; for (let r = 9; r > 1; r -= 2) { x.strokeStyle = 'rgba(52,26,10,.5)'; x.beginPath(); x.ellipse(X, Y, r * 1.8, r, 0, 0, 7); x.stroke(); } }
});
const paintedSteel = (rough) => canvasTex(512, 128, (x, w, h) => {
  x.fillStyle = rough ? '#707070' : '#2c7480'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i++) { x.fillStyle = rough ? `rgba(${rnd(i) > 0.5 ? '210,210,210' : '60,60,60'},.10)` : `rgba(${rnd(i) > 0.5 ? '120,190,195' : '8,36,44'},.07)`; x.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 4 + rnd(i, 3) * 60, 1 + rnd(i, 4) * 3); }
  for (let i = 0; i < 46; i++) { const X = rnd(i, 5) * w, Y = rnd(i, 6) > 0.5 ? rnd(i, 7) * 16 : h - rnd(i, 7) * 16; for (let k = 0; k < 9; k++) { x.fillStyle = rough ? 'rgba(235,235,235,.35)' : `rgba(${110 + rnd(k, i) * 50},${48 + rnd(k, i + 1) * 20},22,.5)`; x.beginPath(); x.arc(X + (rnd(k, i + 2) - 0.5) * 22, Y + (rnd(k, i + 3) - 0.5) * 10, 1 + rnd(k, i + 4) * 4, 0, 7); x.fill(); } }
  for (let X = 16; X < w; X += 32) for (const Y of [24, h - 24]) { x.fillStyle = rough ? 'rgba(40,40,40,.6)' : 'rgba(4,22,28,.65)'; x.beginPath(); x.arc(X + 1.5, Y + 2, 6, 0, 7); x.fill(); x.fillStyle = rough ? '#5a5a5a' : '#4d9ba6'; x.beginPath(); x.arc(X, Y, 4.6, 0, 7); x.fill(); }
}, !rough);
const steelMap = paintedSteel(false), steelRough = paintedSteel(true);
const cableMap = canvasTex(64, 64, (x) => { x.fillStyle = '#c9cfd3'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#4d555b'; x.lineWidth = 5; for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 40, 64); x.stroke(); } });
const repeat = (t, x) => { const c = t.clone(); c.repeat.set(x, 1); c.needsUpdate = true; return c; };
export function beamMaterial(mat, L = 4) {
  if (mat === 'steel') return std({ map: repeat(steelMap, L / 3.2), roughnessMap: repeat(steelRough, L / 3.2), roughness: 1, metalness: 0.35 });
  if (mat === 'timber') return std({ map: repeat(woodMap, L / 3.5), roughness: 0.82 });
  return std({ map: repeat(cableMap, L * 3), roughness: 0.32, metalness: 0.9 });
}

const HALF = 3; // the two sides of the bridge sit at z = -3 and z = 3
export class Beam {
  constructor(mat, parent, L) {
    this.mat = mat; this.material = beamMaterial(mat, L);
    this.group = new THREE.Group(); this.sides = [HALF, -HALF].map((z) => { const m = shade(new THREE.Mesh(GEO[mat], this.material)); m.position.z = z; this.group.add(m); return m; });
    parent.add(this.group);
  }
  place(x1, y1, x2, y2) {
    const L = Math.hypot(x2 - x1, y2 - y1); this.group.position.set(x1, y1, 0); this.group.rotation.z = Math.atan2(y2 - y1, x2 - x1);
    for (const s of this.sides) s.scale.x = L;
  }
  strain(r) {
    // calm until 45% of its strength, then orange, then glowing red
    const t = Math.min(1, Math.max(0, (r - 0.45) / 0.55));
    this.material.emissive.setRGB(1, 0.24 * (1 - t), 0.015); this.material.emissiveIntensity = t * t * 1.5 + t * 0.10;
  }
  dispose() { this.group.removeFromParent(); this.material.map?.dispose(); this.material.roughnessMap?.dispose(); this.material.dispose(); }
}

export const tarMap = canvasTex(512, 512, (x, w, h) => {
  x.fillStyle = '#3b3734'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { const v = 30 + rnd(i) * 75; x.fillStyle = `rgba(${v},${v * 0.95},${v * 0.9},.5)`; x.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 2, 2); }
  for (const y of [0.24, 0.42, 0.60, 0.78]) { const g = x.createLinearGradient(0, (y - 0.06) * h, 0, (y + 0.06) * h); g.addColorStop(0, 'rgba(18,15,14,0)'); g.addColorStop(0.5, 'rgba(18,15,14,.42)'); g.addColorStop(1, 'rgba(18,15,14,0)'); x.fillStyle = g; x.fillRect(0, (y - 0.06) * h, w, h * 0.12); }
  x.strokeStyle = 'rgba(12,10,10,.7)'; for (let i = 0; i < 7; i++) { x.lineWidth = 1 + rnd(i, 7) * 1.5; let X = rnd(i, 4) * w, Y = rnd(i, 5) * h; x.beginPath(); x.moveTo(X, Y); for (let k = 0; k < 9; k++) { X += (rnd(i, k + 20) - 0.4) * 60; Y += (rnd(i, k + 40) - 0.5) * 50; x.lineTo(X, Y); } x.stroke(); }
});
const concrete = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#a19689'; x.fillRect(0, 0, w, h); for (let i = 0; i < 1600; i++) { const v = 90 + rnd(i) * 110; x.fillStyle = `rgba(${v},${v * 0.93},${v * 0.85},.16)`; x.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 2 + rnd(i, 3) * 7, 2 + rnd(i, 4) * 9); } for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(60,40,28,.10)'; x.fillRect(rnd(i, 8) * w, 0, 3 + rnd(i, 9) * 8, h * (0.3 + rnd(i, 10) * 0.6)); } });
export const slab = std({ map: concrete, color: 0xb8b6b2, roughness: 0.95, envMapIntensity: 0.6 }), tar = std({ map: tarMap, roughness: 0.86, envMapIntensity: 0.7 }), line = std({ color: 0xd9cfba, roughness: 0.8 }), rail = std({ color: 0xb9c0c4, roughness: 0.38, metalness: 0.85 });
let panelParts = null;
export function deckPanel() {
  if (!panelParts) {
    const g = new THREE.Group(); g.add(box(3.97, 0.22, 7.0, slab, 0, -0.01, 0), box(3.99, 0.1, 6.1, tar, 0, 0.15, 0), box(1.8, 0.012, 0.15, line, 0, 0.206, 0));
    for (const z of [2.82, -2.82]) g.add(box(3.99, 0.012, 0.1, line, 0, 0.206, z)); for (const z of [3.28, -3.28]) g.add(box(3.97, 0.3, 0.34, slab, 0, 0.22, z));
    for (const z of [3.3, -3.3]) { for (const y of [1.12, 0.84, 0.56]) { const r = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 3.97, 8).rotateZ(Math.PI / 2), rail)); r.position.set(0, y, z); g.add(r); } for (const x of [-1.5, 0, 1.5]) g.add(box(0.1, 0.95, 0.06, rail, x, 0.7, z), box(0.26, 0.04, 0.2, rail, x, 0.39, z)); }
    for (const z of [-2, 0, 2]) g.add(box(3.97, 0.34, 0.16, plateMat, 0, -0.28, z)); for (const x of [-1.98, 0]) g.add(box(0.18, 0.42, 6.4, plateMat, x, -0.3, 0));
    panelParts = bake(g).children.map((m) => [m.geometry, m.material]);
  }
  const g = new THREE.Group(); for (const [a, m] of panelParts) g.add(shade(new THREE.Mesh(a, m))); return g;
}
const plateMat = std({ color: 0x1f5863, roughness: 0.48, metalness: 0.45 }), boltMat = std({ color: 0x9aa6aa, roughness: 0.35, metalness: 0.9 });
let jointParts = {};
export function joint(cross) {
  if (!jointParts[cross]) {
    const g = new THREE.Group();
    for (const s of [1, -1]) { const p = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.09, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8), plateMat)); p.position.z = s * (HALF + 0.21); g.add(p); const p2 = p.clone(); p2.position.z = s * (HALF - 0.21); g.add(p2);
      for (let i = 0; i < 8; i++) { const b = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 6).rotateX(Math.PI / 2), boltMat)), a = i * Math.PI / 4; b.position.set(Math.cos(a) * 0.33, Math.sin(a) * 0.33, s * (HALF + 0.27)); g.add(b); }
      const pin = shade(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.62, 14).rotateX(Math.PI / 2), boltMat)); pin.position.z = s * HALF; g.add(pin); }
    if (cross) g.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, HALF * 2, 10).rotateX(Math.PI / 2), plateMat)));
    jointParts[cross] = bake(g).children.map((m) => [m.geometry, m.material]);
  }
  const g = new THREE.Group(); for (const [a, m] of jointParts[cross]) g.add(shade(new THREE.Mesh(a, m))); return g;
}
// `into` points from the joint into the rock.
export function anchorBlock(into) {
  const g = new THREE.Group(); for (const z of [HALF, -HALF]) { g.add(box(into ? 2 : 1.1, 0.95, 1.0, slab, into * 0.8, into ? 0 : -0.3, z)); if (into) g.add(box(0.08, 0.8, 0.8, plateMat, -into * 0.24, 0, z)); } return g;
}

/* ---------- trucks: x = 0 is the front axle, y = 0 is the road ---------- */
const rubber = std({ color: 0x141316, roughness: 0.93 }), alloy = std({ color: 0xb9bdc0, roughness: 0.28, metalness: 0.95 }), glass = new THREE.MeshPhysicalMaterial({ color: 0x070b0f, roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 }), dark = std({ color: 0x1b1c1f, roughness: 0.7, metalness: 0.35 }), chrome = std({ color: 0xe6e8ea, roughness: 0.1, metalness: 1 });
const lampF = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 7, 4.2) }), lampR = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 0.12, 0.05) }), lampA = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 1.5, 0.12) });
const cyl = (r, L, mat, x, y, z, axis = 'z', n = 20) => { const g = new THREE.CylinderGeometry(r, r, L, n); if (axis === 'z') g.rotateX(Math.PI / 2); if (axis === 'x') g.rotateZ(Math.PI / 2); const m = shade(new THREE.Mesh(g, mat)); m.position.set(x, y, z); return m; };
let wheelParts = null;
function wheel(x, z, r, twin) {
  if (!wheelParts) {
    const make = (tw) => { const g = new THREE.Group(), W = 0.32, list = tw ? [0, -0.38] : [0];
      const prof = [[0.27, -W / 2], [0.44, -W / 2], [0.495, -W / 2 + 0.05], [0.5, 0], [0.495, W / 2 - 0.05], [0.44, W / 2], [0.27, W / 2]].map(([a, b]) => new THREE.Vector2(a, b));
      for (const o of list) { const t = shade(new THREE.Mesh(new THREE.LatheGeometry(prof, 36).rotateX(Math.PI / 2), rubber)); t.position.z = o; g.add(t); for (let i = 0; i < 36; i++) { const k = box(0.035, 0.022, W * 0.92, rubber), a = i / 36 * Math.PI * 2; k.position.set(Math.cos(a) * 0.503, Math.sin(a) * 0.503, o); k.rotation.z = a + Math.PI / 2; g.add(k); } }
      g.add(cyl(0.28, 0.2, alloy, 0, 0, 0.02), cyl(0.13, 0.3, chrome, 0, 0, 0.04), cyl(0.2, 0.02, dark, 0, 0, 0.125));
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; g.add(cyl(0.022, 0.05, chrome, Math.cos(a) * 0.235, Math.sin(a) * 0.235, 0.14, 'z', 6), cyl(0.032, 0.012, dark, Math.cos(a + 0.31) * 0.165, Math.sin(a + 0.31) * 0.165, 0.136, 'z', 8)); }
      return bake(g).children.map((m) => [m.geometry, m.material]); };
    wheelParts = [make(false), make(true)];
  }
  const g = new THREE.Group(), spin = new THREE.Group(); for (const [a, m] of wheelParts[twin ? 1 : 0]) spin.add(shade(new THREE.Mesh(a, m)));
  g.add(spin); g.position.set(x, 0.5 * r, z); g.scale.setScalar(r); if (z < 0) g.rotation.y = Math.PI; g.userData.spin = spin; g.userData.way = z < 0 ? 1 : -1; return g;
}
function hull(points, width, mat, bevel = 0.08) {
  const s = new THREE.Shape(); points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, steps: 1 }); g.translate(0, 0, -(width - bevel * 2) / 2); return shade(new THREE.Mesh(g, mat));
}
const tilt = (m, a) => { m.rotation.z = a; return m; };
const arch = (x, r, w, mat) => { const g = new THREE.TorusGeometry(r, 0.07, 8, 22, Math.PI), a = shade(new THREE.Mesh(g, mat)), b = a.clone(); a.position.set(x, r * 0.86, w); b.position.set(x, r * 0.86, -w); return [a, b]; };
const livery = (w, h, draw) => std({ map: canvasTex(w, h, (x) => { draw(x, w, h); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(92,60,38,${0.02 + rnd(i) * 0.05})`; x.fillRect(rnd(i, 1) * w, h - Math.pow(rnd(i, 2), 2.2) * h, 3 + rnd(i, 3) * 26, 2 + rnd(i, 4) * 8); } }), roughness: 0.42, metalness: 0.1 });
const sign = (w, h, mat, x, y, z) => { const a = shade(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)); a.position.set(x, y, z); const b = a.clone(); b.rotation.y = Math.PI; b.position.z = -z; return [a, b]; };
const FACE = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';

export function makeTruck(kind, puff) {
  const g = new THREE.Group(), wheels = [], glow = [], paint = (c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.12 });
  const axle = (x, r = 1, w = 1.0, twin = false) => { for (const z of [w, -w]) { const k = wheel(x, z, r, twin); wheels.push(k); g.add(k); } g.add(cyl(0.09, w * 2, dark, x, 0.5 * r, 0)); };
  const lamps = (fx, rx, y, z) => { for (const s of [z, -z]) { g.add(box(0.05, 0.2, 0.36, chrome, fx - 0.03, y, s), box(0.05, 0.13, 0.27, lampF, fx, y, s), box(0.04, 0.1, 0.12, lampA, fx - 0.01, y - 0.18, s), box(0.04, 0.24, 0.13, lampR, rx, y, s));
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: new THREE.Color(1.5, 1.05, 0.6), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); h.scale.setScalar(1.3); h.position.set(fx + 0.12, y, s); h.layers.set(1); glow.push(h); g.add(h); } };
  const mirrors = (x, y, z) => { for (const s of [z, -z]) g.add(box(0.1, 0.46, 0.24, dark, x, y, s + Math.sign(s) * 0.24), box(0.04, 0.04, 0.3, dark, x, y + 0.2, s + Math.sign(s) * 0.1)); };
  if (kind === 'van') {
    const p = paint(0xe9e4d8), side = livery(1024, 384, (x, w, h) => { x.fillStyle = '#e9e4d8'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8400f'; x.fillRect(0, h * 0.62, w, h * 0.16); for (let i = 0; i < 24; i++) { x.fillStyle = '#17191c'; x.beginPath(); x.moveTo(i * 46, h * 0.80); x.lineTo(i * 46 + 22, h * 0.80); x.lineTo(i * 46 + 6, h * 0.88); x.lineTo(i * 46 - 16, h * 0.88); x.fill(); } x.fillStyle = '#17191c'; x.font = `800 124px ${FACE}`; x.fillText('Bridge inspection', 48, h * 0.44); });
    g.add(hull([[0.86, 0.42], [0.95, 0.62], [0.93, 1.0], [0.62, 1.2], [-0.12, 1.98], [-0.5, 2.18], [-4.3, 2.18], [-4.42, 2.05], [-4.42, 0.42]], 1.98, p, 0.11), ...sign(2.9, 1.09, side, -2.85, 1.42, 0.996));
    g.add(hull([[0.36, 1.28], [-0.16, 1.88], [-0.3, 1.94], [-0.3, 1.28]], 2.005, glass, 0.015), hull([[-0.42, 1.28], [-0.42, 1.94], [-1.2, 1.94], [-1.2, 1.28]], 2.005, glass, 0.015), tilt(box(0.05, 0.92, 1.66, glass, 0.29, 1.64, 0), 0.80));
    g.add(box(5.0, 0.18, 1.9, dark, -1.75, 0.42, 0), box(0.18, 0.26, 2.0, dark, 0.98, 0.55, 0), box(0.06, 0.2, 1.1, dark, 1.03, 0.92, 0), box(0.14, 0.2, 2.0, dark, -4.5, 0.55, 0), box(1.1, 0.07, 1.3, dark, -1.3, 2.36, 0), box(0.5, 0.13, 1.1, lampA, -0.75, 2.4, 0));
    for (const z of [0.7, -0.7]) g.add(cyl(0.03, 3.4, alloy, -2.4, 2.4, z, 'x', 8)); g.add(cyl(0.05, 3.1, alloy, -2.6, 2.46, 0.3, 'x', 8), cyl(0.05, 3.1, alloy, -2.6, 2.46, -0.1, 'x', 8));
    g.add(...arch(0, 0.47, 0.96, dark), ...arch(-3.4, 0.47, 0.96, dark)); mirrors(0.18, 1.42, 1.0); axle(0, 0.78, 0.86); axle(-3.4, 0.78, 0.86); lamps(1.02, -4.56, 0.86, 0.74);
  } else if (kind === 'box') {
    const p = paint(0xe7a400), side = livery(2048, 860, (x, w, h) => { x.fillStyle = '#ece6d9'; x.fillRect(0, 0, w, h); x.fillStyle = '#e7a400'; x.beginPath(); x.moveTo(0, h); x.lineTo(0, h * 0.72); x.bezierCurveTo(w * 0.3, h * 0.55, w * 0.55, h * 0.98, w, h * 0.55); x.lineTo(w, h); x.fill(); x.fillStyle = '#14313a'; x.font = `800 300px ${FACE}`; x.fillText('Red Rock', 110, h * 0.42); x.font = `700 118px ${FACE}`; x.fillText('Freight, any road', 118, h * 0.60); });
    g.add(hull([[1.16, 0.6], [1.24, 0.9], [1.22, 1.5], [0.9, 2.62], [0.62, 2.84], [-0.72, 2.86], [-0.8, 0.6]], 2.3, p, 0.12), hull([[0.98, 1.6], [0.74, 2.44], [-0.2, 2.44], [-0.2, 1.6]], 2.325, glass, 0.015), tilt(box(0.05, 1.12, 2.02, glass, 1.17, 2.06, 0), 0.27), box(0.42, 0.1, 2.1, dark, 1.02, 2.76, 0));
    for (let y = 0.98; y < 1.45; y += 0.12) g.add(box(0.05, 0.05, 1.4, dark, 1.35, y, 0)); g.add(box(0.2, 0.34, 2.36, dark, 1.28, 0.62, 0), box(0.06, 0.14, 0.62, line, 1.4, 0.62, 0));
    g.add(hull([[-0.95, 0.98], [-0.95, 3.66], [-7.3, 3.66], [-7.3, 0.98]], 2.5, std({ color: 0xe4ded1, roughness: 0.5 }), 0.05), ...sign(6.2, 2.6, side, -4.12, 2.32, 1.262));
    for (const y of [1.0, 3.64]) for (const z of [1.24, -1.24]) g.add(box(6.4, 0.09, 0.07, alloy, -4.12, y, z)); for (let x = -7; x < -1; x += 1.2) for (const z of [1.27, -1.27]) g.add(box(0.12, 0.05, 0.03, lampA, x, 0.98, z));
    g.add(box(8.0, 0.26, 0.95, dark, -3.3, 0.76, 0), cyl(0.3, 1.2, alloy, -2.1, 0.68, 0.92, 'x'), cyl(0.3, 1.2, alloy, -2.1, 0.68, -0.92, 'x'), box(0.12, 0.5, 2.3, dark, -7.4, 0.62, 0)); for (const x of [-7.0, -4.45]) for (const z of [1, -1]) g.add(box(0.03, 0.55, 0.5, rubber, x, 0.5, z));
    g.add(...arch(0, 0.6, 1.12, dark)); mirrors(0.8, 2.0, 1.16); axle(0); axle(-5.2, 1, 1.02, true); axle(-6.3, 1, 1.02, true); lamps(1.38, -7.47, 0.94, 0.88);
  } else if (kind === 'miner') {
    const p = paint(0xe39a08), side = livery(1024, 256, (x, w, h) => { x.fillStyle = '#e39a08'; x.fillRect(0, 0, w, h); x.fillStyle = '#1b1c1f'; x.font = `800 200px ${FACE}`; x.fillText('Ironback 52', 40, h * 0.8); });
    g.add(box(8.6, 0.8, 1.9, dark, -2.9, 1.75, 0), hull([[1.7, 1.35], [2.0, 1.7], [2.0, 3.0], [0.2, 3.05], [0.2, 1.35]], 3.3, p, 0.1), box(3.4, 0.14, 5.1, p, 0.55, 3.18, 0), box(0.3, 0.55, 4.6, dark, 2.0, 1.15, 0));
    for (let z = -1.1; z <= 1.11; z += 0.22) g.add(box(0.08, 1.15, 0.07, dark, 2.12, 2.25, z)); for (const z of [2.4, -2.4]) { g.add(cyl(0.035, 3.2, alloy, 0.6, 4.0, z, 'x', 8)); for (const x of [-0.9, 0.1, 1.1, 2.1]) g.add(cyl(0.03, 0.8, alloy, x, 3.6, z, 'y', 6)); }
    const cab = [hull([[1.55, 3.25], [1.7, 4.55], [1.6, 4.85], [-0.2, 4.9], [-0.2, 3.25]], 1.75, p, 0.09), hull([[1.42, 3.85], [1.5, 4.55], [0.0, 4.55], [0.0, 3.85]], 1.79, glass, 0.015), tilt(box(0.05, 0.85, 1.5, glass, 1.68, 4.18, 0), -0.1), box(0.6, 0.1, 1.95, dark, 1.55, 4.98, 0)]; for (const m of cab) { m.position.z += 1.35; g.add(m); }
    for (let i = 0; i < 7; i++) for (const z of [-0.55, -0.95]) g.add(cyl(0.02, 0.4, alloy, 2.2, 1.3 + i * 0.28, z === -0.55 ? -1.9 : -1.9, 'z', 6)); g.add(cyl(0.16, 1.5, chrome, 0.9, 3.9, -1.5, 'y'), box(0.8, 0.7, 1.1, dark, 1.0, 3.55, -0.6));
    g.add(hull([[-0.55, 3.4], [-0.6, 5.0], [2.0, 5.25], [2.05, 5.48], [-1.0, 5.42], [-8.7, 5.15], [-9.0, 4.2], [-5.8, 2.75], [-2.0, 2.55]], 4.9, p, 0.1), ...sign(4.4, 1.1, side, -4.8, 4.35, 2.61)); for (const x of [-1.9, -3.4, -4.9, -6.4, -7.7]) for (const z of [2.52, -2.52]) g.add(box(0.2, 1.5, 0.14, p, x, 4.35, z));
    const ore = new THREE.SphereGeometry(1, 34, 20), q = ore.attributes.position; for (let i = 0; i < q.count; i++) { const k = 0.82 + rnd(Math.round(q.getX(i) * 6), Math.round(q.getZ(i) * 7) + Math.round(q.getY(i) * 5) * 9) * 0.3; q.setXYZ(i, q.getX(i) * 3.7 * k, Math.max(-0.2, q.getY(i) * 1.15 * k), q.getZ(i) * 2.15 * k); } ore.computeVertexNormals(); const heap = shade(new THREE.Mesh(ore, std({ color: 0x4a3026, roughness: 1 }))); heap.position.set(-4.6, 5.0, 0); g.add(heap);
    g.add(box(0.5, 0.13, 0.5, lampA, 0.6, 5.1, 1.35)); axle(0, 2.6, 1.95); axle(-5.6, 2.6, 1.8, true); lamps(2.2, -9.0, 2.6, 1.35); for (const z of [0.9, -0.9]) g.add(box(0.06, 0.2, 0.34, lampF, 2.22, 1.25, z));
  } else {
    const p = paint(0xa8121f), shell = std({ map: canvasTex(2048, 512, (x, w, h) => { const G = x.createLinearGradient(0, 0, 0, h); G.addColorStop(0, '#dfe2e4'); G.addColorStop(1, '#cfd3d6'); x.fillStyle = G; x.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(100,70,48,${0.03 + rnd(i) * 0.06})`; x.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 2 + rnd(i, 3) * 7, 30 + rnd(i, 4) * 130); } }), roughness: 0.17, metalness: 1 });
    g.add(hull([[1.46, 0.72], [1.52, 1.0], [1.48, 1.66], [0.36, 1.9], [-0.02, 2.92], [-0.3, 3.12], [-1.95, 3.2], [-1.95, 0.72]], 2.3, p, 0.13), hull([[0.1, 2.0], [-0.16, 2.74], [-1.02, 2.74], [-1.02, 2.0]], 2.325, glass, 0.015), tilt(box(0.05, 1.08, 1.98, glass, 0.3, 2.44, 0), 0.35), tilt(box(0.44, 0.06, 2.1, chrome, 0.12, 3.06, 0), -0.25));
    g.add(box(0.1, 0.95, 1.34, chrome, 1.6, 1.24, 0)); for (let z = -0.56; z <= 0.57; z += 0.14) g.add(box(0.05, 0.84, 0.05, dark, 1.66, 1.24, z)); g.add(box(0.26, 0.36, 2.4, chrome, 1.62, 0.62, 0), box(0.05, 0.14, 0.6, line, 1.76, 0.62, 0));
    for (let i = -2; i < 3; i++) g.add(box(0.14, 0.09, 0.16, lampA, -0.34, 3.3, i * 0.42)); for (const z of [0.35, -0.35]) g.add(cyl(0.045, 0.7, chrome, -0.9, 3.36, z, 'x', 10));
    for (const z of [1.2, -1.2]) { g.add(cyl(0.11, 2.9, chrome, -2.2, 2.45, z, 'y'), cyl(0.15, 1.3, alloy, -2.2, 1.9, z, 'y'), cyl(0.34, 1.7, chrome, -1.75, 0.76, z * 0.84, 'x'), box(0.5, 0.05, 0.3, alloy, -0.75, 0.62, z)); }
    const tank = shade(new THREE.Mesh(new THREE.CapsuleGeometry(1.24, 7.8, 14, 48), shell)); tank.rotation.z = Math.PI / 2; tank.position.set(-7.6, 2.3, 0); g.add(tank);
    for (let x = -11.2; x <= -4; x += 1.8) { const r = shade(new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.045, 8, 48).rotateY(Math.PI / 2), alloy)); r.position.set(x, 2.3, 0); g.add(r); }
    // a red band with a name, wrapped around each side of the tank
    const band = livery(2048, 320, (x, w, h) => { x.fillStyle = '#a8121f'; x.fillRect(0, 0, w, h); x.fillStyle = '#f0ebe0'; x.font = `800 236px ${FACE}`; x.fillText('Mesa Fuels', 90, h * 0.77); x.save(); x.translate(w - 210, h / 2); x.rotate(Math.PI / 4); x.fillStyle = '#f0ebe0'; x.fillRect(-84, -84, 168, 168); x.fillStyle = '#e8400f'; x.fillRect(-72, -72, 144, 144); x.restore(); });
    for (const s of [1, -1]) { const c = new THREE.CylinderGeometry(1.262, 1.262, 6.6, 20, 1, true, -0.42, 0.84), u = c.attributes.uv; for (let i = 0; i < u.count; i++) { const a = u.getX(i), b = u.getY(i); u.setXY(i, 1 - b, a); } const m = shade(new THREE.Mesh(c.rotateZ(Math.PI / 2), band)); if (s < 0) m.rotation.y = Math.PI; m.position.set(-7.6, 2.3, 0); g.add(m); }
    g.add(box(8.4, 0.05, 0.75, dark, -7.6, 3.58, 0)); for (const z of [0.36, -0.36]) { g.add(cyl(0.025, 8.4, alloy, -7.6, 3.98, z, 'x', 8)); for (let x = -11.6; x < -3.4; x += 1.35) g.add(cyl(0.02, 0.4, alloy, x, 3.78, z, 'y', 6)); } for (const x of [-9.6, -7.6, -5.6]) g.add(cyl(0.34, 0.2, alloy, x, 3.64, 0, 'y'));
    for (const z of [0.2, -0.2]) g.add(cyl(0.025, 2.4, alloy, -12.72, 2.4, z, 'y', 6)); for (let y = 1.3; y < 3.6; y += 0.32) g.add(cyl(0.02, 0.4, alloy, -12.72, y, 0, 'z', 6));
    g.add(box(13.4, 0.28, 0.95, dark, -5.5, 0.9, 0), box(4.2, 0.5, 0.05, alloy, -7.3, 0.82, 1.12), box(4.2, 0.5, 0.05, alloy, -7.3, 0.82, -1.12), box(0.14, 0.42, 2.3, dark, -12.6, 0.68, 0)); for (const x of [-6.0, -12.0]) for (const z of [1, -1]) g.add(box(0.03, 0.55, 0.55, rubber, x, 0.5, z));
    g.add(...arch(0, 0.62, 1.08, p)); mirrors(0.05, 2.35, 1.16); axle(0); axle(-3.95, 1, 1.02, true); axle(-5.1, 1, 1.02, true); axle(-10.0, 1, 1.02, true); axle(-11.2, 1, 1.02, true); lamps(1.7, -12.7, 1.18, 0.94);
  }
  bake(g, wheels); g.userData.wheels = wheels; g.userData.glow = glow; g.userData.stacks = kind === 'tanker' ? [[-2.2, 3.95, 1.2], [-2.2, 3.95, -1.2]] : kind === 'box' ? [[-0.9, 0.5, -1.1]] : kind === 'miner' ? [[0.9, 4.8, -1.5]] : [[-4.5, 0.4, 0.5]]; return g;
}

/* ---------- debris and particles ---------- */
export class Debris {
  constructor(scene, puff) {
    this.scene = scene; this.parts = [];
    const N = this.N = 1500; this.next = 0; this.p = Array.from({ length: N }, () => ({ life: 0 }));
    const g = this.geo = new THREE.BufferGeometry();
    for (const [n, s] of [['position', 3], ['tint', 4], ['size', 1]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(N * s), s));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: puff }, h: { value: 800 } },
      vertexShader: 'attribute vec4 tint; attribute float size; uniform float h; varying vec4 c; void main(){ c = tint; vec4 m = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * m; gl_PointSize = min(size * h * projectionMatrix[1][1] / -m.z, 700.0); }',
      fragmentShader: 'uniform sampler2D map; varying vec4 c; void main(){ gl_FragColor = vec4(c.rgb, c.a * min(1.0, texture2D(map, gl_PointCoord).a * 1.7));  }' }));
    this.points.frustumCulled = false; this.points.layers.set(1); this.points.renderOrder = 5; scene.add(this.points);
    this.flash = new THREE.PointLight(0xff8a35, 0, 140, 1.6); scene.add(this.flash); this.shake = 0;
  }
  emit(n, f) { for (let i = 0; i < n; i++) { const q = this.p[this.next]; this.next = (this.next + 1) % this.N; Object.assign(q, { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 9.8, drag: 0.4, size: 0.4, grow: 0, wait: 0, cool: 0, a: 1, r: 1, gr: 1, b: 1, life: 1 }, f(Math.random, i)); q.age = 0; } }
  sparks(x, y) { this.emit(46, (r) => ({ x, y, z: r() < 0.5 ? 3 : -3, vx: (r() - 0.5) * 13, vy: r() * 9 - 1, vz: (r() - 0.5) * 9, size: 0.10 + r() * 0.12, r: 14, gr: 6, b: 1.4, life: 0.5 + r() * 0.8 })); }
  dust(x, y, n = 26, c = [0.55, 0.36, 0.25]) { this.emit(n, (r) => ({ x: x + (r() - 0.5) * 3, y, z: (r() - 0.5) * 7, vx: (r() - 0.5) * 4, vy: r() * 2.5, vz: (r() - 0.5) * 4, g: 0.6, drag: 1.4, size: 1.2 + r() * 1.6, grow: 1.7, a: 0.32, r: c[0], gr: c[1], b: c[2], life: 1.6 + r() * 1.6 })); }
  explode(x, y, z = 0) {
    this.flash.position.set(x, y + 4, z + 4); this.flash.intensity = 7000; this.shake = 1.5;
    this.emit(90, (r) => { const a = r() * 6.28, u = r(), s = 3 + r() * 9; return { x: x + (r() - 0.5) * 4, y: y + r() * 2, z: z + (r() - 0.5) * 3, vx: Math.cos(a) * s * u, vz: Math.sin(a) * s * u, vy: 3 + r() * 11, g: -2.5, drag: 1.9, size: 1.6 + r() * 2.6, grow: 3.4, a: 0.95, r: 6.5, gr: 1.7 + r() * 1.0, b: 0.16, cool: 1, life: 0.9 + r() * 1.1 }; });
    this.emit(70, (r) => { const a = r() * 6.28, s = 2 + r() * 5; return { x: x + (r() - 0.5) * 5, y: y + 1 + r() * 3, z: z + (r() - 0.5) * 4, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 4 + r() * 8, g: -1.2, drag: 1.1, size: 2.5 + r() * 3, grow: 3.0, a: 0.6, r: 0.045, gr: 0.034, b: 0.03, life: 3 + r() * 3.2, wait: 0.15 + r() * 0.5 }; });
    this.emit(120, (r) => { const a = r() * 6.28, s = 8 + r() * 20; return { x, y, z, vx: Math.cos(a) * s * r(), vz: Math.sin(a) * s * r(), vy: 6 + r() * 20, size: 0.10 + r() * 0.16, r: 16, gr: 6, b: 1, life: 1 + r() * 1.6 }; });
  }
  exhaust(x, y, z, dark) { this.emit(1, (r) => ({ x, y, z, vx: 1.5 + r(), vy: 1.6 + r() * 1.2, vz: (r() - 0.5) * 0.6, g: -0.5, drag: 0.8, size: 0.22, grow: 1.0, a: dark ? 0.24 : 0.10, r: 0.09, gr: 0.075, b: 0.07, life: 1.2 + r() * 0.8 })); }
  splash(x, big) {
    if (big) this.shake = Math.max(this.shake, 0.55);
    const k = big ? 1 : 0.4;
    this.emit(big ? 150 : 22, (r) => { const a = r() * 6.28, s = r() * 6 * k; return { x: x + Math.cos(a) * 1.6 * k, y: -25.8, z: Math.sin(a) * 2.5 * k, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: (4 + r() * 13) * (big ? 1 : 0.6), size: 0.35 + r() * 0.8 * k, grow: 0.7, a: 0.7, r: 0.92, gr: 0.80, b: 0.70, life: 1.3 + r() * 1.3 }; });
  }
  throw(mesh, v, spin) { this.scene.attach(mesh); this.parts.push({ mesh, v, spin }); }
  snap(beam, x1, y1, x2, y2, pull) {
    const L = Math.hypot(x2 - x1, y2 - y1), ang = Math.atan2(y2 - y1, x2 - x1), way = pull ? -1 : 1;
    beam.sides.forEach((s) => [0, 1].forEach((h) => {
      const m = shade(new THREE.Mesh(GEO[beam.mat], beam.material)); m.scale.x = L * 0.48; const t = h ? 0.52 : 0;
      m.position.set(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, s.position.z); m.rotation.z = ang; this.scene.add(m);
      this.parts.push({ mesh: m, v: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2 * way, Math.sign(s.position.z) * (0.5 + Math.random() * 2)), spin: new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (h ? 1 : -1) * way * (1 + Math.random() * 2)) });
    }));
    beam.group.visible = false;
  }
  update(dt) {
    for (const d of this.parts) {
      if (d.off) continue; const p = d.mesh.position, wet = p.y < -26;
      if (wet && !d.wet) { d.wet = true; this.splash(p.x, false); }
      d.v.y -= 9.8 * dt * (wet ? 0.3 : 1); if (wet) d.v.multiplyScalar(1 - Math.min(0.9, 2.5 * dt));
      p.addScaledVector(d.v, dt); d.mesh.rotation.x += d.spin.x * dt; d.mesh.rotation.y += d.spin.y * dt; d.mesh.rotation.z += d.spin.z * dt;
      if (p.y < -33) { d.mesh.visible = false; d.off = true; }
    }
    this.flash.intensity *= Math.exp(-dt * 6); if (this.flash.intensity < 1) this.flash.intensity = 0; this.shake *= Math.exp(-dt * 2.4);
    const P = this.geo.attributes.position.array, C = this.geo.attributes.tint.array, S = this.geo.attributes.size.array;
    this.p.forEach((q, i) => {
      if (q.wait > 0) { q.wait -= dt; S[i] = 0; } else if (q.life > 0 && q.age < q.life) {
        q.age += dt; const k = 1 - Math.min(1, q.drag * dt); q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt;
        P[i * 3] = q.x; P[i * 3 + 1] = q.y; P[i * 3 + 2] = q.z; const f = Math.max(0, 1 - q.age / q.life); const hot = q.cool ? f * f : 1; C[i * 4] = q.r * hot; C[i * 4 + 1] = q.gr * hot * (q.cool ? f : 1); C[i * 4 + 2] = q.b * hot; C[i * 4 + 3] = q.a * f; S[i] = q.size;
      } else S[i] = 0;
    });
    for (const n of ['position', 'tint', 'size']) this.geo.attributes[n].needsUpdate = true;
  }
  clear() { for (const d of this.parts) d.mesh.removeFromParent(); this.parts = []; this.flash.intensity = 0; for (const q of this.p) q.life = 0; }
}
