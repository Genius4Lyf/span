// SPAN physics. Pure and deterministic: only + - * / and sqrt, fixed time step,
// no randomness, no clock. The same bridge gives the same result on any device,
// so a server can re-run a submitted design to check its score.
// Units: metres, tonnes, kilonewtons, seconds.

// Trucks: axles are [distance behind the front axle, load in kN].
export const VAN = { kind: 'van', axles: [[0, 18], [-3.4, 22]] };
export const BOX = { kind: 'box', axles: [[0, 50], [-5.2, 87]] };
export const TANKER = { kind: 'tanker', axles: [[0, 60], [-4.6, 95], [-10.6, 110]] };
export const MINER = { kind: 'miner', axles: [[0, 170], [-5.6, 340]] };
export const TONNES = { van: 4, box: 14, tanker: 27, miner: 52 };
const KINDS = { van: VAN, box: BOX, tanker: TANKER, miner: MINER };
// A truck can be written as [VAN, -10] or ['van', -10]: what it is, and where it starts.
const convoy = (...list) => list.map(([t, start]) => ({ ...(KINDS[t] || t), start }));

// gap: width of the canyon. rise: how much higher the right bank is.
// deep: anchors below the road on each bank. tower: anchors on rock pillars above the road.
// pier: a rock spire, [x, how far its top is below the road]. wind: push in kN per metre at full gust.
// ranks: prices for the top four titles, from the cheapest bridge our own search found for each stage
// ($7,030, $8,680, $6,490, $9,240 and $16,070). Staying within budget earns the fifth.
const RAW = [
  { id: 1, name: 'The Narrows', brief: 'Get all three trucks across.', gap: 32, rise: 0, deep: [8, 8], tower: [8, 0], pier: [20, 12], rows: [-8, -4, 0, 4, 8], wind: 0, look: 0,
    trucks: convoy([VAN, -10], [BOX, -30], [TANKER, -54]), budget: 12500, ranks: [7300, 8300, 9000, 10800] },
  { id: 2, name: 'Long Reach', brief: 'A wider gap, and no rock in the middle.', gap: 44, rise: 0, deep: [8, 8], tower: [8, 8], pier: null, rows: [-8, -4, 0, 4, 8], wind: 0, look: 1,
    trucks: convoy([VAN, -10], [BOX, -30], [TANKER, -54]), budget: 22000, ranks: [9200, 11000, 14000, 19000] },
  { id: 3, name: 'High Side', brief: 'The far bank is higher, so the road climbs.', gap: 32, rise: 8, deep: [8, 8], tower: [0, 8], pier: [12, 12], rows: [-8, -4, 0, 4, 8], wind: 0, look: 2,
    trucks: convoy([VAN, -10], [BOX, -30], [TANKER, -54]), budget: 14000, ranks: [6900, 8000, 9500, 11000] },
  { id: 4, name: 'Storm Gap', brief: 'Night, rain, and gusts that shove the bridge sideways.', gap: 36, rise: 0, deep: [8, 8], tower: [0, 0], pier: [24, 12], rows: [-8, -4, 0, 4], wind: 2.4, look: 3,
    trucks: convoy([VAN, -10], [BOX, -30], [TANKER, -54]), budget: 18000, ranks: [9700, 11200, 12800, 14800] },
  { id: 5, name: 'The Big One', brief: 'A 52-tonne mining truck crosses last.', gap: 40, rise: 0, deep: [8, 8], tower: [8, 8], pier: [20, 12], rows: [-8, -4, 0, 4, 8], wind: 0, look: 4,
    trucks: convoy([BOX, -10], [TANKER, -36], [MINER, -68]), budget: 28000, ranks: [16800, 19000, 21500, 25000] },
];
export const roadY = (x, level) => level.rise * x / level.gap;
// Work out anchors, columns and joints from a short stage description.
export function makeStage(l) {
  const g = l.gap, h = l.rise, anchors = [[0, 0], [g, h], [0, -l.deep[0]], [g, h - l.deep[1]]], cols = [];
  if (l.pier) anchors.push([l.pier[0], roadY(l.pier[0], l) - l.pier[1]]);
  if (l.tower[0]) anchors.push([-4, l.tower[0]]); if (l.tower[1]) anchors.push([g + 4, h + l.tower[1]]);
  for (let x = 4; x < g; x += 4) cols.push(x);
  const joints = [...anchors]; for (const x of cols) for (const r of l.rows) joints.push([x, roadY(x, l) + r]);
  return { ...l, trucks: Array.isArray(l.trucks[0]) ? convoy(...l.trucks) : l.trucks, anchors, cols, joints, ranks: [...l.ranks, l.budget] };
}
export const LEVELS = RAW.map(makeStage);
export const isRoad = (x, y, level) => x >= 0 && x <= level.gap && y === roadY(x, level);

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

