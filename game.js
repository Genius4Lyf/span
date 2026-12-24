// SPAN: rules, drawing, scoring and screens.
import { LEVELS, TONNES, MATERIALS, STEPS_PER_SECOND, len, cost as price, isAnchor, isRoad, roadY, createSim } from './sim.js';
import { createStage } from './stage.js';
import { dailyStage, today } from './days.js';
import * as Board from './leaderboard.js';
import { wake, play, setSound, setMusic, setMood, setHeat, engineOn, engineOff, weather } from './sound.js';

const $ = (id) => document.getElementById(id), all = (q) => [...document.querySelectorAll(q)];
const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

// Rank prices are set per stage in sim.js, from the cheapest bridge our own search found.
const TITLES = ['Chief engineer', 'Principal engineer', 'Senior engineer', 'Engineer', 'Graduate engineer'];
let L = LEVELS[0];
const cost = (d) => price(d, L), rankOf = (c, l = L) => l.ranks.findIndex((r) => c <= r);

/* ---------- state ---------- */
// `saves` keeps one record per stage. The stage being played lives directly on S.
const S = { lv: 0, saves: {}, design: [], win: null, undo: [], tool: 'steel', mirror: false, mode: 'title', best: null, runs: 0, from: null, pointer: null, target: null, heat: null, touched: false, noGuide: false, set: { gfx: 'auto', cam: calm ? 'side' : 'film', music: 'on', sfx: 'on' } };
const SAVE = 'span.v2', OLD = 'span.canyon1';
const keep = () => { S.saves[L.id] = { design: S.design, win: S.win, best: S.best, runs: S.runs }; };
const daily = () => S.lv < 0; // today's canyon is stage -1
const stageAt = (i) => (i < 0 ? dailyStage(today()) : LEVELS[i]);
const pack = () => { keep(); return { lv: S.lv, saves: S.saves, tool: S.tool, set: S.set, noGuide: S.noGuide }; };
const valid = (d) => Array.isArray(d) && d.every((m) => Array.isArray(m) && m.length === 5 && MATERIALS[m[4]] && m.slice(0, 4).every(Number.isFinite));
const open = (i) => i <= 0 || !!S.saves[LEVELS[i - 1]?.id]?.best;
function take(i) { S.lv = i; L = stageAt(i); const d = S.saves[L.id] || {}; S.design = valid(d.design) ? d.design : []; S.win = valid(d.win) ? d.win : null; S.best = Number.isFinite(d.best) ? d.best : null; S.runs = d.runs | 0; S.undo = []; S.from = S.target = S.heat = null; S.touched = false; }
function load(d) {
  if (!d) return; if (d.saves && typeof d.saves === 'object') for (const l of LEVELS) if (d.saves[l.id]) S.saves[l.id] = d.saves[l.id];
  if (d.saves) for (const k of Object.keys(d.saves).filter((q) => /^d\d{4}-/.test(q)).sort().slice(-3)) S.saves[k] = d.saves[k];
  if (d.tool === 'erase' || MATERIALS[d.tool]) S.tool = d.tool; if (d.sound === false) S.set.sfx = S.set.music = 'off'; S.noGuide = !!d.noGuide; for (const k in S.set) if (typeof d.set?.[k] === 'string') S.set[k] = d.set[k];
  take(d.lv === -1 || (LEVELS[d.lv] && open(d.lv)) ? d.lv : 0);
}
const store = () => { try { localStorage.setItem(SAVE, JSON.stringify(pack())); } catch {} };
try {
  const now = JSON.parse(localStorage.getItem(SAVE)), old = JSON.parse(localStorage.getItem(OLD));
  // Progress from before there were stages belongs to the first one.
  if (now) load(now); else if (old) load({ ...old, lv: 0, noGuide: old.runs > 0, saves: { 1: { design: old.design, best: old.best, runs: old.runs, win: valid(old.design) && price(old.design, LEVELS[0]) === old.best ? old.design : null } } });
} catch {}

const has = (x, y) => L.joints.some((j) => j[0] === x && j[1] === y);
const same = (a, b) => (a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]) || (a[0] === b[2] && a[1] === b[3] && a[2] === b[0] && a[3] === b[1]);
const over = (x, y) => [L.gap - x, roadY(L.gap - x, L) + y - roadY(x, L)]; // the matching spot on the other bank
const flip = (m) => [...over(m[0], m[1]), ...over(m[2], m[3]), m[4]];

/* ---------- loading ---------- */
const bar = $('bar').firstElementChild; let stage;
try {
  await Promise.race([Promise.all([document.fonts?.load('800 60px "Barlow Condensed"'), document.fonts?.load('700 60px "Barlow Condensed"')]), nap(2500)]).catch(() => {});
  let n = 0; stage = await createStage($('view'), { small, calm, level: L, step: async (v) => { n = Math.max(n, v * 0.8) + 0.03; bar.style.transform = `scaleX(${Math.min(1, 0.1 + n)})`; await nap(16); } });
} catch (e) { window.spanFailed(); throw e; }
bar.style.transform = 'none';
all('[data-mat]').forEach((b) => { const i = b.querySelector('img'); if (i) i.src = stage.thumbs[b.dataset.mat]; }); all('[data-pic]').forEach((i) => (i.src = stage.thumbs[i.dataset.pic]));
const LABEL = { van: 'Van', box: 'Box truck', tanker: 'Tanker', miner: 'Mining truck' }, EMOJI = { van: '🚐', box: '🚚', tanker: '🚛', miner: '🚜' };
function dress() {
  $('convoy').innerHTML = L.trucks.map((t) => `<li data-k="${t.kind}"><img alt="${LABEL[t.kind]}" src="${stage.thumbs[t.kind]}">${TONNES[t.kind]} t</li>`).join('');
  $('where').textContent = L.name; $('cardName').textContent = L.name; $('cardText').textContent = `${L.brief} Budget: ${money(L.budget)}.`; $('windRow').hidden = !L.wind;
}
dress();
$('cells').innerHTML = '<i></i>'.repeat(28);

