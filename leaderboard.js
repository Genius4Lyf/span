// The leaderboard screen: joining, sending today's best price, and showing where everyone stands.
import { dailyStage, today, shift } from './days.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'span.me';
// The board lives with the website. Inside Claude there is no server to talk to.
export const online = !window.claude && /^https?:/.test(location.protocol);
let me = null, game, tab = 'today', data = {}, stand = null, busy = false, editing = false;
try { me = JSON.parse(localStorage.getItem(KEY)); if (!me?.id || !me?.secret) me = null; } catch {}
const remember = () => { try { me ? localStorage.setItem(KEY, JSON.stringify(me)) : localStorage.removeItem(KEY); } catch {} };
export const joined = () => !!me;
export const standing = () => stand;

async function call(path, body) {
  let r, j; try { r = await fetch(path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}); j = await r.json(); } catch { throw Object.assign(new Error('The leaderboard cannot be reached right now.'), { offline: true }); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong.'), { status: r.status, closed: j.closed }); return j;
}
const auth = () => ({ id: me.id, secret: me.secret });
const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
export const niceDay = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export function untilNext() { const s = Math.max(0, (Date.parse(shift(today(), 1)) - Date.now()) / 6e4), h = Math.floor(s / 60), m = Math.floor(s % 60); return h ? `${h} h ${m} min` : `${m} min`; }
export function place(s = stand) {
  if (!s?.rank) return ''; const beat = s.players > 1 ? Math.floor((s.players - s.rank) / (s.players - 1) * 100) : 0;
  if (s.rank === 1 && s.players > 1) return `The cheapest of ${plural(s.players, 'builder')} today`;
  return `Number ${s.rank} of ${plural(s.players, 'builder')} today` + (s.players >= 10 && beat ? `, cheaper than ${beat}% of them` : '');
}

// Send today's best if the board does not have it yet. Safe to call at any time.
export async function sync() {
  if (!online || !me) return null; const g = game.mine(); if (!g) return null; const day = g.day;
  if (me.sent?.day === day && me.sent.cost <= g.best && stand?.day === day) return stand;
  try { stand = await call('/api/submit', { ...auth(), day, design: g.design }); me.sent = { day, cost: stand.cost }; remember(); data = {}; return stand; }
  catch (e) { if (e.status === 401) { me = null; remember(); } throw e; }
}

export function open() { tab = 'today'; editing = false; $('bSay').textContent = ''; draw(); refresh(); if (online && me) sync().then((s) => { if (s) { draw(); refresh(true); } else return whoami(); }).catch(() => {}); }
async function whoami() { try { const r = await call('/api/player', { action: 'me', ...auth(), day: today() }); stand = r; me.name = r.name; me.company = r.company; remember(); draw(); } catch (e) { if (e.status === 401) { me = null; remember(); draw(); } } }
async function refresh(force) {
  if (!online) return; const day = tab === 'yesterday' ? shift(today(), -1) : today(); if (data[day] && !force) return draw();
  try { data[day] = await call(`/api/board?day=${day}${force ? `&t=${Date.now()}` : ''}`); data.error = ''; } catch (e) { data.error = e.closed ? 'closed' : e.message; } draw();
}

