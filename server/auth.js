import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { one } from './db.js';
import { fail } from './http.js';

const COOKIE = 'ch_session';
const DAYS = 30;
const isProd = () => Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

function secret() {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (isProd()) throw new Error('JWT_SECRET is not set');
  return 'dev-only-secret-change-me';
}

export const hashPassword = (p) => bcrypt.hash(p, 10);
export const checkPassword = (p, hash) => bcrypt.compare(p, hash);

export function sessionCookie(userId) {
  const token = jwt.sign({ sub: userId }, secret(), { expiresIn: `${DAYS}d` });
  return `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${DAYS * 86400}${isProd() ? '; Secure' : ''}`;
}
export const clearCookie = () => `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${isProd() ? '; Secure' : ''}`;

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export async function currentUser(req, role) {
  const token = readCookie(req, COOKIE);
  if (!token) fail(401, 'Please log in to continue.');
  let payload;
  try {
    payload = jwt.verify(token, secret());
  } catch {
    fail(401, 'Your session has expired. Please log in again.');
  }
  const user = await one('select id, role, name, email, phone from users where id = $1', [payload.sub]);
  if (!user) fail(401, 'Please log in to continue.');
  if (role && user.role !== role) fail(403, `This action is only for ${role}s.`);
  return user;
}

// Best-effort throttle for login attempts (in memory; resets when the server instance restarts).
const attempts = new Map();
export function throttle(key, max = 10, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.reset < now) {
    attempts.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  entry.count += 1;
  if (entry.count > max) fail(429, 'Too many attempts. Try again in a few minutes.');
}
export const clearThrottle = (key) => attempts.delete(key);
