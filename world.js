// The canyon: sky, rock, river, plants and light. No game rules in here.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

import { LOOKS, TABLE } from './looks.js';

export const SUN = new THREE.Vector3(...LOOKS[0].sun); // moves with the stage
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
  float h = max(d.y, 0.0), s = max(dot(d, sun), 0.0); int k = int(look + 0.5);
  vec3 c = mix(L_LOW[k], L_MID[k], smoothstep(0.0,0.13,h));
  c = mix(c, L_HIGH[k], smoothstep(0.05,0.42,h));
  c += L_GLOW[k] * pow(s,5.0) * 0.38 + L_GLOW[k] * vec3(1.0,1.35,1.75) * pow(s,48.0) * 0.9;
  return c + vec3(0.55,0.62,0.85) * flash * (0.35 + 0.65 * smoothstep(0.7,0.0,abs(d.x + 0.25)));
}`;
// fogColor carries the look number and the lightning flash, because every built-in material already receives it.
const HAZE = TABLE + /* glsl */`
vec3 hazeOf(vec3 dir, float lk, float fl){
  int k = int(lk + 0.5); float s = max(dot(normalize(dir), L_SUN[k]), 0.0);
  return mix(L_HAZE[k], L_HAZES[k], pow(s,3.0)) + vec3(0.40,0.46,0.62) * fl * 0.5;
}
float hazeAmount(float depth, vec3 w, float near, float range){
  float d = max(0.0, depth - near);
  float low = smoothstep(-6.0, -28.0, w.y) * (1.0 - exp(-d / (range * 0.5))) * 0.28;
  return clamp(1.0 - exp(-d / range) + low, 0.0, 0.96);
}`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogW = (inverse(viewMatrix) * vec4(mvPosition.xyz, 1.0)).xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogW; uniform float fogNear; uniform float fogFar;\n' + HAZE + '\n#endif';
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeOf(vFogW - cameraPosition, fogColor.r, fogColor.g), hazeAmount(vFogDepth, vFogW, fogNear, fogFar));\n#endif';

/* ---------- rock ---------- */
function rockMaterial(tex, tint) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.55 });
  m.onBeforeCompile = (s) => {
    s.uniforms.nTex = { value: tex }; Object.assign(s.uniforms, tint);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D nTex; uniform vec3 rk[3], sd[2]; uniform float moss, rain;
      vec4 tri(vec3 p, vec3 w){ return texture2D(nTex,p.zy)*w.x + texture2D(nTex,p.xz)*w.y + texture2D(nTex,p.xy)*w.z; }
      float rockHeight(vec3 p, vec3 w){ vec4 a = tri(p * vec3(0.085,0.17,0.085), w), b = tri(p * 0.37, w), c = tri(p * vec3(0.055,0.018,0.055), w); float br = smoothstep(0.35,0.7,a.g); return a.r * 0.95 + b.r * 0.42 + b.b * 0.10 + mix(1.0, c.a, br) * 0.16; }`)
    .replace('#include <normal_fragment_maps>', `
      vec3 wp = vFogW, wn = inverseTransformDirection(normal, viewMatrix);
      vec3 bw = pow(abs(wn), vec3(3.0)); bw /= bw.x + bw.y + bw.z;
      vec4 big = tri(wp * vec3(0.021,0.045,0.021), bw), mid = tri(wp * vec3(0.085,0.17,0.085), bw), fine = tri(wp * 0.37, bw);
      float yy = wp.y + (big.r - 0.5) * 6.0;
      float band = texture2D(nTex, vec2(0.37, yy * 0.024)).g, thin = texture2D(nTex, vec2(0.71, yy * 0.10)).r;
      vec3 rock = mix(rk[0], rk[1], smoothstep(0.34,0.60,band));
      rock = mix(rock, rk[2], smoothstep(0.59,0.70,band) * 0.85);
      rock *= 0.70 + 0.60 * smoothstep(0.3,0.72,thin);
      rock = mix(rock, rock.gbr * 1.25, 0.10 * big.g);
      float hgt0 = rockHeight(wp, bw);
      rock *= mix(0.42, 1.18, smoothstep(0.58, 1.05, hgt0));
      float streak = texture2D(nTex, vec2(dot(wp.xz, vec2(0.075,0.09)), wp.y * 0.008)).b;
      rock *= mix(vec3(1.0), vec3(0.50,0.47,0.50), smoothstep(0.55,0.72,streak) * (1.0 - bw.y));
      vec3 sand = mix(sd[0], sd[1], fine.g) * (0.8 + 0.4 * mid.b);
      sand = mix(sand, vec3(0.165,0.165,0.075), smoothstep(0.50,0.66,mid.r) * moss * smoothstep(-8.0,-1.0,wp.y));
      float flatness = smoothstep(0.60,0.86,wn.y + (fine.r - 0.5) * 0.35);
      vec3 col = mix(rock, sand, flatness);
      float wet = smoothstep(-24.4,-25.8,wp.y); col *= mix(1.0, 0.38, wet);
      diffuseColor.rgb = col * (0.78 + 0.44 * fine.b); roughnessFactor = mix(mix(0.93, 0.36 + 0.4 * mid.b, rain), 0.28, wet); diffuseColor.rgb *= 1.0 - 0.25 * rain;
      vec3 qx = dFdx(wp), qy = dFdy(wp);
      float h0 = hgt0, hx = rockHeight(wp + qx, bw) - h0, hy = rockHeight(wp + qy, bw) - h0;
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
      vec3 gr = sign(det) * (hx * r1 + hy * r2);
      normal = normalize(abs(det) * normal - gr * mix(1.05, 0.45, flatness));`);
  };
  return m;
}

