import 'dotenv/config';
import http from 'node:http';
import handler from './router.js';
import { getDb } from './db.js';

// Local development only. Production uses the Vercel function in /api.
if (!process.env.PAYMENTS_MODE) process.env.PAYMENTS_MODE = process.env.PAYSTACK_SECRET_KEY ? 'live' : 'mock';
const port = Number(process.env.API_PORT || 3001);
await getDb(); // start the embedded database before taking requests
http.createServer(handler).listen(port, () => {
  console.log(`CampusHop API on http://localhost:${port} (payments: ${process.env.PAYMENTS_MODE}, database: ${process.env.DATABASE_URL ? 'postgres' : 'embedded PGlite'})`);
});
