import { route } from '../lib/http.js';
import { join, edit, leave, me, Refuse } from '../lib/board.js';
export default route('POST', (q, b, { from }) => {
  if (b.action === 'join') return join(q, b, from); if (b.action === 'edit') return edit(q, b); if (b.action === 'leave') return leave(q, b); if (b.action === 'me') return me(q, b);
  throw new Refuse(400, 'Bad request.');
});
