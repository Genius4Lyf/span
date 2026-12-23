// The canyon: sky, rock, river, plants and light. No game rules in here.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export const SUN = new THREE.Vector3(-0.62, 0.36, -0.55).normalize();
export const WATER_Y = -26;

/* ---------- noise ---------- */
const fract = (v) => v - Math.floor(v);
const hash = (x, y, z) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => ease(Math.min(1, Math.max(0, (v - a) / (b - a))));
function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const u = ease(x - X), v = ease(y - Y), w = ease(z - Z);
  const c = (i, j, k) => hash(X + i, Y + j, Z + k);
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v),
             mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
function fbm(x, y, z, o = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); n += a; a *= 0.5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.3; z = z * 2.03 + 1.7; }
  return s / n;
}

function noiseTexture(size = 512) {
  const layer = (cells, seed) => {
    const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = hash(i, seed, 3.7);
    return (x, y) => {
      x *= cells; y *= cells; const X = Math.floor(x), Y = Math.floor(y), u = ease(x - X), v = ease(y - Y);
      const c = (i, j) => g[((Y + j) % cells) * cells + ((X + i) % cells)];
      return mix(mix(c(0, 0), c(1, 0), u), mix(c(0, 1), c(1, 1), u), v);
    };
  };
  const A = [8, 16, 32, 64].map((c, i) => layer(c, i + 1)), B = [5, 11, 23, 47].map((c, i) => layer(c, i + 21)), C = [32, 64, 128].map((c, i) => layer(c, i + 41));
  const sum = (L, x, y) => { let s = 0, a = 0.5, n = 0; for (const f of L) { s += a * f(x, y); n += a; a *= 0.55; } return s / n; };
  // Cracks: distance between the two nearest points of a scattered grid.
  const CN = 14, cp = new Float32Array(CN * CN * 2); for (let i = 0; i < cp.length; i++) cp[i] = hash(i, 91, 5.1);
  const crack = (u, v) => { u *= CN; v *= CN; const X = Math.floor(u), Y = Math.floor(v); let a = 9, b = 9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = (((Y + j + CN) % CN) * CN + ((X + i + CN) % CN)) * 2, dx = X + i + cp[q] - u, dy = Y + j + cp[q + 1] - v, e = Math.sqrt(dx * dx + dy * dy); if (e < a) { b = a; a = e; } else if (e < b) b = e; } return Math.min(1, (b - a) * 5); };
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, u = x / size, v = y / size;
    d[i] = 255 * sum(A, u, v); d[i + 1] = 255 * sum(B, u, v); d[i + 2] = 255 * sum(C, u, v); const wob = sum(A, u, v) * 0.09; d[i + 3] = 255 * crack(u + wob, v + sum(B, u, v) * 0.09);
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/* ---------- shared light and haze ---------- */
const SKY = /* glsl */`
vec3 skyColor(vec3 d, vec3 sun){
  float h = max(d.y, 0.0), s = max(dot(d, sun), 0.0);
  vec3 c = mix(vec3(1.02,0.60,0.33), vec3(0.60,0.50,0.54), smoothstep(0.0,0.13,h));
  c = mix(c, vec3(0.13,0.30,0.58), smoothstep(0.05,0.42,h));
  c += vec3(1.0,0.50,0.20) * pow(s,5.0) * 0.38 + vec3(1.0,0.74,0.42) * pow(s,48.0) * 0.9;
  return c;
}`;
const HAZE = /* glsl */`
vec3 hazeColor(vec3 dir){
  float s = max(dot(normalize(dir), vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)})), 0.0);
  return mix(vec3(0.60,0.43,0.36), vec3(1.15,0.72,0.40), pow(s,3.0));
}
float hazeAmount(float depth, vec3 w, float near, float range){
  float d = max(0.0, depth - near);
  float low = smoothstep(-6.0, -28.0, w.y) * (1.0 - exp(-d / (range * 0.5))) * 0.28;
  return clamp(1.0 - exp(-d / range) + low, 0.0, 0.96);
}`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogW = (inverse(viewMatrix) * vec4(mvPosition.xyz, 1.0)).xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW; uniform float fogNear; uniform float fogFar;\n' + HAZE + '\n#endif';
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(vFogW - cameraPosition), hazeAmount(vFogDepth, vFogW, fogNear, fogFar));\n#endif';

