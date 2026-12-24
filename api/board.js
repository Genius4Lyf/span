import { route } from '../lib/http.js';
import { board } from '../lib/board.js';
import { today } from '../days.js';
// Cached for a few seconds, so a busy day costs the database very little.
export default route('GET', (q, _, { query }) => board(q, query.get('day') || today()), 'public, max-age=0, s-maxage=8, stale-while-revalidate=30');
