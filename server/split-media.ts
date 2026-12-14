import { pool } from './db';
import { splitExistingMedia } from './media';

try { console.log('Media files prepared for transfer:',await splitExistingMedia()); }
finally { await pool.end(); }