// Shape of the current canyon: middle, half width, height of the right bank, bend of the river, noise offset.
const G = { mid: 16, half: 16, rise: 0, bend: 24, seed: 0 };
const centre = (z) => G.mid + G.bend * Math.sin((Math.min(0, z + 14)) / 62) * smooth(-14, -70, z);
function halfWidth(z) {
  if (z > 5) return G.half + (z - 5) * 1.15;
  if (z < -5) return G.half + Math.min((-z - 5) * 0.42, 20) + (fbm(z / 26, 3 + G.seed, 1, 3) - 0.5) * 16 * smooth(-10, -50, z);
  return G.half;
}
function plateau(x, z) {
  const off = smooth(6.5, 18, Math.abs(z)), S = G.seed;
  let h = (fbm(x / 14, S, z / 14, 3) - 0.42) * 4.5 * off;
  const n = fbm(x / 120 + 5.2 + S, 2, z / 120 + 9.1, 4), far = smooth(-30, -95, z);
  h += far * (smooth(0.47, 0.51, n) * 13 + smooth(0.55, 0.59, n) * 15 + smooth(0.63, 0.66, n) * 14);
  h -= smooth(9, 45, z) * 6;
  return h;
}

function canyonSide(side, mat) {
  const bank = side > 0 ? G.rise : 0, S = G.seed;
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
      if (k === 'top') { out = t; y = plateau(c + side * (w + out), z); if (out < 6) y *= out / 6; y += bank; }
      else if (k === 'wall') {
        y = bank - (20 + bank) * t;
        const strata = Math.floor(y / 2.7 + 40), into = fract(y / 2.7 + 40);
        const ledge = (hash(strata, 4 + S, 1) - 0.5) * 3.2 + (into > 0.8 ? -(into - 0.8) * 5 : 0);
        const gully = (fbm(z / 9 + S, y / 40, side * 9, 4) - 0.5) * 13, rough = (fbm(z / 2.6, y / 2.2, side * 5, 3) - 0.5) * 2.4;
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
    .replace('#include <emissivemap_fragment>', `float thru = pow(max(0.0, dot(normalize(vFogW - cameraPosition), L_SUN[int(fogColor.r + 0.5)])), 4.0); totalEmissiveRadiance += diffuseColor.rgb * L_GLOW[int(fogColor.r + 0.5)] * vec3(1.0,1.3,1.6) * thru * 1.2;`); };
  return m;
}
function scatter(world, small, look, mats) {
  const leaf = cluster(18, 1, 0.95, 0.75), blades = cluster(5, 0.35, 1, 0.9, true);
  const stone = new THREE.IcosahedronGeometry(1, 3), sp = stone.attributes.position;
  for (let i = 0; i < sp.count; i++) { const s = 0.62 + fbm(sp.getX(i) * 1.5 + 3, sp.getY(i) * 1.5, sp.getZ(i) * 1.5, 4) * 0.8; sp.setXYZ(i, sp.getX(i) * s, sp.getY(i) * s * 0.7, sp.getZ(i) * s); }
  stone.computeVertexNormals();
  const N = small ? 300 : 620, S = 150, GN = small ? 700 : 2600;
  const bushes = new THREE.InstancedMesh(leaf, mats.bush, N), grass = new THREE.InstancedMesh(blades, mats.grass, GN);
  const stones = new THREE.InstancedMesh(stone, mats.stone, S);
  const o = new THREE.Object3D(), c = new THREE.Color();
  const place = (i, seed) => {
    const side = hash(i, seed, 1) < 0.5 ? -1 : 1, z = i % 3 === 0 ? mix(30, -34, hash(i, seed, 2)) : mix(-9, -190, Math.pow(hash(i, seed, 3), 1.4));
    const zz = Math.abs(z) < 7.5 ? (z < 0 ? -8.5 : 8.5) : z, out = 1.5 + 75 * Math.pow(hash(i, seed, 4), 1.8);
    const x = centre(zz) + side * (halfWidth(zz) + out);
    return [x, plateau(x, zz) * Math.min(1, out / 6) + (side > 0 ? G.rise : 0), zz];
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
  for (let i = 0; i < GN; i++) {
    let x, y, z; if (i % 3 === 0) { const left = hash(i, 31, 1) < 0.5; x = left ? -1.2 - hash(i, 32, 1) * 42 : G.half * 2 + 1.2 + hash(i, 32, 1) * 42; z = (hash(i, 33, 1) < 0.5 ? -1 : 1) * (3.5 + Math.pow(hash(i, 34, 1), 2) * 6); const c0 = centre(z), out = Math.abs(x - c0) - halfWidth(z); if (left && x > -7.5) x -= 7; if (!left && x < G.half * 2 + 7.5) x += 7; y = plateau(x, z) * Math.min(1, Math.max(0, out) / 6) + (left ? 0 : G.rise); if (out < 0.8) y = -60; }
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
  return (t, show) => birds.forEach((b, i) => { b.visible = show;
    const a = t * 0.11 + i * 0.22 + (i % 2) * 0.09, R = 24 + (i % 3) * 5;
    b.position.set(G.mid - 6 + Math.cos(a) * R, 15 + G.rise + Math.sin(t * 0.3 + i) * 1.2 + i * 0.6, -46 + Math.sin(a) * R * 0.7);
    b.rotation.set(0, -a + Math.PI, 0.25);
    const f = Math.sin(t * 5 + i * 1.7) * smooth(-0.2, 0.5, Math.sin(t * 0.5 + i)) * 0.55 + 0.12, p = b.geometry.attributes.position;
    p.setY(2, f); p.setY(5, f); p.needsUpdate = true;
  });
}

/* ---------- build it ---------- */
export async function createWorld(renderer, scene, small, calm, step) {
  await step(0.1);
  const tex = noiseTexture(), time = { value: 0 }, sun = { value: SUN }, look = { value: 0 }, flash = { value: 0 }, cloud = { value: 0.72 }, disc = { value: 14 }, bounceC = { value: new THREE.Vector3() }, deepC = { value: new THREE.Vector3() }, shoalC = { value: new THREE.Vector3() };
  scene.fog = new THREE.Fog(0, 60, 430);
  const tint = { rk: { value: [0, 0, 0].map(() => new THREE.Vector3()) }, sd: { value: [0, 0].map(() => new THREE.Vector3()) }, moss: { value: 0.8 }, rain: { value: 0 } };

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun, nTex: { value: tex }, time, disc, look, flash, cloud },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sun; uniform sampler2D nTex; uniform float time, disc, cloud; uniform float look, flash; ${HAZE} ${SKY}
      void main(){ vec3 d = normalize(vD); vec3 c = skyColor(d, sun); int k = int(look + 0.5);
        if (d.y > 0.0) { vec2 uv = d.xz / (d.y + 0.16) * 0.055 + time * 0.0004 * (1.0 + 5.0 * step(0.95, cloud));
          float n = texture2D(nTex, uv * vec2(1.0,2.6)).r * 0.62 + texture2D(nTex, uv * vec2(3.1,7.0) + 0.3).g * 0.38;
          float cl = smoothstep(mix(0.62, 0.38, smoothstep(0.7,1.0,cloud)), 0.74, n) * smoothstep(0.015, 0.16, d.y), s = max(dot(d, sun), 0.0);
          c = mix(c, mix(L_LOW[k] * vec3(0.86,0.96,1.4), L_HAZES[k] * 1.32, pow(s, 4.0)) + vec3(0.6,0.66,0.9) * flash * n, cl * cloud); }
        c += L_HAZES[k] * vec3(0.9,1.1,1.35) * smoothstep(0.99955, 0.9998, dot(d, sun)) * disc;
        c = mix(c, hazeOf(d, look, flash), 1.0 - smoothstep(-0.01, 0.05, d.y));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  const envScene = new THREE.Scene(), envSky = sky.clone(), bounce = new THREE.Mesh(new THREE.CircleGeometry(40, 24), new THREE.MeshBasicMaterial()); envScene.add(envSky, bounce);
  bounce.rotation.x = -Math.PI / 2; bounce.position.y = -6; // light bounced up from the rock
  let env = null;

  const light = new THREE.DirectionalLight(0xffffff, 5); light.castShadow = true; light.shadow.mapSize.setScalar(small ? 2048 : 4096);
  light.shadow.bias = -0.0006; light.shadow.normalBias = 0.06; light.shadow.radius = 2.2; const fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  scene.add(light, light.target, fill);
  // Lamps on both banks and a headlight, lit only in the storm.
  const lamps = [0, 1].map(() => { const l = new THREE.PointLight(0xffb060, 0, 46, 1.7); scene.add(l); return l; }), head = new THREE.PointLight(0xffe2b8, 0, 40, 1.6); scene.add(head);

  const rock = rockMaterial(tex, tint), mats = { bush: plantMaterial(false), grass: plantMaterial(true), stone: new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.5 }) };
  const post = new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.5, metalness: 0.7 }), bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.2, 2.2) }), sockA = new THREE.MeshStandardMaterial({ color: 0xf0410f, roughness: 0.8, side: THREE.DoubleSide }), sockB = new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.8, side: THREE.DoubleSide });
  let land = new THREE.Group(), sock = null; scene.add(land);

  const water = new Reflector(new THREE.PlaneGeometry(420, 720), { textureWidth: 512, textureHeight: 512, multisample: 0, clipBias: 0.002, shader: {
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 pr; varying vec3 w; varying float dep; void main(){ pr = textureMatrix * vec4(position,1.0); vec4 p = modelMatrix * vec4(position,1.0); w = p.xyz; vec4 m = viewMatrix * p; dep = -m.z; gl_Position = projectionMatrix * m; }',
    fragmentShader: `varying vec4 pr; varying vec3 w; varying float dep; uniform vec3 sun, color, bounceC, deepC, shoalC; uniform vec2 pier; uniform sampler2D nTex, tDiffuse; uniform float time, near, range, mirror; uniform float look, flash; ${HAZE} ${SKY}
      vec2 wave(vec2 p){ vec4 a = texture2D(nTex, p * vec2(0.040,0.022) + vec2(0.0,-time*0.026)), b = texture2D(nTex, p * vec2(0.115,0.070) + vec2(time*0.010,-time*0.052)), c = texture2D(nTex, p.yx * vec2(0.31,0.27) + vec2(-time*0.075,time*0.02));
        return (a.rg - 0.5) * 0.42 + (b.gr - 0.5) * 0.34 + (c.br - 0.5) * 0.22; }
      void main(){
        float calmD = 1.0 / (1.0 + dep * 0.006); vec2 s = wave(w.xz) * calmD;
        float ring = length((w.xz - vec2(pier.x,0.0)) / vec2(3.6,10.2)) + pier.y; s += (texture2D(nTex, w.xz * 0.19 - vec2(0.0,time*0.12)).rg - 0.5) * 0.5 * smoothstep(1.7,1.0,ring);
        vec3 n = normalize(vec3(s.x, 1.0, s.y)), v = normalize(cameraPosition - w); float f = 0.025 + 0.975 * pow(1.0 - max(dot(v,n),0.0), 5.0);
        vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 sky = mix(bounceC, skyColor(r, sun), smoothstep(0.10,0.55,r.y));
        vec2 uv = pr.xy / pr.w + s * vec2(0.16, 0.30) * min(1.0, 26.0 / dep + 0.25); vec3 refl = mix(sky, texture2D(tDiffuse, uv).rgb, mirror);
        float deep = texture2D(nTex, w.xz * 0.012).r; vec3 body = mix(deepC, shoalC, smoothstep(0.35,0.7,deep));
        vec3 c = mix(body, refl, clamp(f * 1.25 + 0.10, 0.0, 1.0));
        c += L_HAZES[int(look + 0.5)] * pow(max(dot(r, sun),0.0), 380.0) * 15.0;
        vec2 cr = w.xz * 0.16 + s * 0.5; float lace = texture2D(nTex, cr - vec2(0.0,time*0.07)).a * texture2D(nTex, cr * 0.57 + vec2(0.3,-time*0.04)).a;
        float foam = smoothstep(1.34,0.98,ring + (texture2D(nTex, w.xz * 0.1 - vec2(0.0,time*0.05)).g - 0.5) * 0.8);
        float wake = smoothstep(4.2,0.0,abs(w.x - pier.x + (deep - 0.5) * 5.0)) * smoothstep(0.0,5.0,w.z) * smoothstep(44.0,6.0,w.z) * 0.55 * step(pier.y, 1.0);
        foam = max(foam, wake) * (1.0 - smoothstep(0.10,0.62,lace)) + smoothstep(1.12,0.98,ring) * 0.5;
        c = mix(c, (L_LOW[int(look + 0.5)] + 0.12) * vec3(0.8,1.0,1.3), clamp(foam,0.0,0.85));
        c = mix(c, hazeOf(w - cameraPosition, look, flash), hazeAmount(dep, w, near, range));
        gl_FragColor = vec4(c,1.0);
      }` } });
  const pierU = { value: new THREE.Vector2(20, 0) }; Object.assign(water.material.uniforms, { sun, look, flash, bounceC, deepC, shoalC, pier: pierU, nTex: { value: tex }, time, near: { value: 60 }, range: { value: 430 }, mirror: { value: 1 } });
  water.camera.layers.set(0); const mirrorPass = water.onBeforeRender;
  water.rotation.x = -Math.PI / 2; water.position.set(16, WATER_Y, -190); scene.add(water);

  const birds = makeBirds(scene);

  // River mist
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d'), gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const puff = new THREE.CanvasTexture(cv), mist = [];
  for (let i = 0; i < 11; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: new THREE.Color(1.0, 0.74, 0.58), transparent: true, opacity: 0.08, depthWrite: false, fog: false }));
    s.userData = { x: (hash(i, 1, 2) - 0.5) * 26, z: -14 - i * 11, p: i * 1.9 }; s.scale.set(46, 13, 1); s.layers.set(1); mist.push(s); scene.add(s);
  }

  // Rain falls in a box that travels with the camera.
  const RN = small ? 1100 : 2600, rp = new Float32Array(RN * 6), re = new Float32Array(RN * 2);
  for (let i = 0; i < RN; i++) { const x = hash(i, 1, 9) * 60, y = hash(i, 2, 9) * 44, z = hash(i, 3, 9) * 60; rp.set([x, y, z, x, y, z], i * 6); re[i * 2 + 1] = 1; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('end', new THREE.BufferAttribute(re, 1));
  const slant = { value: 0.2 }, rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time, slant, flash }, vertexShader: `attribute float end; uniform float time, slant; varying float a; void main(){ vec3 B = vec3(60.0,44.0,60.0), v = vec3(slant * 30.0, -30.0, 4.0);
      vec3 p = mod(position + v * time - cameraPosition, B) - B * 0.5 + cameraPosition; p += normalize(v) * end * 0.85; vec4 m = viewMatrix * vec4(p, 1.0); a = smoothstep(1.5, 6.0, -m.z) * smoothstep(34.0, 14.0, -m.z); gl_Position = projectionMatrix * m; }`,
    fragmentShader: 'varying float a; uniform float flash; void main(){ gl_FragColor = vec4(vec3(0.42,0.50,0.62) * (1.0 + flash * 3.0), a * 0.30); }' }));
  rain.frustumCulled = false; rain.layers.set(1); rain.visible = false; rain.renderOrder = 6; scene.add(rain);

  let L = LOOKS[0], storm = false, bolt = 6, wind = 0, now = 0;
  const api = {
    puff, light, head, get exposure() { return L.exposure; }, get storm() { return storm; },
    reflections(on, w, h) { water.onBeforeRender = on ? mirrorPass : () => {}; water.material.uniforms.mirror.value = on ? 1 : 0; if (on) water.getRenderTarget().setSize(Math.max(64, Math.round(w)), Math.max(64, Math.round(h))); },
    // Rebuild the canyon for a stage.
    async setLevel(level, say) {
      L = LOOKS[level.look]; storm = level.wind > 0; wind = 0; flash.value = 0; bolt = 5;
      Object.assign(G, { mid: level.gap / 2, half: level.gap / 2, rise: level.rise, bend: L.bend, seed: L.seed });
      SUN.set(...L.sun); look.value = level.look; disc.value = L.disc; cloud.value = L.cloud; scene.fog.color.setRGB(level.look, 0, 0); scene.fog.far = water.material.uniforms.range.value = L.range;
      L.rock.forEach((c, i) => tint.rk.value[i].set(...c)); L.sand.forEach((c, i) => tint.sd.value[i].set(...c)); tint.moss.value = L.moss; tint.rain.value = L.wet; bounceC.value.set(...L.rock[1]).multiplyScalar(0.42); deepC.value.set(...L.water[0]); shoalC.value.set(...L.water[1]);
      mats.bush.color.setRGB(...L.leaf); mats.grass.color.setRGB(...L.leaf); mats.stone.color.setRGB(...L.rock[1]).multiplyScalar(0.75);
      light.color.set(L.light); light.intensity = L.power; light.target.position.set(G.mid, G.rise / 2 - 8, 0); light.position.copy(SUN).multiplyScalar(110).add(light.target.position);
      const sc = light.shadow.camera, k = Math.max(1, level.gap / 34); sc.left = -44 * k; sc.right = 44 * k; sc.top = 36 * k; sc.bottom = -36 * k; sc.near = 5; sc.far = 240; sc.updateProjectionMatrix();
      fill.color.set(L.fill[0]); fill.groundColor.set(L.fill[1]); fill.intensity = L.fill[2];
      await say(0.2);
      bounce.material.color.setRGB(...L.rock[1]).multiplyScalar(0.68); const d0 = disc.value; disc.value = 0; const pm = new THREE.PMREMGenerator(renderer), old = env; env = pm.fromScene(envScene, 0.02, 0.1, 100); scene.environment = env.texture; old?.dispose(); pm.dispose(); disc.value = d0;

      land.traverse((o) => { if (o.isInstancedMesh) o.dispose(); o.geometry?.dispose(); }); land.removeFromParent(); land = new THREE.Group(); scene.add(land); sock = null; await say(0.35);
      land.add(canyonSide(-1, rock)); await say(0.55); land.add(canyonSide(1, rock)); await say(0.75);
      if (level.pier) land.add(pillar(rock, { x: level.pier[0], z: 0, top: level.rise * level.pier[0] / level.gap - level.pier[1] - 0.1, bottom: -32, rx: 1.45, rz: 4.5, flare: 1.25, seed: 3 + G.seed }));
      const tower = (x, base, h) => { for (const z of [1, -1]) land.add(pillar(rock, { x, z: z * 4.75, top: base + h + (z > 0 ? 1.4 : 2.1), bottom: base - 3, rx: 1.75, rz: 1.9, flare: 0.58, seed: (z > 0 ? 8 : 13) + G.seed + x })); };
      if (level.tower[0]) tower(-4.6, 0, level.tower[0]); if (level.tower[1]) tower(level.gap + 4.6, level.rise, level.tower[1]);
      pierU.value.set(level.pier ? level.pier[0] : 0, level.pier ? 0 : 99);
      scatter(land, small, L, mats);
      lamps.forEach((l, i) => { const x = i ? level.gap + 3.2 : -3.2, y = i ? level.rise : 0; l.position.set(x, y + 5.4, 0.6); l.intensity = storm ? 260 : 0;
        if (storm) for (const z of [4.2, -4.2]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 6.4, 10), post), a = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 8).rotateX(Math.PI / 2), post), b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.62), bulb); p.position.set(x, y + 3, z); a.position.set(x, y + 6.15, z * 0.82); b.position.set(x, y + 6.06, z * 0.66); p.castShadow = true; land.add(p, a, b); } });
      head.intensity = 0; rain.visible = storm;
      if (storm) { // windsock
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 6, 8), post); p.position.set(-7, 3, 4.4); land.add(p); sock = new THREE.Group(); sock.position.set(-7, 5.8, 4.4);
        for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.42 - i * 0.055, 0.42 - (i + 1) * 0.055, 0.55, 14, 1, true).rotateZ(Math.PI / 2), i % 2 ? sockB : sockA); c.position.x = 0.28 + i * 0.55; sock.add(c); } land.add(sock);
      }
      await say(0.95);
    },
    update(t, camDist, gust, fx) {
      const dt = Math.min(0.1, t - now); now = t; time.value = t; scene.fog.near = water.material.uniforms.near.value = camDist + 4; let thunder = false;
      birds(t, !storm);
      if (storm) {
        const swell = gust ?? 0.35 + 0.3 * Math.sin(t * 0.9) * Math.sin(t * 0.37); wind += (swell - wind) * Math.min(1, dt * 4); slant.value = 0.12 + wind * 0.55; if (sock) { sock.rotation.z = -1.25 + wind * 1.35 + Math.sin(t * 9) * 0.05; sock.rotation.y = Math.sin(t * 1.7) * 0.18; }
        bolt -= dt; if (bolt < 0) { bolt = 8 + Math.random() * 9; thunder = true; if (!calm) flash.value = 1; } flash.value *= Math.exp(-dt * 3.2); if (flash.value < 0.004) flash.value = 0; scene.fog.color.setRGB(3, flash.value * 0.6, 0); fill.intensity = L.fill[2] * (1 + flash.value * 3.2);
      }
      for (const s of mist) { const u = s.userData; s.material.color.setRGB(...L.haze).multiplyScalar(1.5); s.position.set(centre(u.z) + u.x + Math.sin(t * 0.06 + u.p) * 7, -21.5 + Math.sin(t * 0.11 + u.p) * 1.2, u.z); }
      return thunder;
    },
  };
  return api;
}
