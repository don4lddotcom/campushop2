// Creates the tables in your Postgres database. Usage: DATABASE_URL=... npm run db:setup
import 'dotenv/config';
import fs from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL first (your Postgres connection string).');
  process.exit(1);
}
const u = new URL(url);
const local = ['localhost', '127.0.0.1'].includes(u.hostname);
u.searchParams.delete('sslmode');
const client = new pg.Client({ connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: false } });
await client.connect();
await client.query(fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
await client.end();
console.log('Database ready.');