/* ---------- rock ---------- */
function rockMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.55 });
  m.onBeforeCompile = (s) => {
    s.uniforms.nTex = { value: tex };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D nTex;
      vec4 tri(vec3 p, vec3 w){ return texture2D(nTex,p.zy)*w.x + texture2D(nTex,p.xz)*w.y + texture2D(nTex,p.xy)*w.z; }
      float rockHeight(vec3 p, vec3 w){ vec4 a = tri(p * vec3(0.085,0.17,0.085), w), b = tri(p * 0.37, w), c = tri(p * vec3(0.055,0.018,0.055), w); float br = smoothstep(0.35,0.7,a.g); return a.r * 0.95 + b.r * 0.42 + b.b * 0.10 + mix(1.0, c.a, br) * 0.16; }`)
    .replace('#include <normal_fragment_maps>', `
      vec3 wp = vFogW, wn = inverseTransformDirection(normal, viewMatrix);
      vec3 bw = pow(abs(wn), vec3(3.0)); bw /= bw.x + bw.y + bw.z;
      vec4 big = tri(wp * vec3(0.021,0.045,0.021), bw), mid = tri(wp * vec3(0.085,0.17,0.085), bw), fine = tri(wp * 0.37, bw);
      float yy = wp.y + (big.r - 0.5) * 6.0;
      float band = texture2D(nTex, vec2(0.37, yy * 0.024)).g, thin = texture2D(nTex, vec2(0.71, yy * 0.10)).r;
      vec3 rock = mix(vec3(0.235,0.095,0.062), vec3(0.50,0.235,0.135), smoothstep(0.34,0.60,band));
      rock = mix(rock, vec3(0.70,0.49,0.335), smoothstep(0.59,0.70,band) * 0.85);
      rock *= 0.70 + 0.60 * smoothstep(0.3,0.72,thin);
      rock = mix(rock, rock.gbr * 1.25, 0.10 * big.g);
      float hgt0 = rockHeight(wp, bw);
      rock *= mix(0.42, 1.18, smoothstep(0.58, 1.05, hgt0));
      float streak = texture2D(nTex, vec2(dot(wp.xz, vec2(0.075,0.09)), wp.y * 0.008)).b;
      rock *= mix(vec3(1.0), vec3(0.50,0.47,0.50), smoothstep(0.55,0.72,streak) * (1.0 - bw.y));
      vec3 sand = mix(vec3(0.46,0.275,0.165), vec3(0.33,0.215,0.125), fine.g) * (0.8 + 0.4 * mid.b);
      sand = mix(sand, vec3(0.165,0.165,0.075), smoothstep(0.50,0.66,mid.r) * 0.8 * smoothstep(-8.0,-1.0,wp.y));
      float flatness = smoothstep(0.60,0.86,wn.y + (fine.r - 0.5) * 0.35);
      vec3 col = mix(rock, sand, flatness);
      float wet = smoothstep(-24.4,-25.8,wp.y); col *= mix(1.0, 0.38, wet);
      diffuseColor.rgb = col * (0.78 + 0.44 * fine.b); roughnessFactor = mix(0.93, 0.28, wet);
      vec3 qx = dFdx(wp), qy = dFdy(wp);
      float h0 = hgt0, hx = rockHeight(wp + qx, bw) - h0, hy = rockHeight(wp + qy, bw) - h0;
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
      vec3 gr = sign(det) * (hx * r1 + hy * r2);
      normal = normalize(abs(det) * normal - gr * mix(1.05, 0.45, flatness));`);
  };
  return m;
}

const centre = (z) => 16 + 24 * Math.sin((Math.min(0, z + 14)) / 62) * smooth(-14, -70, z);
function halfWidth(z) {
  if (z > 5) return 16 + (z - 5) * 1.15;
  if (z < -5) return 16 + Math.min((-z - 5) * 0.42, 20) + (fbm(z / 26, 3, 1, 3) - 0.5) * 16 * smooth(-10, -50, z);
  return 16;
}
function plateau(x, z) {
  const off = smooth(6.5, 18, Math.abs(z));
  let h = (fbm(x / 14, 0, z / 14, 3) - 0.42) * 4.5 * off;
  const n = fbm(x / 120 + 5.2, 2, z / 120 + 9.1, 4), far = smooth(-30, -95, z);
  h += far * (smooth(0.47, 0.51, n) * 13 + smooth(0.55, 0.59, n) * 15 + smooth(0.63, 0.66, n) * 14);
  h -= smooth(9, 45, z) * 6;
  return h;
}

function canyonSide(side, mat) {
  const zs = []; for (let z = 170; z > 14; z -= 5.2) zs.push(z);
  for (let z = 14; z > -30; z -= 0.75) zs.push(z);
  for (let z = -30, s = 1; z > -520; z -= s, s *= 1.045) zs.push(z);
  const prof = [];
  for (let i = 0; i < 34; i++) prof.push(['top', 560 * Math.pow(1 - i / 34, 2.7)]);
  for (let i = 0; i <= 46; i++) prof.push(['wall', i / 46]);
  for (let i = 1; i <= 14; i++) prof.push(['talus', i / 14]);
  const pos = [], idx = [], n = prof.length;
  for (const z of zs) {
    const c = centre(z), w = halfWidth(z), calm = 0.12 + 0.88 * smooth(4, 13, Math.abs(z));
    for (const [k, t] of prof) {
      let out, y;
      if (k === 'top') { out = t; y = plateau(c + side * (w + out), z); if (out < 6) y *= out / 6; }
      else if (k === 'wall') {
        y = -20 * t;
        const strata = Math.floor(y / 2.7 + 40), into = fract(y / 2.7 + 40);
        const ledge = (hash(strata, 4, 1) - 0.5) * 3.2 + (into > 0.8 ? -(into - 0.8) * 5 : 0);
        const gully = (fbm(z / 9, y / 40, side * 9, 4) - 0.5) * 13, rough = (fbm(z / 2.6, y / 2.2, side * 5, 3) - 0.5) * 2.4;
        const edge = smooth(0, 0.07, t);
        out = (ledge + gully + rough) * calm * edge - t * 3.0 * smooth(4, 13, Math.abs(z)) + 0.25;
      } else {
        y = -20 - 11.5 * t;
        out = -t * 9 - 3.0 * smooth(4, 13, Math.abs(z)) + (fbm(z / 5, t * 4, side * 3, 3) - 0.5) * 5 * calm + 0.25;
        y += (fbm(z / 3, t * 5, side * 7, 2) - 0.5) * 2.2;
      }
      pos.push(c + side * (w + out), y, z);
    }
  }
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + n; idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true;
  return m;
}

function pillar(mat, { x, z, top, bottom, rx, rz, flare, seed }) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 40, 46, false), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let X = p.getX(i), Y = p.getY(i) + 0.5, Z = p.getZ(i);
    const y = mix(bottom, top, Y), r = Math.hypot(X, Z), s = 1 + (1 - Y) * flare;
    const a = Math.atan2(Z, X), cap = smooth(0, 0.05, 1 - Y);
    const bump = 1 + ((fbm(Math.cos(a) * 1.6 + seed, y / 2.4, Math.sin(a) * 1.6, 4) - 0.5) * 0.75 + (hash(Math.floor(y / 1.7), seed, 2) - 0.5) * 0.2) * (0.25 + 0.75 * cap);
    p.setXYZ(i, x + X * rx * s * bump, y + (r < 0.5 ? 0 : (cap - 1) * 0.12), z + Z * rz * s * bump);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}

/* ---------- plants, stones, birds ---------- */
function plantTexture(grass) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), r = (i, k) => hash(i, k, grass ? 7 : 3); x.lineCap = 'round';
  if (grass) for (let i = 0; i < 90; i++) { const a = 128 + (r(i, 1) - 0.5) * 90, h = 90 + r(i, 2) * 150, b = (r(i, 3) - 0.5) * 120; x.strokeStyle = `hsl(${36 + r(i, 4) * 16},${38 + r(i, 5) * 20}%,${34 + r(i, 6) * 30}%)`; x.lineWidth = 2 + r(i, 7) * 3; x.beginPath(); x.moveTo(a, 256); x.quadraticCurveTo(a + b * 0.2, 256 - h * 0.6, a + b, 256 - h); x.stroke(); }
  else { x.strokeStyle = '#4a3524'; for (let i = 0; i < 9; i++) { const a = r(i, 1) * 6.28, l = 60 + r(i, 2) * 50; x.lineWidth = 4; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.cos(a) * l, 128 + Math.sin(a) * l); x.stroke(); }
    for (let i = 0; i < 520; i++) { const a = r(i, 3) * 6.28, l = Math.sqrt(r(i, 4)) * 112; x.save(); x.translate(128 + Math.cos(a) * l, 128 + Math.sin(a) * l); x.rotate(r(i, 5) * 6.28); x.fillStyle = `hsl(${56 + r(i, 6) * 26},${16 + r(i, 7) * 14}%,${20 + r(i, 8) * 30}%)`; x.beginPath(); x.ellipse(0, 0, 9 + r(i, 9) * 5, 3.4, 0, 0, 7); x.fill(); x.restore(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// Crossed cards lit as if they were one round bush.
function cluster(n, spread, size, squash, upright) {
  const pos = [], nor = [], uv = [], idx = [], v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, R = spread * Math.sqrt((i + 0.5) / n) * 0.75, o = [Math.cos(a) * R, upright ? 0.5 * size : 0.15 + hash(i, 5, 5) * squash * 0.8, Math.sin(a) * R];
    e.set(upright ? 0 : (hash(i, 1, 1) - 0.5) * 1.8, hash(i, 2, 1) * 6.28, upright ? 0 : (hash(i, 3, 1) - 0.5) * 1.8); q.setFromEuler(e);
    for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { v.set((u - 0.5) * size * 1.25, (w - 0.5) * size * (upright ? 1 : 1.1), 0).applyQuaternion(q); pos.push(o[0] + v.x, Math.max(-0.1, o[1] + v.y), o[2] + v.z); uv.push(u, w); v.set(o[0] + v.x, o[1] + v.y + 0.35, o[2] + v.z).normalize(); nor.push(v.x, v.y, v.z); }
    const k = i * 4; idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
function plantMaterial(grass) {
  const m = new THREE.MeshStandardMaterial({ map: plantTexture(grass), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
    // light passing through the leaves when the sun is behind them
    .replace('#include <emissivemap_fragment>', `float thru = pow(max(0.0, dot(normalize(vFogW - cameraPosition), vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)}))), 4.0); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0,0.72,0.38) * thru * 1.2;`); };
  return m;
}
function scatter(world, small) {
  const leaf = cluster(18, 1, 0.95, 0.75), blades = cluster(5, 0.35, 1, 0.9, true);
  const stone = new THREE.IcosahedronGeometry(1, 3), sp = stone.attributes.position;
  for (let i = 0; i < sp.count; i++) { const s = 0.62 + fbm(sp.getX(i) * 1.5 + 3, sp.getY(i) * 1.5, sp.getZ(i) * 1.5, 4) * 0.8; sp.setXYZ(i, sp.getX(i) * s, sp.getY(i) * s * 0.7, sp.getZ(i) * s); }
  stone.computeVertexNormals();
  const N = small ? 300 : 620, S = 150, G = small ? 700 : 2600;
  const bushes = new THREE.InstancedMesh(leaf, plantMaterial(false), N), grass = new THREE.InstancedMesh(blades, plantMaterial(true), G);
  const stones = new THREE.InstancedMesh(stone, new THREE.MeshStandardMaterial({ color: 0x7d4a30, roughness: 1, flatShading: false, envMapIntensity: 0.5 }), S);
  const o = new THREE.Object3D(), c = new THREE.Color();
  const place = (i, seed) => {
    const side = hash(i, seed, 1) < 0.5 ? -1 : 1, z = i % 3 === 0 ? mix(30, -34, hash(i, seed, 2)) : mix(-9, -190, Math.pow(hash(i, seed, 3), 1.4));
    const zz = Math.abs(z) < 7.5 ? (z < 0 ? -8.5 : 8.5) : z, out = 1.5 + 75 * Math.pow(hash(i, seed, 4), 1.8);
    const x = centre(zz) + side * (halfWidth(zz) + out);
    return [x, plateau(x, zz) * Math.min(1, out / 6), zz];
  };
  for (let i = 0; i < N; i++) {
    const [x, y, z] = place(i, 5), s = 0.45 + 1.25 * Math.pow(hash(i, 9, 9), 2);
    o.position.set(x, y, z); o.rotation.set(0, hash(i, 1, 1) * 6, 0); o.scale.set(s, s * (0.8 + hash(i, 2, 2) * 0.5), s); o.updateMatrix(); bushes.setMatrixAt(i, o.matrix);
    bushes.setColorAt(i, c.setHSL(0.12 + hash(i, 3, 3) * 0.12, 0.25, 0.55 + hash(i, 4, 4) * 0.3));
  }
  for (let i = 0; i < S; i++) {
    const [x, y, z] = place(i, 17), s = 0.25 + 1.2 * Math.pow(hash(i, 8, 8), 3);
    o.position.set(x, y, z); o.rotation.set(hash(i, 1, 6) * 3, hash(i, 2, 6) * 6, 0); o.scale.setScalar(s); o.updateMatrix(); stones.setMatrixAt(i, o.matrix);
  }
  for (let i = 0; i < G; i++) {
    let x, y, z; if (i % 3 === 0) { const left = hash(i, 31, 1) < 0.5; x = left ? -1.2 - hash(i, 32, 1) * 42 : 33.2 + hash(i, 32, 1) * 42; z = (hash(i, 33, 1) < 0.5 ? -1 : 1) * (3.5 + Math.pow(hash(i, 34, 1), 2) * 6); const c0 = centre(z), out = Math.abs(x - c0) - halfWidth(z); if (left && x > -7.5) x -= 7; y = plateau(x, z) * Math.min(1, Math.max(0, out) / 6); if (out < 0.8) y = -60; }
    else [x, y, z] = place(i, 23);
    const s = 0.3 + 0.55 * hash(i, 35, 1); o.position.set(x, y - 0.05, z); o.rotation.set(0, hash(i, 36, 1) * 6, 0); o.scale.set(s, s * (0.7 + hash(i, 37, 1) * 0.7), s); o.updateMatrix(); grass.setMatrixAt(i, o.matrix); grass.setColorAt(i, c.setHSL(0.10 + hash(i, 38, 1) * 0.05, 0.3, 0.55 + hash(i, 39, 1) * 0.35));
  }
  grass.receiveShadow = true; grass.frustumCulled = false; grass.layers.set(1); world.add(grass);
  bushes.castShadow = bushes.receiveShadow = stones.castShadow = stones.receiveShadow = true;
  bushes.frustumCulled = stones.frustumCulled = false;
  world.add(bushes, stones);
}

function makeBirds(world) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25, 0, 0, 0.35, 1.5, 0, 0.05, 0, 0, 0.35, 0, 0, -0.25, -1.5, 0, 0.05], 3));
  const mat = new THREE.MeshBasicMaterial({ color: 0x2a1a18, side: THREE.DoubleSide }), birds = [];
  for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(g.clone(), mat); b.scale.setScalar(0.62); b.layers.set(1); birds.push(b); world.add(b); }
  return (t) => birds.forEach((b, i) => {
    const a = t * 0.11 + i * 0.22 + (i % 2) * 0.09, R = 24 + (i % 3) * 5;
    b.position.set(10 + Math.cos(a) * R, 15 + Math.sin(t * 0.3 + i) * 1.2 + i * 0.6, -46 + Math.sin(a) * R * 0.7);
    b.rotation.set(0, -a + Math.PI, 0.25);
    const f = Math.sin(t * 5 + i * 1.7) * smooth(-0.2, 0.5, Math.sin(t * 0.5 + i)) * 0.55 + 0.12, p = b.geometry.attributes.position;
    p.setY(2, f); p.setY(5, f); p.needsUpdate = true;
  });
}

/* ---------- build it ---------- */
export async function createWorld(renderer, scene, small, step) {
  await step(0.1);
  const tex = noiseTexture(), time = { value: 0 }, sun = { value: SUN };
  scene.fog = new THREE.Fog(0xc99070, 60, 430);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun, nTex: { value: tex }, time, disc: { value: 1 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sun; uniform sampler2D nTex; uniform float time, disc; ${SKY} ${HAZE}
      void main(){ vec3 d = normalize(vD); vec3 c = skyColor(d, sun);
        if (d.y > 0.0) { vec2 uv = d.xz / (d.y + 0.16) * 0.055 + time * 0.0004;
          float n = texture2D(nTex, uv * vec2(1.0,2.6)).r * 0.62 + texture2D(nTex, uv * vec2(3.1,7.0) + 0.3).g * 0.38;
          float cl = smoothstep(0.53, 0.74, n) * smoothstep(0.015, 0.16, d.y);
          float s = max(dot(d, sun), 0.0);
          c = mix(c, mix(vec3(0.86,0.58,0.50), vec3(1.5,1.02,0.66), pow(s, 4.0)), cl * 0.72); }
        c += vec3(1.0,0.82,0.55) * smoothstep(0.99955, 0.9998, dot(d, sun)) * 14.0 * disc;
        c = mix(c, hazeColor(d), 1.0 - smoothstep(-0.01, 0.05, d.y));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), skyMat); sky.frustumCulled = false; sky.renderOrder = -10;

  const envScene = new THREE.Scene(), envSky = sky.clone(); envSky.material = skyMat; envScene.add(envSky);
  // light bounced up from the warm rock
  const bounce = new THREE.Mesh(new THREE.CircleGeometry(40, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.34, 0.17, 0.10) }));
  bounce.rotation.x = -Math.PI / 2; bounce.position.y = -6; envScene.add(bounce);
  skyMat.uniforms.disc.value = 0;
  const pm = new THREE.PMREMGenerator(renderer), tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  scene.environment = pm.fromScene(envScene, 0.02, 0.1, 100).texture; renderer.toneMapping = tone; pm.dispose();
  skyMat.uniforms.disc.value = 1; scene.add(sky);

  const light = new THREE.DirectionalLight(0xffb273, 5.2);
  light.position.copy(SUN).multiplyScalar(110).add(new THREE.Vector3(16, -8, 0)); light.target.position.set(16, -8, 0);
  light.castShadow = true; light.shadow.mapSize.setScalar(small ? 2048 : 4096);
  const sc = light.shadow.camera; sc.left = -44; sc.right = 44; sc.top = 36; sc.bottom = -36; sc.near = 10; sc.far = 220;
  light.shadow.bias = -0.0006; light.shadow.normalBias = 0.06; light.shadow.radius = 2.2;
  scene.add(light, light.target, new THREE.HemisphereLight(0x9fb6e0, 0x8a4a2a, 0.75));

  await step(0.3); const rock = rockMaterial(tex);
  scene.add(canyonSide(-1, rock)); await step(0.5); scene.add(canyonSide(1, rock)); await step(0.7);
  scene.add(pillar(rock, { x: 20, z: 0, top: -12.1, bottom: -32, rx: 1.45, rz: 4.5, flare: 1.25, seed: 3 }));
  scene.add(pillar(rock, { x: -4.6, z: 4.75, top: 9.4, bottom: -3, rx: 1.7, rz: 1.9, flare: 0.55, seed: 8 }));
  scene.add(pillar(rock, { x: -4.6, z: -4.75, top: 10.1, bottom: -3, rx: 1.8, rz: 1.9, flare: 0.6, seed: 13 }));
  scatter(scene, small); await step(0.85);

  const water = new Reflector(new THREE.PlaneGeometry(420, 720), { textureWidth: 512, textureHeight: 512, multisample: 0, clipBias: 0.002, shader: {
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 pr; varying vec3 w; varying float dep; void main(){ pr = textureMatrix * vec4(position,1.0); vec4 p = modelMatrix * vec4(position,1.0); w = p.xyz; vec4 m = viewMatrix * p; dep = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec4 pr; varying vec3 w; varying float dep; uniform vec3 sun, color; uniform sampler2D nTex, tDiffuse; uniform float time, near, range, mirror; ${SKY} ${HAZE}
      vec2 wave(vec2 p){ vec4 a = texture2D(nTex, p * vec2(0.040,0.022) + vec2(0.0,-time*0.026)), b = texture2D(nTex, p * vec2(0.115,0.070) + vec2(time*0.010,-time*0.052)), c = texture2D(nTex, p.yx * vec2(0.31,0.27) + vec2(-time*0.075,time*0.02));
        return (a.rg - 0.5) * 0.42 + (b.gr - 0.5) * 0.34 + (c.br - 0.5) * 0.22; }
      void main(){
        float calmD = 1.0 / (1.0 + dep * 0.006); vec2 s = wave(w.xz) * calmD;
        float ring = length((w.xz - vec2(20.0,0.0)) / vec2(3.6,10.2)); s += (texture2D(nTex, w.xz * 0.19 - vec2(0.0,time*0.12)).rg - 0.5) * 0.5 * smoothstep(1.7,1.0,ring);
        vec3 n = normalize(vec3(s.x, 1.0, s.y)), v = normalize(cameraPosition - w); float f = 0.025 + 0.975 * pow(1.0 - max(dot(v,n),0.0), 5.0);
        vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 sky = mix(vec3(0.20,0.095,0.06), skyColor(r, sun), smoothstep(0.10,0.55,r.y));
        vec2 uv = pr.xy / pr.w + s * vec2(0.16, 0.30) * min(1.0, 26.0 / dep + 0.25); vec3 refl = mix(sky, texture2D(tDiffuse, uv).rgb, mirror);
        float deep = texture2D(nTex, w.xz * 0.012).r; vec3 body = mix(vec3(0.010,0.048,0.046), vec3(0.055,0.125,0.095), smoothstep(0.35,0.7,deep));
        vec3 c = mix(body, refl, clamp(f * 1.25 + 0.10, 0.0, 1.0));
        c += vec3(1.0,0.66,0.34) * pow(max(dot(r, sun),0.0), 380.0) * 16.0;
        vec2 cr = w.xz * 0.16 + s * 0.5; float lace = texture2D(nTex, cr - vec2(0.0,time*0.07)).a * texture2D(nTex, cr * 0.57 + vec2(0.3,-time*0.04)).a;
        float foam = smoothstep(1.34,0.98,ring + (texture2D(nTex, w.xz * 0.1 - vec2(0.0,time*0.05)).g - 0.5) * 0.8);
        float wake = smoothstep(4.2,0.0,abs(w.x - 20.0 + (deep - 0.5) * 5.0)) * smoothstep(0.0,5.0,w.z) * smoothstep(44.0,6.0,w.z) * 0.55;
        foam = max(foam, wake) * (1.0 - smoothstep(0.10,0.62,lace)) + smoothstep(1.12,0.98,ring) * 0.5;
        c = mix(c, vec3(0.80,0.66,0.56), clamp(foam,0.0,0.85));
        c = mix(c, hazeColor(w - cameraPosition), hazeAmount(dep, w, near, range));
        gl_FragColor = vec4(c,1.0);
      }` } });
  Object.assign(water.material.uniforms, { sun, nTex: { value: tex }, time, near: { value: 60 }, range: { value: 430 }, mirror: { value: 1 } });
  water.camera.layers.set(0); const mirrorPass = water.onBeforeRender;
  water.rotation.x = -Math.PI / 2; water.position.set(16, WATER_Y, -190); scene.add(water);

  const birds = makeBirds(scene);

  // River mist
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const puff = new THREE.CanvasTexture(cv), mist = [];
  for (let i = 0; i < 11; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: new THREE.Color(1.0, 0.74, 0.58), transparent: true, opacity: 0.08, depthWrite: false, fog: false }));
    s.userData = { x: 16 + (hash(i, 1, 2) - 0.5) * 26, z: -14 - i * 11, p: i * 1.9 }; s.scale.set(46, 13, 1); s.layers.set(1); mist.push(s); scene.add(s);
  }

  await step(1);
  return {
    puff, light,
    reflections(on, w, h) { water.onBeforeRender = on ? mirrorPass : () => {}; water.material.uniforms.mirror.value = on ? 1 : 0; if (on) water.getRenderTarget().setSize(Math.max(64, Math.round(w)), Math.max(64, Math.round(h))); },
    update(t, camDist) {
      time.value = t; scene.fog.near = water.material.uniforms.near.value = camDist + 4;
      birds(t);
      for (const s of mist) { const u = s.userData; s.position.set(centre(u.z) + u.x - 16 + Math.sin(t * 0.06 + u.p) * 7, -21.5 + Math.sin(t * 0.11 + u.p) * 1.2, u.z); }
    },
  };
}