const row = (n, name, sub, value, mine) => `<li${mine ? ' class="me"' : ''}><b>${n}</b><span>${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><em>${value}</em></li>`;
function draw() {
  const day = tab === 'yesterday' ? shift(today(), -1) : today(), L = dailyStage(day), b = data[day], money = game.money;
  document.querySelectorAll('[data-tab]').forEach((t) => t.setAttribute('aria-pressed', t.dataset.tab === tab));
  $('bLead').textContent = tab === 'yesterday' ? `${L.name}, ${niceDay(day)}. ${b ? plural(b.players, 'builder') + ' finished it.' : ''}` : `${L.name}. ${b ? plural(b.players, 'builder') + ' so far. ' : ''}A new canyon opens in ${untilNext()}.`;
  let html = '';
  if (!online) html = '<p>The leaderboard runs on the website version of Span. You can still play today’s canyon here.</p>';
  else if (data.error) html = `<p>${data.error === 'closed' ? 'The leaderboard opens soon. Your best price today is saved on this device.' : esc(data.error) + ' Your best price is safe on this device.'}</p>`;
  else if (!b) html = '<p>Loading…</p>';
  else if (tab === 'companies') {
    let n = 0; html = b.companies.length ? `<ol>${b.companies.map((c) => (c.players >= 3 ? row(++n, c.name, plural(c.players, 'builder'), money(c.cost)) : row('–', c.name, `Needs ${3 - c.players} more to be ranked`, `${c.players} of 3`))).join('')}</ol>` : '<p>No companies yet. Add yours and be the first.</p>';
  } else html = b.top.length ? `<ol>${b.top.map((p, i) => row(i + 1, p.name, p.company, money(p.cost), me && p.name === me.name)).join('')}</ol>` : `<p>${tab === 'yesterday' ? 'Nobody finished this one.' : 'Nobody has crossed yet today. Be the first.'}</p>`;
  $('bList').innerHTML = html; $('bNote').hidden = tab !== 'companies' || !online;
  $('bWin').hidden = !(tab === 'today' && b?.yesterday); if (b?.yesterday) $('bWin').textContent = `Yesterday’s winner: ${b.yesterday.name}${b.yesterday.company ? `, ${b.yesterday.company}` : ''}, with ${money(b.yesterday.cost)}.`;
  $('bJoin').hidden = !online || (!!me && !editing) || data.error === 'closed'; $('bMe').hidden = !online || !me || editing;
  // With a price waiting to be posted, the name form comes first.
  const first = !me && !!game.mine(), tabs = document.querySelector('#board .seg'); (first ? tabs : $('bSay')).before($('bJoin')); $('bJoin').after($('bKey')); if (first) $('bJoin').after($('bSay')); else $('bKey').after($('bSay'));
  $('jGo').textContent = me ? 'Save' : 'Join the board'; $('jCancel').hidden = !me; $('jHave').hidden = !!me;
  if (me) { $('meName').textContent = me.company ? `${me.name}, ${me.company}` : me.name; $('mePlace').textContent = [place(), stand?.streak > 1 ? `${stand.streak} days in a row` : ''].filter(Boolean).join('. ') || 'Finish today’s canyon to get on the board.'; }
  $('companies').innerHTML = (data[today()]?.companies || []).map((c) => `<option value="${esc(c.name)}">`).join('');
}
const say = (t) => { $('bSay').textContent = t; };
const work = (fn) => async (e) => { e?.preventDefault?.(); if (busy) return; busy = true; say(''); try { await fn(e); } catch (x) { say(x.message); } busy = false; };

export function setup(g) {
  game = g; let sure = 0;
  document.querySelectorAll('[data-tab]').forEach((t) => (t.onclick = () => { tab = t.dataset.tab; draw(); refresh(); }));
  $('bJoin').onsubmit = work(async () => {
    const body = { name: $('jName').value, company: $('jCompany').value };
    if (me) { Object.assign(me, await call('/api/player', { action: 'edit', ...auth(), ...body })); remember(); editing = false; }
    else { me = await call('/api/player', { action: 'join', ...body }); remember(); stand = null; }
    const s = await sync().catch((e) => (say(e.message), null)); if (s) game.onPlace(s); else await whoami(); await refresh(true);
  });
  $('jCancel').onclick = () => { editing = false; draw(); };
  $('jHave').onclick = () => { $('bKey').hidden = !$('bKey').hidden; if (!$('bKey').hidden) $('kIn').focus(); };
  $('bKey').onsubmit = work(async () => { const [id, secret] = $('kIn').value.trim().split('.'), r = await call('/api/player', { action: 'me', id, secret, day: today() }); me = { id, secret, name: r.name, company: r.company }; stand = r; remember(); $('kIn').value = ''; $('bKey').hidden = true; const s = await sync().catch(() => null); if (s) game.onPlace(s); await refresh(true); });
  $('meEdit').onclick = () => { editing = true; $('jName').value = me.name; $('jCompany').value = me.company; draw(); $('jName').focus(); };
  $('meKey').onclick = async () => { const k = `${me.id}.${me.secret}`; try { await navigator.clipboard.writeText(k); say('Player key copied. On your other device, open the leaderboard and choose “I have a player key”. Keep it private.'); } catch { say(`Your player key, keep it private: ${k}`); } };
  $('meLeave').onclick = work(async () => { if (Date.now() - sure > 6000) { sure = Date.now(); say('This removes your name and all your scores for good. Press “Leave the board” again to confirm.'); return; } await call('/api/player', { action: 'leave', ...auth() }); me = stand = null; sure = 0; remember(); say('You have left the board.'); await refresh(true); });
}
