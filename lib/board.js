// The leaderboard. Every function takes `q(text, values)`, which runs one query and returns its rows.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';
import { judge, legal, cost } from '../sim.js';
import { dailyStage, today, shift } from '../days.js';

const rude = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
const sha = (s) => createHash('sha256').update(s).digest('hex');
export class Refuse extends Error { constructor(status, message) { super(message); this.status = status; } }

export const TABLES = [
  `create table if not exists players (id uuid primary key, secret_hash text not null, name text not null, company text not null default '', company_key text not null default '', created_at timestamptz not null default now())`,
  `create unique index if not exists players_name on players (lower(name))`,
  `create table if not exists scores (day date not null, player_id uuid not null references players (id) on delete cascade, cost integer not null, spare integer not null, design jsonb not null, reached_at timestamptz not null default now(), primary key (day, player_id))`,
  `create index if not exists scores_order on scores (day, cost, reached_at)`,
  `create index if not exists scores_player on scores (player_id, day)`,
  `create table if not exists signups (day date not null, source text not null, n integer not null, primary key (day, source))`,
];
// The tables make themselves the first time they are missing. Several queries can notice at once,
// and so can several servers, so setup runs once here and shrugs if another server got there first.
export const selfSetup = (q) => {
  let making = null;
  const make = async () => { for (const t of TABLES) for (let go = 0; ; go++) { try { await q(t, []); break; } catch (e) { if (!['23505', '42P07', '42710', 'XX000'].includes(e?.code) || go > 3) throw e; await new Promise((r) => setTimeout(r, 60 + Math.random() * 120)); } } };
  return async (text, values = []) => {
    try { return await q(text, values); } catch (e) { if (e?.code !== '42P01') throw e; making ??= make().finally(() => (making = null)); await making; return q(text, values); }
  };
};

const tidy = (s, max) => String(s ?? '').normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max);
export const companyKey = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\b(ltd|limited|inc|llc|plc|corp|corporation|gmbh|company|co)\b/g, ' ').replace(/\s+/g, ' ').trim();
function profile(b) {
  const name = tidy(b.name, 24), company = tidy(b.company, 32);
  if ([...name].length < 2 || !/[\p{L}\p{N}]/u.test(name)) throw new Refuse(400, 'Pick a name with at least two letters.');
  if (rude.hasMatch(name) || rude.hasMatch(company)) throw new Refuse(400, 'Pick a different name or company.');
  return { name, company, key: companyKey(company) };
}
async function who(q, b) {
  if (!/^[0-9a-f-]{36}$/.test(b?.id || '') || !/^[0-9a-f]{48}$/.test(b?.secret || '')) throw new Refuse(401, 'Join the board first.');
  const [p] = await q('select id, name, company from players where id = $1 and secret_hash = $2', [b.id, sha(b.secret)]);
  if (!p) throw new Refuse(401, 'That player key is not on the board.'); return p;
}
const okDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d));

export async function join(q, b, source) {
  const p = profile(b), id = randomUUID(), secret = randomBytes(24).toString('hex'), day = today();
  const [s] = await q('insert into signups (day, source, n) values ($1, $2, 1) on conflict (day, source) do update set n = signups.n + 1 returning n', [day, sha(day + (process.env.DATABASE_URL || '') + source).slice(0, 24)]);
  if (s.n > 80) throw new Refuse(429, 'Too many new players from this network today. Try again tomorrow.');
  try { await q('insert into players (id, secret_hash, name, company, company_key) values ($1, $2, $3, $4, $5)', [id, sha(secret), p.name, p.company, p.key]); }
  catch (e) { if (e?.code === '23505') throw new Refuse(409, 'That name is taken. Try another.'); throw e; }
  return { id, secret, name: p.name, company: p.company };
}
export async function edit(q, b) {
  const me = await who(q, b), p = profile(b);
  try { await q('update players set name = $2, company = $3, company_key = $4 where id = $1', [me.id, p.name, p.company, p.key]); }
  catch (e) { if (e?.code === '23505') throw new Refuse(409, 'That name is taken. Try another.'); throw e; }
  return { name: p.name, company: p.company };
}
export async function leave(q, b) { const me = await who(q, b); await q('delete from players where id = $1', [me.id]); return { left: true }; }