export function isAnchor(x, y, level) {
  return level.anchors.some((a) => a[0] === x && a[1] === y);
}

export function cost(design, level) {
  let total = 0;
  const joints = new Set();
  for (const m of design) {
    total += len(m) * MATERIALS[m[4]].price;
    for (const [x, y] of [[m[0], m[1]], [m[2], m[3]]])
      if (!isRoad(x, y, level) && !isAnchor(x, y, level)) joints.add(key(x, y));
  }
  return Math.round((total + joints.size * JOINT_PRICE) / 10) * 10;
}

// Canyon floor under the bridge, for wreckage.
export function ground(x, level) {
  const gap = level.gap;
  if (x <= 0) return 0; if (x >= gap) return level.rise;
  const edge = x < gap / 2 ? x : gap - x;
  let g = edge < 8 ? -20 - edge * 1.25 : -30;
  if (level.pier) {
    const px = level.pier[0], top = roadY(px, level) - level.pier[1], s = x < px ? px - x : x - px;
    if (s < 3.4) { const t = s < 1.3 ? top : top - (s - 1.3) * 8.6; if (t > g) g = t; }
  }
  return g;
}

export function createSim(design, level) {
  const gap = level.gap, slope = level.rise / gap;
  const nodes = [], index = new Map(), members = [];
  const node = (x, y) => {
    const k = key(x, y);
    if (!index.has(k)) {
      index.set(k, nodes.length);
      nodes.push({ x, y, x0: x, y0: y, vx: 0, vy: 0, fx: 0, fy: 0, m: 0.25, fixed: isAnchor(x, y, level) && !(x === gap && y === level.rise),
        roller: x === gap && y === level.rise }); // the far end of the road rests on a bearing and can slide a little
    }
    return index.get(k);
  };
  const add = (x1, y1, x2, y2, mat) => {
    const M = MATERIALS[mat], a = node(x1, y1), b = node(x2, y2), L = len([x1, y1, x2, y2]);
    const s = L > M.slim ? (M.slim / L) * (M.slim / L) : 1;
    nodes[a].m += M.w * L / 2; nodes[b].m += M.w * L / 2;
    members.push({ a, b, mat, L, k: M.k / L, tens: M.tens, comp: M.comp * s, force: 0, ratio: 0, peak: 0, broken: false });
  };
  for (let x = 0; x < gap; x += 4) add(x, roadY(x, level), x + 4, roadY(x + 4, level), 'road');
  const road = members.length;
  for (const m of design) add(m[0], m[1], m[2], m[3], m[4]);

  const trucks = level.trucks.map((t) => ({
    kind: t.kind, axles: t.axles, x: t.start, y: 0, a: 0, vx: SPEED, vy: 0, va: 0,
    falling: false, across: false, wet: false, rest: false,
    base: t.axles[t.axles.length - 1][0],
  }));

  const sim = { nodes, members, road, trucks, step: 0, time: 0, events: [], done: false, won: false, failAt: 0, gust: 0, broke: false, peak: 0, weakest: -1 };

  // Road height at x, or null where there is no road left.
  const deck = (x) => {
    if (x <= 0) return { y: 0, i: -1, t: 0 }; if (x >= gap) return { y: level.rise, i: -1, t: 0 };
    for (let i = 0; i < road; i++) {
      const r = members[i]; if (r.broken) continue;
      const p = nodes[r.a], q = nodes[r.b];
      if (x >= p.x && x <= q.x && q.x > p.x) {
        const t = (x - p.x) / (q.x - p.x), y = p.y + (q.y - p.y) * t, s = (q.y - p.y) / (q.x - p.x) - slope;
        if (y - slope * x < -3.2 || s > 0.9 || s < -0.9) return null;
        return { y, i, t };
      }
    }
    const last = nodes[members[road - 1].b];
    if (last.roller && x > last.x) return { y: level.rise, i: -1, t: 0 };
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
    if (T.x + T.base > gap + 1.5 && !T.across) {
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
    if (mid > gap - 3 && T.y < level.rise - 1) { T.x = gap - 3 - T.base / 2; T.vx = -T.vx * 0.25; }
    if (mid <= 0 && T.y < 0 && T.y > -3) { T.y = 0; T.vy = 0; return; } // still tipping over the edge
    const g = ground(mid < 0.5 ? 0.5 : mid, level) + 1.2;
    if (T.y < g) {
      T.y = g; if (T.vy < -4) sim.events.push({ type: 'crash', step: sim.step, x: mid, y: g });
      T.vy = -T.vy * 0.18; T.vx *= 0.96; T.va *= 0.6;
      if (g > -19) T.vx = level.pier && mid < level.pier[0] ? -3 : 3; // slide off the rock spire
      else if (T.vy < 0.3 && T.wet) T.rest = true;
    }
  }

  sim.advance = function () {
    if (sim.done && (sim.won || sim.step - sim.failAt > 960 * 14)) return; // wreckage keeps falling after a loss
    const t = sim.step * DT, ramp = t < 1 ? t : 1;
    // Gusts: a smooth swell every 2.8 seconds, built from plain arithmetic.
    let push = 0;
    if (level.wind) { const c = t / 2.8, u = c - Math.floor(c), b = 4 * u * (1 - u); sim.gust = ramp * (0.25 + 0.75 * b * b); push = level.wind * sim.gust; }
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
      const w = push * r.L / 2;
      p.fx += f * ux + w; p.fy += f * uy; q.fx -= f * ux - w; q.fy -= f * uy;
    }

    const drag = t < START ? 3 : 0.35;
    for (const n of nodes) {
      if (n.fixed) continue;
      n.vx += (n.fx / n.m - n.vx * drag) * DT; n.vy += (n.fy / n.m - n.vy * drag) * DT;
      if (n.y < -26) { n.vx -= n.vx * 3 * DT; n.vy -= n.vy * 3 * DT; if (!n.wet) { n.wet = true; sim.events.push({ type: 'splash', step: sim.step, x: n.x }); } }
      if (n.roller) {
        n.vy = 0; n.x += n.vx * DT;
        if (n.x > gap + 0.3) { n.x = gap + 0.3; n.vx = 0; }
        if (n.x < gap - 0.7) n.roller = false; // slipped off its bearing
        continue;
      }
      n.x += n.vx * DT; n.y += n.vy * DT;
      if (n.x > 0 ? (n.x < gap / 2 ? n.y < -0.6 : n.y < level.rise - 0.6) : n.y < -0.6) {
        if (n.x < 0.2) { n.x = 0.2; n.vx = 0; } else if (n.x > gap - 0.2) { n.x = gap - 0.2; n.vx = 0; }
        const g = ground(n.x, level) + 0.2;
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
export function judge(design, level, stopOnFail = true) {
  const s = createSim(design, level);
  while (!s.done && !(stopOnFail && s.failAt)) s.advance();
  return { won: s.won, cost: cost(design, level), peak: s.peak, time: s.time, sim: s };
}

// Is this a bridge someone could really have drawn on this stage? The server asks before it scores one.
export function legal(design, level) {
  if (!Array.isArray(design) || !design.length || design.length > 140) return false;
  const spots = new Set(level.joints.map((j) => key(j[0], j[1]))), seen = new Set();
  for (const m of design) {
    if (!Array.isArray(m) || m.length !== 5 || !m.slice(0, 4).every(Number.isFinite)) return false;
    const [x1, y1, x2, y2, mat] = m, M = typeof mat === 'string' && mat !== 'road' && Object.hasOwn(MATERIALS, mat) ? MATERIALS[mat] : null, a = key(x1, y1), b = key(x2, y2);
    if (!M || a === b || !spots.has(a) || !spots.has(b) || len(m) > M.max) return false;
    if (isRoad(x1, y1, level) && isRoad(x2, y2, level)) return false;
    if (isAnchor(x1, y1, level) && isAnchor(x2, y2, level)) return false;
    const id = a < b ? a + '|' + b : b + '|' + a; if (seen.has(id)) return false; seen.add(id);
  }
  return true;
}
