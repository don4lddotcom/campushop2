import { routes } from './routes.js';
import { HttpError, fail } from './http.js';

const MAX_BODY = 200 * 1024;

async function readRaw(req) {
  if (typeof req.rawBody === 'string') return req.rawBody;
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString('utf8');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) fail(413, 'Request too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export default async function handler(req, res) {
  const send = (status, payload, headers = {}) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end(JSON.stringify(payload));
  };

  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
    const matches = routes.filter((r) => r.regex.test(path));
    if (!matches.length) fail(404, 'Not found.');
    const route = matches.find((r) => r.method === req.method);
    if (!route) fail(405, 'Method not allowed.');

    const isWebhook = path === '/paystack/webhook';
    let raw = '';
    let body = {};
    if (req.method !== 'GET') {
      const origin = req.headers.origin;
      if (!isWebhook && origin) {
        let host = '';
        try { host = new URL(origin).host; } catch { /* bad origin */ }
        const own = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        if (host !== own) fail(403, 'Request blocked.');
      }
      if (!isWebhook && !/application\/json/i.test(req.headers['content-type'] || '')) fail(415, 'Unsupported content type.');
      raw = await readRaw(req);
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          fail(400, 'Invalid JSON.');
        }
      }
    }

    const cookies = [];
    const ctx = {
      req,
      raw,
      body: body && typeof body === 'object' ? body : {},
      params: route.regex.exec(path).groups || {},
      query: Object.fromEntries(url.searchParams),
      ip: (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim(),
      setCookie: (v) => cookies.push(v),
    };
    const result = await route.handler(ctx);
    send(200, result ?? { ok: true }, cookies.length ? { 'Set-Cookie': cookies } : {});
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message });
    console.error(e);
    return send(500, { error: 'Something went wrong on our side. Please try again.' });
  }
}