// Where one player stands, and how many days they have kept going. One missed day is forgiven.
export async function standing(q, id, day) {
  const [[r], days] = await Promise.all([
    q(`select s.cost, (select count(*)::int from scores where day = $2) as players, (select count(*)::int from scores o where o.day = $2 and (o.cost, o.reached_at) < (s.cost, s.reached_at)) + 1 as rank from scores s where s.day = $2 and s.player_id = $1`, [id, day]),
    q(`select to_char(day, 'YYYY-MM-DD') as day from scores where player_id = $1 and day <= $2 order by day desc limit 400`, [id, day]),
  ]);
  let streak = 0, at = day; for (const d of days) { const gap = (Date.parse(at) - Date.parse(d.day)) / 864e5; if (gap > 2) break; streak++; at = d.day; }
  return { cost: r?.cost ?? null, rank: r?.rank ?? null, players: r?.players ?? null, streak };
}
export async function me(q, b) { const p = await who(q, b), day = okDay(b.day) ? b.day : today(); return { name: p.name, company: p.company, day, ...(await standing(q, p.id, day)) }; }

export async function submit(q, b, now = new Date()) {
  const p = await who(q, b), day = b.day, t = today(now), grace = now.getUTCHours() === 0 && now.getUTCMinutes() < 15;
  if (!okDay(day) || !(day === t || (grace && day === shift(t, -1)))) throw new Refuse(400, 'That canyon has closed. Play today\'s instead.');
  const level = dailyStage(day); if (!legal(b.design, level)) throw new Refuse(400, 'That bridge could not be read.');
  const price = cost(b.design, level); if (price > level.budget) throw new Refuse(400, 'That bridge is over budget.');
  const [old] = await q('select cost from scores where day = $1 and player_id = $2', [day, p.id]);
  if (!old || price < old.cost) {
    // Never trust a claimed price: run the same crossing here.
    const r = judge(b.design, level); if (!r.won) throw new Refuse(422, 'That bridge does not hold.');
    await q(`insert into scores (day, player_id, cost, spare, design) values ($1, $2, $3, $4, $5) on conflict (day, player_id) do update set cost = excluded.cost, spare = excluded.spare, design = excluded.design, reached_at = now() where excluded.cost < scores.cost`,
      [day, p.id, r.cost, Math.max(0, Math.round((1 - r.peak) * 100)), JSON.stringify(b.design)]);
  }
  return { day, ...(await standing(q, p.id, day)) };
}

export async function board(q, day) {
  if (!okDay(day) || day > today() || day < shift(today(), -31)) throw new Refuse(400, 'No board for that day.');
  const [[n], top, companies, [prev]] = await Promise.all([
    q('select count(*)::int as n from scores where day = $1', [day]),
    q('select p.name, p.company, s.cost, s.spare from scores s join players p on p.id = s.player_id where s.day = $1 order by s.cost, s.reached_at limit 100', [day]),
    // A company is ranked by the average of its three cheapest bridges, once three people have played.
    q(`with r as (select p.company_key k, p.company c, s.cost, row_number() over (partition by p.company_key order by s.cost, s.reached_at) i, count(*) over (partition by p.company_key) n from scores s join players p on p.id = s.player_id where s.day = $1 and p.company_key <> '')
       select (array_agg(c order by i))[1] as name, max(n)::int as players, round(avg(cost) filter (where i <= 3))::int as cost from r group by k order by (max(n) >= 3) desc, case when max(n) >= 3 then avg(cost) filter (where i <= 3) end, max(n) desc, min(cost) limit 50`, [day]),
    q('select p.name, p.company, s.cost from scores s join players p on p.id = s.player_id where s.day = $1 order by s.cost, s.reached_at limit 1', [shift(day, -1)]),
  ]);
  return { day, players: n.n, top, companies, yesterday: prev || null };
}
