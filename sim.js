// SPAN physics. Pure and deterministic: only + - * / and sqrt, fixed time step,
// no randomness, no clock. The same bridge gives the same result on any device,
// so a server can re-run a submitted design to check its score.
// Units: metres, tonnes, kilonewtons, seconds.

export const LEVEL = {
  id: 1,
  name: 'The Narrows',
  gap: 32,
  budget: 12500,
  anchors: [[0, 0], [32, 0], [0, -8], [32, -8], [20, -12], [-4, 8]],
  roller: [32, 0], // this end of the road rests on a bearing and can slide a little
  cols: [4, 8, 12, 16, 20, 24, 28],
  rows: [-8, -4, 0, 4, 8],
  trucks: [
    { kind: 'van',    axles: [[0, 18], [-3.4, 22]],               start: -10, name: 'Van, 4 tonnes' },
    { kind: 'box',    axles: [[0, 50], [-5.2, 87]],               start: -30, name: 'Box truck, 14 tonnes' },
    { kind: 'tanker', axles: [[0, 60], [-4.6, 95], [-10.6, 110]], start: -54, name: 'Tanker, 27 tonnes' },
  ],
};

export const MATERIALS = {
  // tens / comp: strength in kN. comp falls once a piece is longer than `slim`.
  road:   { name: 'Road',   price: 0,   max: 4.1,  tens: 900, comp: 1100, slim: 5,  k: 60000,  w: 0.75 },
  timber: { name: 'Timber', price: 50,  max: 6,    tens: 260, comp: 300, slim: 4.2, k: 40000,  w: 0.06 },
  steel:  { name: 'Steel',  price: 130, max: 9,    tens: 800, comp: 800, slim: 6,   k: 110000, w: 0.10 },
  cable:  { name: 'Cable',  price: 70,  max: 18.5, tens: 620, comp: 0,   slim: 99,  k: 90000,  w: 0.02 },
};
export const JOINT_PRICE = 50;

const G = 9.81, DT = 1 / 960, SPEED = 9, START = 1.6;
export const STEPS_PER_SECOND = 960;

const key = (x, y) => x + ',' + y;
export const len = (m) => Math.sqrt((m[2] - m[0]) * (m[2] - m[0]) + (m[3] - m[1]) * (m[3] - m[1]));

export function isAnchor(x, y, level = LEVEL) {
  return level.anchors.some((a) => a[0] === x && a[1] === y);
}

export function cost(design, level = LEVEL) {
  let total = 0;
  const joints = new Set();
  for (const m of design) {
    total += len(m) * MATERIALS[m[4]].price;
    for (const [x, y] of [[m[0], m[1]], [m[2], m[3]]])
      if (y !== 0 && !isAnchor(x, y, level)) joints.add(key(x, y));
  }
  return Math.round((total + joints.size * JOINT_PRICE) / 10) * 10;
}

// Canyon floor under the bridge, for wreckage.
export function ground(x) {
  if (x <= 0 || x >= 32) return 0;
  const edge = x < 16 ? x : 32 - x;
  let g = edge < 8 ? -20 - edge * 1.25 : -30;
  const s = x < 20 ? 20 - x : x - 20;
  if (s < 3.4) { const t = s < 1.3 ? -12 : -12 - (s - 1.3) * 8.6; if (t > g) g = t; }
  return g;
}