/* ---------- hints ---------- */
let hintTimer;
function hint(text, bad) { $('hint').textContent = text; $('hint').classList.toggle('bad', !!bad); clearTimeout(hintTimer); if (bad) hintTimer = setTimeout(idleHint, 2600); }
function idleHint() {
  if (S.mode !== 'build') return;
  if (guiding()) return guide();
  if (S.from) hint('Now pick the next dot. Tap the same dot to stop.');
  else if (S.heat) hint('Orange pieces worked hardest on the last run.');
  else if (!S.design.length) hint('Drag from dot to dot to hold up the road.');
  else if (S.runs === 0) hint('Send the trucks whenever you like. Collapses are free.');
  else hint('');
}

/* ---------- guided first bridge ---------- */
// Each step is done when its pieces exist, so undo simply takes the guide back a step.
const GUIDE = [
  ['steel', [[0, -8, 4, -4]], 'Drag from the red dot to the ringed one. Red dots are fixed to rock.'],
  ['steel', [[4, -4, 8, 0]], 'Now up to the road. Mirror is on, so the far bank copies you.'],
  ['steel', [[8, 0, 12, -4], [12, -4, 16, 0]], 'Zigzag under the road. Triangles are what keep a bridge stiff.'],
  ['steel', [[12, -4, 16, -4]], 'Tie the bottom points together in the middle.'],
  ['timber', [[4, -4, 8, -4], [8, -4, 12, -4]], 'Finish the bottom edge in timber. It costs less than half as much.'],
  ['timber', [[4, -4, 4, 0], [8, 0, 8, -4], [12, -4, 12, 0], [16, -4, 16, 0]], 'Add posts, so every stretch of road sits on something.'],
];
let guideOn = false;
const guiding = () => guideOn && S.lv === 0 && S.mode === 'build';
const drawn = (t) => S.design.some((d) => same(d, t));
const guideStep = () => GUIDE.find((g) => g[1].some((t) => !drawn(t)));
const guideTarget = () => guideStep()?.[1].find((t) => !drawn(t));
function guide() {
  const g = guideStep(), swap = g && S.tool !== g[0]; hint(!g ? 'That is a whole bridge. Send the trucks.' : swap ? `Pick ${MATERIALS[g[0]].name} from the bar below.` : g[2]);
  all('.cue').forEach((e) => e.classList.remove('cue')); if (!g) $('go').classList.add('cue'); else if (swap) all('[data-mat]').find((b) => b.dataset.mat === g[0]).classList.add('cue'); $('skip').hidden = false;
}
function endGuide() { guideOn = false; S.noGuide = true; $('skip').hidden = true; all('.cue').forEach((e) => e.classList.remove('cue')); store(); }

/* ---------- design ---------- */
let shownCost = 0;
function refresh() {
  stage.setDesign(S.design, S.heat);
  const c = cost(S.design), d = c - shownCost; shownCost = c; $('cost').textContent = money(c); $('money').classList.toggle('over', c > L.budget);
  $('fund').firstElementChild.style.transform = `scaleX(${c > L.budget ? 1 : 1 - c / L.budget})`;
  $('limit').textContent = c > L.budget ? `${money(c - L.budget)} over budget` : `${money(L.budget - c)} left`; $('bestNow').textContent = S.best && c <= L.budget ? `, best ${money(S.best)}` : '';
  if (d && S.mode === 'build' && S.touched) { const p = $('pop'); p.textContent = (d > 0 ? '+' : '−') + money(Math.abs(d)); p.classList.remove('up'); void p.offsetWidth; p.classList.add('up'); }
  $('undo').disabled = !S.undo.length; $('clear').disabled = !S.design.length; store();
}
function change(next) { S.undo.push(S.design); if (S.undo.length > 80) S.undo.shift(); S.design = next; S.touched = true; refresh(); idleHint(); }
function problem(a, b, mat) {
  if (isRoad(...a, L) && isRoad(...b, L)) return 'The road already runs there.';
  if (isAnchor(...a, L) && isAnchor(...b, L)) return 'Those two dots are both solid rock.';
  if (len([...a, ...b]) > MATERIALS[mat].max) return `${MATERIALS[mat].name} reaches ${Math.floor(MATERIALS[mat].max)} m at most.`;
  return '';
}
function addPiece(a, b) {
  const why = problem(a, b, S.tool) || (guiding() && guideStep() && !guideStep()[1].some((t) => same(t, [...a, ...b])) ? 'Follow the dashed line for now, or skip the guide.' : ''); if (why) { hint(why, true); return false; }
  let next = S.design; const list = [[...a, ...b, S.tool]];
  if (S.mirror) { const f = flip(list[0]); if (!same(f, list[0]) && has(f[0], f[1]) && has(f[2], f[3]) && !problem([f[0], f[1]], [f[2], f[3]], S.tool)) list.push(f); }
  for (const m of list) next = [...next.filter((d) => !same(d, m)), m];
  change(next); play.place(S.tool); return true;
}
function removePiece(i) { const m = S.design[i], f = flip(m); change(S.design.filter((d, j) => j !== i && !(S.mirror && same(d, f)))); play.remove(); }

