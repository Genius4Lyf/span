import { route } from '../lib/http.js';
import { submit } from '../lib/board.js';
export default route('POST', (q, b) => submit(q, b));
