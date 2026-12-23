// The "lens": HDR frame -> contact shadows, glow, sun shafts, focus, film grade.
import * as THREE from 'three';

const VERT = 'varying vec2 uv0; void main(){ uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const cam = new THREE.Camera(), quad = new THREE.Mesh(tri), stage = new THREE.Scene(); quad.frustumCulled = false; stage.add(quad);
const pass = (frag, uniforms) => { const u = {}; for (const k in uniforms) u[k] = { value: uniforms[k] }; return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: 'varying vec2 uv0;\n' + frag, uniforms: u, depthTest: false, depthWrite: false }); };
const target = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

export function createLens(renderer) {
  let main = null, samples = -1;
  const LEVELS = 6, down = Array.from({ length: LEVELS }, () => target()), up = Array.from({ length: LEVELS - 1 }, () => target());
  const ao = target({ type: THREE.UnsignedByteType }), ray = [target(), target()];

  const mDown = pass(`uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 s(vec2 o){ vec3 c = texture2D(t, uv0 + o * px).rgb; return first > 0.5 ? min(c, vec3(24.0)) : c; }
    vec3 k(vec3 c){ return c / (1.0 + max(c.r, max(c.g, c.b)) * first * 0.25); }
    void main(){ vec3 c = k(s(vec2(0.0))) * 4.0 + k(s(vec2(-1,-1))) + k(s(vec2(1,-1))) + k(s(vec2(-1,1))) + k(s(vec2(1,1)));
      c += (k(s(vec2(-2,0))) + k(s(vec2(2,0))) + k(s(vec2(0,-2))) + k(s(vec2(0,2)))) * 0.5; gl_FragColor = vec4(c / 10.0, 1.0); }`, { t: null, px: new THREE.Vector2(), first: 0 });
  const mUp = pass(`uniform sampler2D t, b; uniform vec2 px; uniform float k;
    void main(){ vec3 c = texture2D(t, uv0).rgb * 4.0; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, mod(float(i), 2.0) * 2.0 - 1.0); c += texture2D(t, uv0 + o * px).rgb * 2.0; c += texture2D(t, uv0 + (i < 2 ? vec2(o.y, 0.0) : vec2(0.0, o.y)) * px * 1.4).rgb; }
      gl_FragColor = vec4(mix(texture2D(b, uv0).rgb, c / 16.0, k), 1.0); }`, { t: null, b: null, px: new THREE.Vector2(), k: 0.62 });
  const mAO = pass(`uniform sampler2D d; uniform mat4 inv, proj; uniform vec2 size;
    vec3 at(vec2 u){ vec4 p = inv * vec4(u * 2.0 - 1.0, texture2D(d, u).r * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
    void main(){ float z = texture2D(d, uv0).r; if (z >= 0.99999) { gl_FragColor = vec4(1.0); return; }
      vec3 p = at(uv0), n = normalize(cross(dFdx(p), dFdy(p))); float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
      float o = 0.0; for (int i = 0; i < 14; i++) { float f = (float(i) + 0.5) / 14.0, a = noise + float(i) * 2.39996, r = f * (i < 7 ? 1.1 : 3.4); vec2 q = vec2(cos(a), sin(a)) * r * vec2(proj[0][0], proj[1][1]) * 0.5 / -p.z;
        vec3 v = at(uv0 + q) - p; float l = dot(v, v); o += max(0.0, dot(v, n) - 0.012 * -p.z * 0.06) / (l + 0.35) * smoothstep(22.0, 0.0, l); }
      float k = clamp(1.0 - o / 14.0 * 2.6, 0.0, 1.0); gl_FragColor = vec4(vec3(mix(k, 1.0, smoothstep(120.0, 230.0, -p.z))), 1.0); }`, { d: null, inv: new THREE.Matrix4(), proj: new THREE.Matrix4(), size: new THREE.Vector2() });
  const mMask = pass(`uniform sampler2D t, d; uniform vec2 sun; uniform float aspect; void main(){ float sky = step(0.99999, texture2D(d, uv0).r); vec3 c = min(texture2D(t, uv0).rgb, vec3(5.0)); float l = max(0.0, dot(c, vec3(0.3, 0.5, 0.2)) - 0.45);
      gl_FragColor = vec4(c * sky * l * smoothstep(1.3, 0.0, length((uv0 - sun) * vec2(aspect, 1.0))), 1.0); }`, { t: null, d: null, sun: new THREE.Vector2(), aspect: 1 });
  const mRay = pass(`uniform sampler2D t; uniform vec2 sun; uniform float len; void main(){ vec2 s = (sun - uv0) * len / 18.0; float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00583)))); vec3 c = vec3(0.0); float w = 1.0, n = 0.0;
      for (int i = 0; i < 18; i++) { c += texture2D(t, uv0 + s * (float(i) + j)).rgb * w; n += w; w *= 0.955; } gl_FragColor = vec4(c / n, 1.0); }`, { t: null, sun: new THREE.Vector2(), len: 0.8 });
  const mFinal = pass(`uniform sampler2D t, b, soft, aoT, rayT, d; uniform float bloom, useAO, rays, dof, focus, near, far, time, aspect, fade, exposure, hurt; uniform vec2 px, aoPx;
    vec3 film(vec3 c){ c = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777) * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
      return clamp(mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602) * c, 0.0, 1.0); }
    float lin(float z){ return near * far / (far - z * (far - near)); }
    void main(){ vec2 q = uv0 - 0.5; float r2 = dot(q * vec2(min(aspect,1.4), 1.0), q * vec2(min(aspect,1.4), 1.0));
      vec2 ca = q * r2 * 0.006; vec3 c = vec3(texture2D(t, uv0 - ca).r, texture2D(t, uv0).g, texture2D(t, uv0 + ca).b);
      vec3 blur = (texture2D(t, uv0 + vec2(px.x, 0.0)).rgb + texture2D(t, uv0 - vec2(px.x, 0.0)).rgb + texture2D(t, uv0 + vec2(0.0, px.y)).rgb + texture2D(t, uv0 - vec2(0.0, px.y)).rgb) * 0.25; vec3 sharp = c + clamp(c - blur, -0.25, 0.25) * 0.35;
      if (useAO > 0.5) { float a = 0.0; for (int i = 0; i < 16; i++) a += texture2D(aoT, uv0 + (vec2(mod(float(i), 4.0), floor(float(i) / 4.0)) - 1.5) * aoPx).r; a /= 16.0; sharp *= mix(vec3(0.20, 0.13, 0.12), vec3(1.0), a); }
      c = max(sharp, vec3(0.0));
      if (dof > 0.0) { float z = lin(texture2D(d, uv0).r); float coc = clamp(abs(z - focus) / z * dof - 0.05, 0.0, 1.0); c = mix(c, texture2D(soft, uv0).rgb, smoothstep(0.0, 0.75, coc)); }
      c = mix(c, texture2D(b, uv0).rgb, bloom); c += texture2D(rayT, uv0).rgb * rays;
      c *= exposure * (1.0 - 0.62 * smoothstep(0.10, 0.62, r2)); c.gb *= 1.0 - hurt * 0.35 * smoothstep(0.05, 0.5, r2);
      c = film(max(c * 1.62 - 0.012, 0.0)); float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, c * vec3(0.90, 1.02, 1.10), (1.0 - smoothstep(0.0, 0.42, l)) * 0.7); c = mix(c, c * vec3(1.05, 1.0, 0.93), smoothstep(0.45, 1.0, l)); c = mix(vec3(l), c, 1.13);
      c = mix(1.055 * pow(c, vec3(0.41666)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
      float g = fract(sin(dot(uv0 * 917.0 + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; c += g * 0.028 * (1.0 - l * 0.6);
      gl_FragColor = vec4(c * fade, 1.0); }`,
  { t: null, b: null, soft: null, aoT: null, rayT: null, d: null, bloom: 0.085, useAO: 1, rays: 0.5, dof: 0, focus: 50, near: 1, far: 100, time: 0, aspect: 1, fade: 1, exposure: 0.92, hurt: 0, px: new THREE.Vector2(), aoPx: new THREE.Vector2() });

  const draw = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, cam); };
  const lens = { bloom: 0.05, dof: 0, focus: 50, fade: 1, hurt: 0, exposure: 1.02, sun: new THREE.Vector3(), quality: { msaa: 4, ao: true, rays: true, dof: true } };
  let w = 0, h = 0; const v = new THREE.Vector3(), dir = new THREE.Vector3();

  lens.setSize = (W, H) => {
    W = Math.max(8, Math.round(W)); H = Math.max(8, Math.round(H)); if (W === w && H === h && samples === lens.quality.msaa) return;
    if (!main || samples !== lens.quality.msaa) { main?.depthTexture?.dispose(); main?.dispose(); samples = lens.quality.msaa; main = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples }); main.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); }
    w = W; h = H; main.setSize(w, h); let a = w, b = h;
    for (let i = 0; i < LEVELS; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); down[i].setSize(a, b); if (i < LEVELS - 1) up[i].setSize(a, b); }
    ao.setSize(w >> 1, h >> 1); for (const r of ray) r.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
  };
  lens.render = (scene, camera, time) => {
    const Q = lens.quality, U = mFinal.uniforms;
    renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, camera);
    let src = main;
    for (let i = 0; i < LEVELS; i++) { mDown.uniforms.t.value = src.texture; mDown.uniforms.px.value.set(1 / src.width, 1 / src.height); mDown.uniforms.first.value = i ? 0 : 1; draw(mDown, down[i]); src = down[i]; }
    for (let i = LEVELS - 2; i >= 0; i--) { mUp.uniforms.t.value = src.texture; mUp.uniforms.b.value = down[i].texture; mUp.uniforms.px.value.set(1 / src.width, 1 / src.height); draw(mUp, up[i]); src = up[i]; }
    if (Q.ao) { const u = mAO.uniforms; u.d.value = main.depthTexture; u.inv.value.copy(camera.projectionMatrixInverse); u.proj.value.copy(camera.projectionMatrix); draw(mAO, ao); }
    camera.getWorldDirection(dir); const facing = dir.dot(lens.sun); let rays = 0;
    if (Q.rays && facing > 0.15) {
      v.copy(camera.position).addScaledVector(lens.sun, 900).project(camera); const sx = v.x * 0.5 + 0.5, sy = v.y * 0.5 + 0.5; rays = Math.min(1, (facing - 0.15) * 1.8);
      mMask.uniforms.t.value = down[1].texture; mMask.uniforms.d.value = main.depthTexture; mMask.uniforms.sun.value.set(sx, sy); mMask.uniforms.aspect.value = w / h; draw(mMask, ray[0]);
      mRay.uniforms.sun.value.set(sx, sy); mRay.uniforms.t.value = ray[0].texture; mRay.uniforms.len.value = 0.85; draw(mRay, ray[1]); mRay.uniforms.t.value = ray[1].texture; mRay.uniforms.len.value = 0.12; draw(mRay, ray[0]);
    }
    U.t.value = main.texture; U.b.value = up[0].texture; U.soft.value = up[1].texture; U.aoT.value = ao.texture; U.rayT.value = ray[0].texture; U.d.value = main.depthTexture;
    U.bloom.value = lens.bloom; U.useAO.value = Q.ao ? 1 : 0; U.rays.value = rays * 0.6; U.dof.value = Q.dof ? lens.dof : 0; U.focus.value = lens.focus; U.near.value = camera.near; U.far.value = camera.far; U.time.value = time % 10; U.aspect.value = w / h; U.fade.value = lens.fade; U.hurt.value = lens.hurt; U.exposure.value = lens.exposure;
    U.px.value.set(1 / w, 1 / h); U.aoPx.value.set(2 / w, 2 / h); draw(mFinal, null);
  };
  return lens;
}