/* ---------- drawing with finger or mouse ---------- */
const view = $('view'), at = (j) => stage.project(j[0], j[1]);
const grid = () => { const a = stage.project(12, roadY(12, L)), b = stage.project(16, roadY(16, L)); return Math.abs(b[0] - a[0]); };
function nearest(x, y, radius, ok = () => true) {
  let hit = null, d = radius; for (const j of L.joints) { if (!ok(j)) continue; const p = at(j), e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; hit = j; } } return hit;
}
function pieceAt(x, y) {
  let hit = -1, d = small ? 20 : 14;
  S.design.forEach((m, i) => { const a = stage.project(m[0], m[1]), b = stage.project(m[2], m[3]), vx = b[0] - a[0], vy = b[1] - a[1]; const t = Math.min(1, Math.max(0, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy))); const e = Math.hypot(a[0] + vx * t - x, a[1] + vy * t - y); if (e < d) { d = e; hit = i; } });
  return hit;
}
const reach = (j) => S.from && j !== S.from && !problem(S.from, j, S.tool);
let press = null;
view.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return; try { view.setPointerCapture(e.pointerId); } catch {}
  press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, id: e.pointerId, moved: false, fresh: false };
  if (S.mode !== 'build') return;
  if (S.tool === 'erase') { const i = pieceAt(e.clientX, e.clientY); if (i >= 0) removePiece(i); return; }
  const j = nearest(e.clientX, e.clientY, Math.max(24, grid() * 0.5));
  S.pointer = [e.clientX, e.clientY];
  if (!S.from) { S.from = j; press.fresh = true; if (j) S.touched = true; }
});
view.addEventListener('pointermove', (e) => {
  if (S.mode !== 'build') { if (S.mode === 'test' && press && e.pointerId === press.id) { stage.orbit(e.clientX - press.lx, e.clientY - press.ly); press.lx = e.clientX; press.ly = e.clientY; } return; }
  S.pointer = [e.clientX, e.clientY];
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) press.moved = true;
  if (press && S.tool === 'erase') { const i = pieceAt(e.clientX, e.clientY); if (i >= 0) removePiece(i); return; }
  S.target = S.from ? nearest(e.clientX, e.clientY, grid() * 0.62, reach) : null;
});
const lift = (e) => {
  if (!press || e.pointerId !== press.id) return; const p = press; press = null; if (S.mode !== 'build' || S.tool === 'erase') return;
  const j = nearest(e.clientX, e.clientY, Math.max(24, grid() * 0.5)), from = S.from;
  if (e.type === 'pointercancel') { S.from = S.target = null; return; }
  if (!from) return;
  if (p.moved) { // a drag
    const to = nearest(e.clientX, e.clientY, grid() * 0.62, reach) || j;
    if (to && to !== from) addPiece(from, to); else if (!to) { const a = at(from); if (Math.hypot(a[0] - e.clientX, a[1] - e.clientY) > grid() * 1.4) hint(`Let go on a dot. ${MATERIALS[S.tool].name} reaches ${Math.floor(MATERIALS[S.tool].max)} m.`, true); }
    S.from = null;
  } else if (!p.fresh) { // second tap: add it and carry on from there
    if (!j || j === from) S.from = null; else if (addPiece(from, j)) S.from = j;
  }
  S.target = null; if (e.pointerType !== 'mouse') S.pointer = null;
  if (!$('hint').classList.contains('bad')) idleHint();
};
view.addEventListener('pointerup', lift); view.addEventListener('pointercancel', lift);
view.addEventListener('contextmenu', (e) => e.preventDefault());
// Keep the browser from reading a drawn beam as a swipe, which would swallow the next button tap.
for (const t of ['touchstart', 'touchmove', 'touchend']) view.addEventListener(t, (e) => e.preventDefault(), { passive: false });

/* ---------- dots and guide lines ---------- */
const marks = $('marks'), pen = marks.getContext('2d'); let W = 0, H = 0;
function drawMarks(t) {
  pen.setTransform(marks.width / W, 0, 0, marks.height / H, 0, 0); pen.clearRect(0, 0, W, H);
  if (S.mode !== 'build' || !stage.settled() || sheetOpen()) return;
  const g = grid(), r = Math.max(2.6, Math.min(5.5, g * 0.075)), drawing = S.from && S.tool !== 'erase';
  for (const j of L.joints) {
    const p = at(j), rock = isAnchor(...j, L), can = !drawing || reach(j) || j === S.from; pen.globalAlpha = can ? 1 : 0.22;
    pen.beginPath(); pen.arc(p[0], p[1], r * (rock ? 1.55 : 1) + (drawing && can ? 1.2 : 0), 0, 7); pen.fillStyle = rock ? '#f0410f' : '#fff'; pen.fill(); pen.lineWidth = rock ? 2 : 1.3; pen.strokeStyle = rock ? '#fff' : '#160d0acc'; pen.stroke();
  }
  pen.globalAlpha = 1; pen.lineCap = 'round';
  if (drawing) {
    const a = at(S.from); pen.beginPath(); pen.arc(a[0], a[1], r + 7, 0, 7); pen.lineWidth = 3; pen.strokeStyle = '#fff'; pen.stroke();
    if (S.pointer) {
      const b = S.target ? at(S.target) : S.pointer; pen.lineWidth = 7; pen.strokeStyle = '#160d0a99'; line(a, b); pen.lineWidth = 4; pen.strokeStyle = S.target ? '#fff' : '#ffffff88'; pen.setLineDash(S.target ? [] : [2, 9]); line(a, b); pen.setLineDash([]);
      if (S.target) {
        pen.beginPath(); pen.arc(b[0], b[1], r + 9, 0, 7); pen.lineWidth = 3; pen.stroke();
        const m = [...S.from, ...S.target, S.tool], L = len(m); tag((a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 30, `${L.toFixed(1)} m  ${money(L * MATERIALS[S.tool].price)}`);
      }
    }
  }
  const goal = guiding() && !press ? guideTarget() : null;
  if (goal) {
    const a = at(goal), b = at([goal[2], goal[3]]), q = calm ? 1 : Math.min(1, (t % 2.2) / 1.3), c = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]; pen.setLineDash([3, 9]); pen.lineWidth = 6; pen.strokeStyle = '#160d0a88'; line(a, b); pen.lineWidth = 3.5; pen.strokeStyle = '#fff'; line(a, b); pen.setLineDash([]);
    pen.lineWidth = 3; pen.beginPath(); pen.arc(b[0], b[1], r + 8 + (calm ? 0 : Math.sin(t * 5) * 2), 0, 7); pen.stroke(); if (S.tool === guideStep()[0]) { pen.beginPath(); pen.arc(c[0], c[1], 13, 0, 7); pen.fillStyle = '#ffffff66'; pen.fill(); }
  } else if (!guiding() && !drawing && !S.design.length && !S.touched && !calm) { // show the first move
    const k = (t % 2.6) / 1.5, a = at([0, -8]), b = at([4, roadY(4, L) - 4]), q = Math.min(1, k), c = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]; pen.globalAlpha = k > 1 ? Math.max(0, 1 - (k - 1) * 1.6) : 1;
    pen.lineWidth = 5; pen.strokeStyle = '#fff'; line(a, c); pen.beginPath(); pen.arc(c[0], c[1], 13, 0, 7); pen.fillStyle = '#ffffff66'; pen.fill(); pen.lineWidth = 2.5; pen.stroke(); pen.globalAlpha = 1;
  }
}
const line = (a, b) => { pen.beginPath(); pen.moveTo(a[0], a[1]); pen.lineTo(b[0], b[1]); pen.stroke(); };
function tag(x, y, s) { pen.font = '700 15px Barlow, Arial, sans-serif'; const w = pen.measureText(s).width + 18; x = Math.min(W - w / 2 - 6, Math.max(w / 2 + 6, x)); y = Math.max(16, y); pen.fillStyle = '#160d0a'; pen.beginPath(); pen.rect(x - w / 2, y - 14, w, 27); pen.fill(); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText(s, x, y + 1); }