export function createSim(design, level = LEVEL) {
  const nodes = [], index = new Map(), members = [];
  const node = (x, y) => {
    const k = key(x, y);
    if (!index.has(k)) {
      index.set(k, nodes.length);
      nodes.push({ x, y, x0: x, y0: y, vx: 0, vy: 0, fx: 0, fy: 0, m: 0.25, fixed: isAnchor(x, y, level) && !(x === level.roller[0] && y === level.roller[1]),
        roller: x === level.roller[0] && y === level.roller[1] });
    }
    return index.get(k);
  };
  const add = (x1, y1, x2, y2, mat) => {
    const M = MATERIALS[mat], a = node(x1, y1), b = node(x2, y2), L = len([x1, y1, x2, y2]);
    const s = L > M.slim ? (M.slim / L) * (M.slim / L) : 1;
    nodes[a].m += M.w * L / 2; nodes[b].m += M.w * L / 2;
    members.push({ a, b, mat, L, k: M.k / L, tens: M.tens, comp: M.comp * s, force: 0, ratio: 0, peak: 0, broken: false });
  };
  for (let x = 0; x < level.gap; x += 4) add(x, 0, x + 4, 0, 'road');
  const road = members.length;
  for (const m of design) add(m[0], m[1], m[2], m[3], m[4]);

  const trucks = level.trucks.map((t) => ({
    kind: t.kind, axles: t.axles, x: t.start, y: 0, a: 0, vx: SPEED, vy: 0, va: 0,
    falling: false, across: false, wet: false, rest: false,
    base: t.axles[t.axles.length - 1][0],
  }));

  const sim = { nodes, members, road, trucks, step: 0, time: 0, events: [], done: false, won: false, failAt: 0, broke: false, peak: 0, weakest: -1 };

  // Road height at x, or null where there is no road left.
  const deck = (x) => {
    if (x <= 0 || x >= level.gap) return { y: 0, i: -1, t: 0 };
    for (let i = 0; i < road; i++) {
      const r = members[i]; if (r.broken) continue;
      const p = nodes[r.a], q = nodes[r.b];
      if (x >= p.x && x <= q.x && q.x > p.x) {
        const t = (x - p.x) / (q.x - p.x), y = p.y + (q.y - p.y) * t, s = (q.y - p.y) / (q.x - p.x);
        if (y < -3.2 || s > 0.9 || s < -0.9) return null;
        return { y, i, t };
      }
    }
    const last = nodes[members[road - 1].b];
    if (last.roller && x > last.x) return { y: 0, i: -1, t: 0 };
    return null;
  };

  function drive(T) {
    T.x += SPEED * DT;
    const hits = [];
    for (const ax of T.axles) {
      const h = deck(T.x + ax[0]);
      if (!h) {
        T.falling = true; T.vx = SPEED * 0.8; T.vy = 0;
        T.va = ax[0] === 0 ? -0.55 : 0.45;
        if (!sim.failAt) sim.failAt = sim.step;
        sim.events.push({ type: 'fall', step: sim.step, kind: T.kind, x: T.x });
        return;
      }
      hits.push(h);
    }
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i]; if (h.i < 0) continue;
      const r = members[h.i], load = T.axles[i][1];
      nodes[r.a].fy -= load * (1 - h.t); nodes[r.b].fy -= load * h.t;
    }
    const f = hits[0].y, r = hits[hits.length - 1].y;
    T.y = f; T.a = (f - r) / -T.base;
    if (T.x + T.base > level.gap + 1.5 && !T.across) {
      T.across = true; sim.events.push({ type: 'across', step: sim.step, kind: T.kind });
    }
  }

  function fall(T) {
    if (T.rest) return;
    const wet = T.y < -26;
    T.vy -= G * DT * (wet ? 0.25 : 1);
    if (wet) { T.vx -= T.vx * 2.2 * DT; T.vy -= T.vy * 2.6 * DT; T.va -= T.va * 2 * DT; }
    if (wet && !T.wet) { T.wet = true; sim.events.push({ type: 'splash', step: sim.step, x: T.x + T.base / 2, big: true, kind: T.kind }); }
    T.x += T.vx * DT; T.y += T.vy * DT; T.a += T.va * DT;
    const mid = T.x + T.base / 2;
    if (mid > level.gap - 3 && T.y < -1) { T.x = level.gap - 3 - T.base / 2; T.vx = -T.vx * 0.25; }
    if (mid <= 0 && T.y < 0 && T.y > -3) { T.y = 0; T.vy = 0; return; } // still tipping over the edge
    const g = ground(mid < 0.5 ? 0.5 : mid) + 1.2;
    if (T.y < g) {
      T.y = g; if (T.vy < -4) sim.events.push({ type: 'crash', step: sim.step, x: mid, y: g });
      T.vy = -T.vy * 0.18; T.vx *= 0.96; T.va *= 0.6;
      if (g > -19) T.vx = mid < 20 ? -3 : 3; // slide off the rock spire
      else if (T.vy < 0.3 && T.wet) T.rest = true;
    }
  }

  sim.advance = function () {
    if (sim.done && (sim.won || sim.step - sim.failAt > 960 * 14)) return; // wreckage keeps falling after a loss
    const t = sim.step * DT, ramp = t < 1 ? t : 1;
    for (const n of nodes) { n.fx = 0; n.fy = -n.m * G * ramp; }
    if (t > START) for (const T of trucks) T.falling ? fall(T) : drive(T);

    for (let i = 0; i < members.length; i++) {
      const r = members[i]; if (r.broken) continue;
      const p = nodes[r.a], q = nodes[r.b];
      const dx = q.x - p.x, dy = q.y - p.y, L = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const ux = dx / L, uy = dy / L;
      let f = r.k * (L - r.L);
      if (f < 0 && r.comp === 0) f = 0;
      r.force = f;
      r.ratio = f > 0 ? f / r.tens : (r.comp ? -f / r.comp : 0);
      if (!sim.broke) { // once something snaps, the readings only describe wreckage
        if (r.ratio > r.peak) r.peak = r.ratio;
        if (r.ratio > sim.peak) { sim.peak = r.ratio; sim.weakest = i; }
      }
      if (r.ratio >= 1) {
        r.broken = true; sim.broke = true;
        sim.events.push({ type: 'snap', step: sim.step, i, mat: r.mat, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, pull: f > 0 });
        continue;
      }
      if (f !== 0 || r.comp !== 0) {
        const v = (q.vx - p.vx) * ux + (q.vy - p.vy) * uy;
        f += v * 14;
      }
      p.fx += f * ux; p.fy += f * uy; q.fx -= f * ux; q.fy -= f * uy;
    }

    const drag = t < START ? 3 : 0.35;
    for (const n of nodes) {
      if (n.fixed) continue;
      n.vx += (n.fx / n.m - n.vx * drag) * DT; n.vy += (n.fy / n.m - n.vy * drag) * DT;
      if (n.y < -26) { n.vx -= n.vx * 3 * DT; n.vy -= n.vy * 3 * DT; if (!n.wet) { n.wet = true; sim.events.push({ type: 'splash', step: sim.step, x: n.x }); } }
      if (n.roller) {
        n.vy = 0; n.x += n.vx * DT;
        if (n.x > level.gap + 0.3) { n.x = level.gap + 0.3; n.vx = 0; }
        if (n.x < level.gap - 0.7) n.roller = false; // slipped off its bearing
        continue;
      }
      n.x += n.vx * DT; n.y += n.vy * DT;
      if (n.y < -0.6) {
        if (n.x < 0.2) { n.x = 0.2; n.vx = 0; } else if (n.x > level.gap - 0.2) { n.x = level.gap - 0.2; n.vx = 0; }
        const g = ground(n.x) + 0.2;
        if (n.y < g) { n.y = g; n.vy = -n.vy * 0.15; n.vx *= 0.97; }
      }
    }

    sim.step++; sim.time = sim.step * DT;
    if (trucks.every((T) => T.across)) { sim.done = true; sim.won = true; }
    else if (sim.failAt && sim.step - sim.failAt > 960 * 4.2) sim.done = true;
    else if (sim.step > 960 * 30) sim.done = true;
  };
  return sim;
}

// Run to the end without drawing. stopOnFail makes searching faster.
export function judge(design, level = LEVEL, stopOnFail = true) {
  const s = createSim(design, level);
  while (!s.done && !(stopOnFail && s.failAt)) s.advance();
  return { won: s.won, cost: cost(design, level), peak: s.peak, time: s.time, sim: s };
}
