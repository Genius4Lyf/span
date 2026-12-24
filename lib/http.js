// Shared plumbing for the API routes.
import { neon } from '@neondatabase/serverless';
import { Refuse, selfSetup } from './board.js';

let q = null;
function database() {
  if (q) return q; const url = process.env.DATABASE_URL || process.env.POSTGRES_URL; if (!url) return null;
  const sql = neon(url); return (q = selfSetup((text, values) => sql.query(text, values)));
}
export const route = (method, run, cache) => async (req, res) => {
  const send = (status, body) => { res.statusCode = status; res.setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', status === 200 && cache ? cache : 'no-store'); res.end(JSON.stringify(body)); };
  if (req.method !== method) return send(405, { error: 'Not allowed.' });
  const db = database(); if (!db) return send(503, { error: 'The leaderboard is not open yet.', closed: true });
  try {
    let body = {}; if (method === 'POST') { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Refuse(400, 'Bad request.'); }
    const from = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    send(200, await run(db, body, { from, query: new URL(req.url, 'http://x').searchParams }));
  } catch (e) {
    if (e instanceof Refuse) return send(e.status, { error: e.message });
    if (e instanceof SyntaxError) return send(400, { error: 'Bad request.' });
    console.error(e); send(500, { error: 'The leaderboard had a problem. Try again in a moment.' });
  }
};