/* ---------- screens ---------- */
const SHEETS = ['how', 'settings', 'sharing', 'stages', 'board']; let opener = null;
const sheetOpen = () => SHEETS.some((k) => !$(k).hidden);
function sheet(id, from) { SHEETS.forEach((k) => ($(k).hidden = k !== id)); if (id) { opener = from || document.activeElement; $('quit').hidden = $('toStages').hidden = $('toBoard').hidden = S.mode === 'title'; if (id === 'stages') stageCards(); if (id === 'board') { Board.open(); $('bPlay').textContent = daily() && S.mode !== 'title' ? 'Back to the canyon' : 'Play today’s canyon'; } $(id).scrollTop = 0; $(id).focus({ preventScroll: true }); } else opener?.focus?.({ preventScroll: true }); }
function screen(m, cut) {
  S.mode = m; document.body.dataset.mode = m; $('title').hidden = m !== 'title'; $('hud').hidden = m !== 'build' && m !== 'test'; $('live').hidden = m !== 'test'; $('result').hidden = m !== 'result';
  for (const k of ['money', 'dock', 'hint', 'home', 'help']) $(k).hidden = m !== 'build'; $('skip').hidden = !guiding(); weather(L.wind > 0); stage.view.style = S.set.cam; stage.mode(m, cut); layout();
}
let sim = null, demo = null, speed = 1, slowLeft = 0, creak = 0, photo = null, firstSnap = null, ended = 0, replaying = false, last = null;
// A plain steel truss for the title screen, so the opening shot shows a working bridge.
const HALF = [[0, 0, 4, -4], [4, 0, 4, -4], [8, 0, 8, -4], [12, 0, 12, -4], [16, 0, 16, -4], [4, -4, 8, -4], [8, -4, 12, -4], [12, -4, 16, -4], [4, 0, 8, -4], [8, 0, 12, -4], [12, 0, 16, -4]].map((m) => [...m, 'steel']);
const DEMO = [...HALF, ...HALF.filter((m) => m[0] !== 16).map(flip)];
const showpiece = () => S.win || (S.lv === 0 ? DEMO : null);
function titleShow() { const d = showpiece(); if (!d) { demo = null; stage.setDesign(S.design); return; } stage.setDesign(d); demo = createSim(d, L); for (let i = 0; i < 960 * 5; i++) demo.advance(); stage.startRun(demo); }
/* moving between stages */
let busy = false;
async function goTo(i) {
  if (busy || !open(i)) return; busy = true; sheet(null); engineOff(); const v = $('veil'); const to = stageAt(i); $('vNum').textContent = i < 0 ? `Today’s canyon, ${Board.niceDay(to.day)}` : `Stage ${to.id}`; $('vName').textContent = to.name; $('vText').textContent = to.brief; v.hidden = false; v.classList.remove('gone'); play.start(); setMood('build'); await nap(calm ? 60 : 480);
  const t0 = performance.now(); store(); sim = demo = null; take(i); dress(); shownCost = 0; $('vBar').style.transform = 'scaleX(.05)';
  try { await stage.setLevel(L, async (q) => { $('vBar').style.transform = `scaleX(${q})`; await nap(16); }); } catch (e) { console.error(e); }
  $('vBar').style.transform = 'none'; toBuild(); stage.view.cut = true; prev = performance.now(); await nap(Math.max(0, 2100 - (performance.now() - t0))); v.classList.add('gone'); await nap(700); v.hidden = true; busy = false;
}
const playDaily = () => { if (busy) return; if (daily() && L.day === today()) { sheet(null); if (S.mode !== 'build') { play.start(); toBuild(true); } } else goTo(-1); };
function stageCards() {
  const d0 = stageAt(-1); $('dName').textContent = d0.name; $('dText').textContent = `${d0.brief} New one in ${Board.untilNext()}.`;
  keep(); $('cards').innerHTML = LEVELS.map((l, i) => { const d = S.saves[l.id], on = open(i), k = d?.best ? rankOf(d.best, l) : -1;
    return `<button class="stage" data-i="${i}" ${on ? '' : 'disabled'}><img alt="" src="stage-${l.id}.jpg" loading="lazy"><span><b>${l.id}. ${l.name}</b><small>${on ? l.brief : `Finish ${LEVELS[i - 1].name} to open this`}</small>${k >= 0 ? `<em>${money(d.best)}, ${TITLES[k].toLowerCase()}</em><i class="pips">${TITLES.map((_, n) => `<u${n < TITLES.length - k ? ' class="on"' : ''}></u>`).join('')}</i>` : on ? '<em>Not finished yet</em>' : ''}</span></button>`; }).join('');
  all('.stage').forEach((b) => (b.onclick = () => { const i = +b.dataset.i; play.click(); if (i === S.lv) { sheet(null); if (S.mode !== 'build') { play.start(); toBuild(true); } } else goTo(i); }));
}
function toTitle(cut) {
  sim = null; engineOff(); sheet(null); screen('title', cut); titleShow(); setMood('title');
  keep(); const done = LEVELS.filter((l) => S.saves[l.id]?.best).length, t = stageAt(-1); $('play').textContent = daily() ? 'Play today’s canyon' : done || S.design.length ? 'Continue' : 'Start building'; $('mDaily').hidden = daily(); $('mDaily').textContent = `Today’s canyon: ${t.name}`;
  $('mine').innerHTML = daily() ? `${L.name}. ${S.best ? `Your best: <b>${money(S.best)}</b>` : L.brief}` : done || S.lv ? `Stage ${L.id}, ${L.name}. <b>${done} of ${LEVELS.length}</b> finished` : `${LEVELS.length} stages`;
}
function toBuild(intro) {
  if (sim && !replaying) { S.heat = new Map(); S.design.forEach((m, i) => S.heat.set(m.join(), sim.members[sim.road + i].peak)); }
  const was = S.mode; sim = demo = null; engineOff(); $('convoy').querySelectorAll('li').forEach((l) => delete l.dataset.s); guideOn = S.lv === 0 && !S.noGuide && !S.best && (guideOn || !S.design.length); if (guideOn) { S.mirror = true; $('mirror').setAttribute('aria-pressed', true); if (!S.design.length) setTool('steel'); } screen('build', false); S.touched = S.touched && was !== 'title'; refresh(); idleHint(); setMood('build');
  if (intro && !calm) { const c = $('card'); c.hidden = false; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; $('hud').animate([{ opacity: 0 }, { opacity: 0, offset: 0.62 }, { opacity: 1 }], { duration: 3100 }); setTimeout(() => (c.hidden = true), 3000); }
}
function send(again) {
  const c = cost(S.design); if (c > L.budget) { hint(`${money(c - L.budget)} over budget. Take something out first.`, true); play.remove(); return; }
  if (guiding() && guideStep()) { hint('Finish the dashed pieces first, or skip the guide.', true); return; }
  all('.cue').forEach((e) => e.classList.remove('cue')); wake(); replaying = again === true; S.from = S.target = null; if (!replaying) { S.runs++; store(); photo = null; } sim = createSim(S.design, L); demo = null; slowLeft = 0; firstSnap = null; ended = 0; runTest.left = 0;
  $('convoy').querySelectorAll('li').forEach((l) => delete l.dataset.s); stage.setDesign(S.design); screen('test', true); stage.startRun(sim); $('cam').textContent = S.set.cam === 'film' ? 'Side view' : 'Film view'; $('stop').textContent = replaying ? 'Skip' : 'Stop'; engineOn(); play.start(); setMood('test');
}
const mark = (kind, s) => { const l = $('convoy').querySelector(`[data-k=${kind}]`); if (l) l.dataset.s = s; };
function heard(events) {
  for (const e of events) {
    if (e.type === 'thunder') { play.thunder(); continue; } if (S.mode === 'title') continue;
    if (e.type === 'snap') { play.snap(e.mat); if (!firstSnap) { firstSnap = e; if (!calm) slowLeft = 1.2; } }
    if (e.type === 'fall') { mark(e.kind, 'lost'); play.crash(); if (sim.trucks.filter((t) => t.falling).length === 1) { setMood('fail'); if (!calm) slowLeft = 2.2; } }
    if (e.type === 'splash' && e.big) play.splash(); if (e.type === 'crash') play.crash(); if (e.type === 'boom') { play.boom(); if (!calm) slowLeft = 1.4; }
    if (e.type === 'across') { mark(e.kind, 'across'); play.across(); }
  }
}
let gaugeAt = 0, shownLoad = 0;
function gauge(v, dt) {
  shownLoad += (v - shownLoad) * Math.min(1, dt * (v > shownLoad ? 14 : 4)); gaugeAt -= dt; if (gaugeAt > 0) return; gaugeAt = 0.06; if (L.wind) $('windBar').style.transform = `scaleX(${sim.gust.toFixed(2)})`; const p = Math.min(100, Math.round(shownLoad * 100)), k = $('cells').children, n = Math.round(shownLoad * k.length);
  $('load').textContent = sim.failAt ? 'Lost' : p + '%'; $('loadText').textContent = sim.failAt ? '' : 'of breaking strength'; $('live').classList.toggle('hot', p > 78 || !!sim.failAt); for (let i = 0; i < k.length; i++) k[i].className = i < n ? 'on' + (i > 23 ? ' max' : i > 16 ? ' hi' : '') : '';
}
function runTest(dt) {
  const rate = slowLeft > 0 ? 0.24 : speed; slowLeft = Math.max(0, slowLeft - dt); const sdt = Math.min(dt, 0.05) * rate;
  runTest.left += sdt * STEPS_PER_SECOND; let n = Math.floor(runTest.left); runTest.left -= n; while (n-- > 0) sim.advance();
  let top = 0; for (const m of sim.members) if (!m.broken && m.ratio > top) top = m.ratio; if (S.mode === 'test') { gauge(top, dt); setHeat(Math.min(1, top)); }
  creak -= dt; if (top > 0.72 && creak < 0 && !sim.failAt) { play.creak(top); creak = 0.25 + Math.random() * 0.5; }
  const back = sim.trucks[sim.trucks.length - 1];
  if (!photo && ((!sim.failAt && back.x > L.gap * 0.72) || (sim.failAt && sim.step - sim.failAt > 700))) photo = stage.photo(1200, 630);
  if (sim.done && S.mode === 'test') { ended += dt; if (ended > (sim.won ? 0.8 : 0.4)) replaying ? showResult() : finish(); }
  return sdt;
}
const NAMES = { van: 'van', box: 'box truck', tanker: 'tanker', miner: 'mining truck' };
function finish() {
  const won = sim.won, c = cost(S.design), home = sim.trucks.filter((t) => t.across).length, spare = Math.max(0, Math.round((1 - sim.peak) * 100)), isBest = won && S.best && c < S.best, broke = sim.members.filter((m) => m.broken).length;
  const opens = won && !daily() && !S.best && LEVELS[S.lv + 1];
  if (won) { if (!S.best || c <= S.best) { S.best = c; S.win = S.design; } endGuide(); store(); }
  let text;
  if (won) text = broke ? `All three trucks made it, and ${broke} ${broke === 1 ? 'piece' : 'pieces'} broke on the way.` : `All three trucks are across, with ${spare}% strength to spare.`;
  if (opens) text += ` ${opens.name} is now open.`; else if (won && S.lv === LEVELS.length - 1) text += ' That was the last stage. Every canyon is crossed.';
  if (!won) {
    const t = sim.trucks.find((k) => k.falling), who = t ? `The ${NAMES[t.kind]} went in.` : 'The convoy never made it.';
    let why = S.design.length ? 'The road sagged until it folded. Add triangles under the low spots.' : 'Nothing was holding the road up.';
    if (firstSnap) { const place = firstSnap.x < L.gap / 3 ? 'near the left bank' : firstSnap.x > L.gap * 2 / 3 ? 'near the right bank' : 'in the middle', n = firstSnap.mat === 'road' ? 'the road' : MATERIALS[firstSnap.mat].name.toLowerCase(), steel = firstSnap.mat === 'steel';
      const tip = firstSnap.mat === 'road' ? 'Give it more support from below or above.' : firstSnap.pull ? (steel ? 'Share the load with another piece.' : firstSnap.mat === 'cable' ? 'Use steel there, or add a second path.' : 'Cable or steel would hold more.') : steel ? 'Make it shorter, or add another path to the rock.' : 'Make it shorter, or use steel.';
      why = `First to go: ${n} ${place}, ${firstSnap.pull ? 'pulled apart' : 'crushed'}. ${tip}`; }
    text = `${who} ${why}`;
  }
  const lights = sim.trucks.map((t) => EMOJI[t.kind] + (t.across ? '✅' : '💥')).join(' '), k = rankOf(c);
  last = { won, c, k, text, title: won ? (isBest ? 'New best' : 'It holds') : 'Into the river', pic: card(won, c, spare, broke, home),
    words: won ? `${heading()}\n${lights}\nI got all three trucks across for ${money(c)}${broke ? '' : ` with ${spare}% strength to spare`}. Rank: ${TITLES[k].toLowerCase()}.\nCan you do it cheaper?${link()}` : `${heading()}\n${lights}\nMy ${money(c)} bridge is now in the river. ${home} of 3 trucks made it.\nCan you do better?${link()}` };
  if (won && daily()) sendScore();
  $('shot').src = last.pic.toDataURL('image/jpeg', 0.9); showResult(true);
}
const heading = () => (daily() ? `Span daily, ${Board.niceDay(L.day)}: ${L.name}` : `Span, stage ${L.id}: ${L.name}`);
const link = () => (Board.online ? `\n${location.origin}/${daily() ? '?daily' : ''}` : '');
// Put today's price on the board, then show where it landed.
function onPlace(s) { if (S.mode === 'result' && daily() && s) { $('place').textContent = Board.place(s) + '.'; $('place').hidden = false; $('next').textContent = 'See the leaderboard'; } if (last && daily() && s?.rank) last.placed = `Number ${s.rank} of ${s.players} today.`; }
function sendScore() { store(); if (Board.online && Board.joined()) Board.sync().then(onPlace).catch((e) => { $('place').textContent = e.message + ' Your price is saved and will be sent later.'; $('place').hidden = false; }); }
function showResult(fresh) {
  engineOff(); const { won, c, k } = last; screen('result', false); setMood(won ? 'title' : 'fail'); if (won && fresh) play.win();
  $('rTitle').textContent = last.title; $('rText').textContent = last.text; $('rCost').hidden = $('rank').hidden = !won; const board = won && daily() && Board.online, next = board || (won && !daily() && LEVELS[S.lv + 1]); $('next').hidden = !next; if (next) $('next').textContent = board ? (Board.joined() ? 'See the leaderboard' : 'Put my name on the board') : `Next: ${next.name}`; $('place').hidden = !(board && Board.standing()?.day === L.day && !fresh); $('again').className = next ? 'alt' : 'go'; $('again').textContent = won ? 'Make it cheaper' : 'Fix the bridge';
  if (won) {
    $('rName').textContent = TITLES[k]; $('rNext').textContent = k ? `Next rank: ${TITLES[k - 1].toLowerCase()}, at ${money(L.ranks[k - 1])} or less` : 'The top rank on this stage'; $('pips').innerHTML = TITLES.map((r, i) => `<i${i < TITLES.length - k ? ' class="on"' : ''}></i>`).join('');
    const t0 = performance.now(), roll = () => { const q = calm || !fresh ? 1 : Math.min(1, (performance.now() - t0) / 1100); $('rCost').textContent = money(c * (1 - Math.pow(1 - q, 4))); if (q < 1) requestAnimationFrame(roll); else $('rCost').textContent = money(c); }; roll();
  }
  $('result').scrollTop = 0; $('result').focus({ preventScroll: true });
}
function card(won, c, spare, broke, over) {
  const k = document.createElement('canvas'); k.width = 1200; k.height = 630; const x = k.getContext('2d'); if (photo) x.drawImage(photo, 0, 0);
  let g = x.createLinearGradient(0, 300, 0, 630); g.addColorStop(0, '#160d0a00'); g.addColorStop(1, '#160d0ae6'); x.fillStyle = g; x.fillRect(0, 300, 1200, 330); g = x.createLinearGradient(0, 0, 0, 170); g.addColorStop(0, '#160d0a99'); g.addColorStop(1, '#160d0a00'); x.fillStyle = g; x.fillRect(0, 0, 1200, 170);
  const f = (w, s) => (x.font = `${w} ${s}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`); x.fillStyle = '#f6f1e7'; x.strokeStyle = '#f6f1e7'; x.save(); x.translate(50, 40); x.scale(0.42, 0.42); x.lineWidth = 25; x.miterLimit = 6;
  for (const d of ['M108 32.5H37.500V75H95.500V117.500H16', 'M152.500 130V32.500H217.500V80H152']) x.stroke(new Path2D(d)); x.fill(new Path2D('M284 20H314L366 130H338L299 48 260 130H232ZM379 130V20H405L455 88V20H480V130H454L404 62V130Z')); x.strokeStyle = '#f0410f'; x.lineWidth = 9; x.lineJoin = 'round'; x.stroke(new Path2D('M262 118H336L317 84 299 112 281 84Z')); x.restore();
  f(600, 30); x.textAlign = 'right'; x.fillText(daily() ? `${Board.niceDay(L.day)}, ${L.name}` : `Stage ${L.id}, ${L.name}`, 1150, 84); x.textAlign = 'left'; f(800, 132); x.fillText(won ? money(c) : 'Into the river', 50, 548); f(600, 34); x.fillText(won ? (broke ? 'All three trucks across, barely' : `Three trucks across, ${spare}% strength to spare`) : `A ${money(c)} bridge. ${over} of 3 trucks made it`, 54, 594);
  if (won) { const t = TITLES[rankOf(c)]; f(700, 40); const w = x.measureText(t).width + 52; x.fillStyle = '#f0410f'; x.fillRect(1150 - w, 534, w, 64); x.fillStyle = '#fff'; x.fillText(t, 1150 - w + 26, 580); }
  return k;
}

/* ---------- buttons ---------- */
document.addEventListener('pointerdown', wake, true); document.addEventListener('keydown', wake, true);
all('button').forEach((b) => { b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') play.hover(); }); b.addEventListener('click', () => { if (!b.dataset.mat) play.click(); }); });
function setTool(t) { S.tool = t; S.from = S.target = null; all('[data-mat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mat === t)); store(); if (S.mode === 'build') idleHint(); }
all('[data-mat]').forEach((b) => b.addEventListener('click', () => { play.click(); setTool(b.dataset.mat); }));
$('play').onclick = () => { if (daily()) return playDaily(); play.start(); toBuild(true); }; $('mStages').onclick = (e) => sheet('stages', e.currentTarget); $('toStages').onclick = () => sheet('stages', $('home')); $('help').onclick = (e) => sheet('how', e.currentTarget); $('next').onclick = (e) => (daily() ? sheet('board', e.currentTarget) : goTo(S.lv + 1)); $('mDaily').onclick = $('dCard').onclick = playDaily; $('mBoard').onclick = (e) => sheet('board', e.currentTarget); $('toBoard').onclick = () => sheet('board', $('home')); $('bPlay').onclick = playDaily; $('skip').onclick = () => { endGuide(); idleHint(); }; $('mHow').onclick = (e) => sheet('how', e.currentTarget); $('mSet').onclick = $('home').onclick = (e) => sheet('settings', e.currentTarget); $('quit').onclick = () => toTitle(true);
all('[data-close]').forEach((b) => (b.onclick = () => sheet(null)));
$('mirror').onclick = () => { S.mirror = !S.mirror; $('mirror').setAttribute('aria-pressed', S.mirror); hint(S.mirror ? 'Mirror on: each piece is copied to the other bank where it fits.' : 'Mirror off.'); hintTimer = setTimeout(idleHint, 2600); };
const undo = () => { if (S.undo.length) { S.design = S.undo.pop(); S.from = null; refresh(); play.remove(); idleHint(); } };
$('undo').onclick = undo; $('clear').onclick = () => { if (S.design.length) { S.heat = null; S.from = null; change([]); play.remove(); } };
$('go').onclick = () => send(); $('again').onclick = () => toBuild(); $('replay').onclick = () => send(true); $('stop').onclick = () => (replaying ? showResult() : toBuild());
$('fast').onclick = () => { speed = speed === 1 ? 2 : 1; $('fast').setAttribute('aria-pressed', speed === 2); };
$('cam').onclick = () => { const film = stage.view.style !== 'film' || stage.view.manual; stage.view.manual = false; stage.view.dy = stage.view.dp = 0; stage.view.style = film ? 'film' : 'side'; stage.view.cut = true; $('cam').textContent = film ? 'Side view' : 'Film view'; };
function applySettings() {
  all('[data-set]').forEach((s) => s.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', S.set[s.dataset.set] === b.dataset.v)));
  setSound(S.set.sfx === 'on'); setMusic(S.set.music === 'on'); const g = S.set.gfx === 'auto' ? null : S.set.gfx; if (g && stage.level !== g) stage.setQuality(g); store();
}
all('[data-set] button').forEach((b) => b.addEventListener('click', () => { const k = b.parentElement.dataset.set; S.set[k] = b.dataset.v; if (k === 'gfx' && b.dataset.v === 'auto') stage.setQuality(small ? 'balanced' : 'high'); applySettings(); }));
if (!document.documentElement.requestFullscreen) $('fsRow').hidden = true;
$('fs').onclick = async () => { try { document.fullscreenElement ? await document.exitFullscreen() : await document.documentElement.requestFullscreen(); } catch { $('fs').textContent = 'Not available here'; } };
document.addEventListener('fullscreenchange', () => ($('fs').textContent = document.fullscreenElement ? 'Turn off' : 'Turn on'));
$('share').onclick = (e) => { $('words').textContent = last.placed ? last.words.replace('\nCan you', `\n${last.placed}\nCan you`) : last.words; $('copy').textContent = 'Copy text'; $('save').hidden = !downloads; sheet('sharing', e.currentTarget); };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('words').textContent); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Select the text above'; } };
let downloads = null; Promise.resolve(window.claude?.use?.('downloads')).then((d) => { if (window.claude) downloads = d || null; $('save').hidden = !downloads; }).catch(() => {});
// On an ordinary website the browser saves the file itself. Inside Claude, the page has to ask Claude to do it.
if (!window.claude) downloads = { async save({ filename, data }) { const a = document.createElement('a'), url = URL.createObjectURL(data); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); } };
$('save').onclick = () => last.pic.toBlob(async (b) => { try { await downloads.save({ filename: `span-${daily() ? L.day : `stage-${L.id}`}.png`, data: b }); $('save').textContent = 'Saved'; } catch { $('save').textContent = 'Not saved'; } setTimeout(() => ($('save').textContent = 'Save picture'), 2200); }, 'image/png');
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (sheetOpen()) sheet(null); else if (S.mode === 'test') $('stop').click(); else if (S.from) { S.from = null; idleHint(); } else if (S.mode === 'build') sheet('settings', $('home')); return; }
  if (S.mode !== 'build' || sheetOpen() || /INPUT|TEXTAREA/.test(e.target.tagName)) return; const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undo(); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = { 1: 'timber', 2: 'steel', 3: 'cable', 4: 'erase', e: 'erase' }[k]; if (t) setTool(t); if (k === 'm') $('mirror').click(); if (k === 'g') send();
});

/* ---------- size and loop ---------- */
function layout() {
  W = document.documentElement.clientWidth; H = document.documentElement.clientHeight; const r = Math.min(devicePixelRatio || 1, 2); if (marks.width !== Math.round(W * r) || marks.height !== Math.round(H * r)) { marks.width = Math.round(W * r); marks.height = Math.round(H * r); }
  const low = H < 480; let top = 0, bottom = 0; if (S.mode === 'build') { top = low ? 26 : $('convoy').getBoundingClientRect().bottom + 4; bottom = H - $('dock').getBoundingClientRect().top + (low ? 10 : 50); }
  stage.resize(W, H, top, bottom);
}
new ResizeObserver(layout).observe(document.documentElement);
let prev = 0;
function frame(now, step) {
  const ms = step ?? Math.min(250, now - prev); prev = now; const dt = Math.min(ms, 100) / 1000; let sdt = 0;
  if (sim) sdt = runTest(dt);
  else if (demo) { sdt = Math.min(dt, 0.05); demoLeft += sdt * STEPS_PER_SECOND; let n = Math.floor(demoLeft); demoLeft -= n; while (n-- > 0) demo.advance(); if (demo.done && demo.trucks[2].x > L.gap + 45) { const d = showpiece(); demo = createSim(d, L); stage.setDesign(d); stage.startRun(demo); } }
  heard(stage.update(dt, sdt)); stage.render(); drawMarks(now / 1000); if (step == null) stage.pace(ms, S.set.gfx === 'auto');
}
let demoLeft = 0;
const loop = (now) => { if (window.spanTest?.hold !== true) frame(now); requestAnimationFrame(loop); };

Board.setup({ money, onPlace, mine: () => { keep(); const t = today(), d = S.saves[`d${t}`]; return d?.best && valid(d.win) ? { day: t, best: d.best, design: d.win } : null; } });

const hot = window.claude?.hot; hot?.snapshot?.(() => ({ ...pack(), at: S.mode }));
async function start(d) {
  if (d?.saves) { const was = L; load(d); if (L !== was) { await stage.setLevel(L, async () => {}); dress(); } }
  // A shared daily link opens straight on today's canyon.
  if (!d?.saves && new URLSearchParams(location.search).has('daily') && !daily()) { store(); take(-1); await stage.setLevel(L, async () => {}); dress(); }
  setTool(S.tool); applySettings(); toTitle(true); Board.sync().catch(() => {}); if (d?.at && d.at !== 'title') toBuild();
  window.spanTest = { hold: window.spanTest?.hold, S, stage, frame, send, toBuild, toTitle, goTo, refresh, get L() { return L; }, get sim() { return sim; } };
  requestAnimationFrame((n) => { prev = n; loop(n); setTimeout(() => { $('boot').classList.add('gone'); setTimeout(() => ($('boot').hidden = true), 1200); }, 350); });
}
hot?.ready ? hot.ready(start) : start(hot?.data);
document.fonts?.ready.then(layout);
