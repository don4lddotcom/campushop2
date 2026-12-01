// Demo "backend" that runs entirely in the browser. Data lives in localStorage, so two tabs in the same
// browser (for example one student and one rider) see the same rides. Nothing is sent to a server.
import { PICKUPS, DROPOFFS, TIMES, SERVICE_CHARGE } from '../shared/pricing.js';

const KEY = 'campushop.demo.v2';
const SESSION = 'campushop.demo.session';
const DEMO_STUDENT = 'demo.student@campushop.demo';
const DEMO_RIDER = 'demo.rider@campushop.demo';

export const BANKS = [
  { name: 'Access Bank', code: '044' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'Guaranty Trust Bank', code: '058' },
  { name: 'Kuda Bank', code: '50211' },
  { name: 'OPay', code: '999992' },
  { name: 'United Bank for Africa', code: '033' },
  { name: 'Zenith Bank', code: '057' },
];

class DemoError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new DemoError(status, message);
};

const fresh = () => ({ seq: { user: 0, ride: 0, ledger: 0, wd: 0 }, users: [], rides: [], declines: [], ledger: [], withdrawals: [] });
function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || fresh();
  } catch {
    return fresh();
  }
}
const save = (db) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch { /* storage full or blocked */ }
};
const nextId = (db, k) => {
  db.seq[k] += 1;
  return db.seq[k];
};
const now = () => new Date().toISOString();
const sessionId = () => Number(sessionStorage.getItem(SESSION)) || null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function str(v, min, max, label) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) fail(400, `${label} must be ${min} to ${max} characters.`);
  return s;
}
const firstName = (n) => String(n || '').split(' ')[0];
const ACTIVE_LIVE = ['accepted', 'arrived', 'in_progress'];

function me(db, role) {
  const u = db.users.find((x) => x.id === sessionId());
  if (!u) fail(401, 'Please log in to continue.');
  if (role && u.role !== role) fail(403, `This action is only for ${role}s.`);
  return u;
}
const publicUser = (u) => ({ id: u.id, role: u.role, name: u.name, email: u.email, phone: u.phone });

function driverStats(db, id) {
  const rated = db.rides.filter((r) => r.driver_id === id && r.rating);
  const rating = rated.length ? Math.round((rated.reduce((s, r) => s + r.rating, 0) / rated.length) * 10) / 10 : null;
  const trips = db.rides.filter((r) => r.driver_id === id && r.status === 'completed').length;
  return { rating, trips };
}
function view(db, r) {
  const d = r.driver_id ? db.users.find((u) => u.id === r.driver_id) : null;
  const live = ACTIVE_LIVE.includes(r.status);
  const stats = d ? driverStats(db, d.id) : { rating: null, trips: 0 };
  return {
    id: r.id, pickup: r.pickup, dropoff: r.dropoff, time: r.pickup_time, fare: r.fare, service_charge: r.service_charge, total: r.total,
    status: r.status, refund_status: r.refund_status, backup_notice: r.backup_notice, rating: r.rating, created_at: r.created_at,
    completed_at: r.completed_at, driver_id: r.driver_id,
    driver_name: d?.name ?? null, driver_phone: live && d ? d.phone : null, driver_plate: d?.plate ?? null, driver_vehicle: d?.vehicle ?? null,
    driver_rating: stats.rating, driver_trips: stats.trips,
  };
}
const balanceOf = (db, id) => db.ledger.filter((l) => l.driver_id === id).reduce((s, l) => s + l.amount, 0);
const busyDriver = (db, id) => db.rides.find((r) => r.driver_id === id && ACTIVE_LIVE.includes(r.status));

function ensureDemoUser(db, role) {
  const email = role === 'driver' ? DEMO_RIDER : DEMO_STUDENT;
  let u = db.users.find((x) => x.email === email);
  if (!u) {
    u = {
      id: nextId(db, 'user'), role, name: role === 'driver' ? 'Demo Rider' : 'Demo Student', email, phone: '08000000000', password: '',
      plate: 'DEMO-123-AB', vehicle: 'Keke', online: true, cancels: 0,
    };
    db.users.push(u);
  }
  return u;
}

function creditTrip(db, ride) {
  db.ledger.push({ id: nextId(db, 'ledger'), driver_id: ride.driver_id, ride_id: ride.id, kind: 'earning', amount: ride.fare, note: `Fare for ride #${ride.id}`, created_at: now() });
}

// ---------- routes ----------
const routes = [];
const add = (method, path, handler) => routes.push({ method, regex: new RegExp(`^${path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler });

add('POST', '/auth/signup', ({ db, body }) => {
  const role = body.role;
  if (!['student', 'driver'].includes(role)) fail(400, 'Choose whether you are a student or a driver.');
  const name = str(body.name, 2, 80, 'Name');
  const email = str(body.email, 3, 120, 'Email').toLowerCase();
  if (!EMAIL.test(email)) fail(400, 'Enter a valid email address.');
  const phone = str(body.phone, 7, 20, 'Phone number');
  if (phone.replace(/\D/g, '').length < 10) fail(400, 'Enter a phone number with at least 10 digits.');
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8) fail(400, 'Password must be at least 8 characters.');
  if (db.users.some((u) => u.email === email)) fail(409, 'An account with this email already exists. Log in instead.');
  const user = { id: nextId(db, 'user'), role, name, email, phone, password, plate: '', vehicle: 'Keke', online: false, cancels: 0 };
  if (role === 'driver') {
    user.plate = str(body.plate, 5, 15, 'Plate number').toUpperCase();
    user.vehicle = ['Keke', 'Tricycle'].includes(body.vehicle) ? body.vehicle : 'Keke';
  }
  db.users.push(user);
  sessionStorage.setItem(SESSION, String(user.id));
  return { user: publicUser(user) };
});

add('POST', '/auth/login', ({ db, body }) => {
  const email = String(body.email || '').trim().toLowerCase();
  const u = db.users.find((x) => x.email === email && x.password && x.password === body.password);
  if (!u) fail(401, 'Incorrect email or password.');
  sessionStorage.setItem(SESSION, String(u.id));
  return { user: publicUser(u) };
});
add('POST', '/auth/logout', () => {
  sessionStorage.removeItem(SESSION);
  return { ok: true };
});
add('GET', '/auth/me', ({ db }) => {
  const u = db.users.find((x) => x.id === sessionId());
  return { user: u ? publicUser(u) : null };
});

// ----- students -----
add('POST', '/rides', ({ db, body }) => {
  const u = me(db, 'student');
  const pickup = PICKUPS.find((p) => p.id === body.pickup_id);
  const dropoff = DROPOFFS.find((d) => d === body.dropoff);
  const time = TIMES.find((t) => t === body.time);
  if (!pickup || !dropoff || !time) fail(400, 'Choose a valid pickup, drop-off and time.');
  if (pickup.name === dropoff) fail(400, 'Pickup and drop-off are the same place.');
  db.rides.forEach((r) => {
    if (r.student_id === u.id && r.status === 'pending_payment') r.status = 'cancelled';
  });
  const active = db.rides.find((r) => r.student_id === u.id && (['requested', ...ACTIVE_LIVE].includes(r.status) || (r.status === 'completed' && !r.rating)));
  if (active) fail(409, 'You already have an active ride. Finish or cancel it first.');
  const ride = {
    id: nextId(db, 'ride'), student_id: u.id, driver_id: null, pickup: pickup.name, dropoff, pickup_time: time, fare: pickup.fare,
    service_charge: SERVICE_CHARGE, total: pickup.fare + SERVICE_CHARGE, status: 'pending_payment', paid_at: null, refund_status: null,
    backup_notice: null, rating: null, feedback: null, created_at: now(), completed_at: null,
  };
  db.rides.push(ride);
  return { rideId: ride.id };
});

add('POST', '/rides/:id/pay', ({ db, params, body }) => {
  const u = me(db, 'student');
  const r = db.rides.find((x) => x.id === Number(params.id) && x.student_id === u.id);
  if (!r) fail(404, 'Ride not found.');
  if (r.status === 'pending_payment') {
    r.status = 'requested';
    r.paid_at = now();
    r.payment_method = ['card', 'transfer', 'ussd'].includes(body.method) ? body.method : 'card';
  }
  return { ok: true };
});

add('GET', '/rides/active', ({ db }) => {
  const u = me(db, 'student');
  const r = [...db.rides].reverse().find((x) => x.student_id === u.id && (['pending_payment', 'requested', ...ACTIVE_LIVE].includes(x.status) || (x.status === 'completed' && !x.rating)));
  return { ride: r ? view(db, r) : null };
});

add('GET', '/rides', ({ db }) => {
  const u = me(db, 'student');
  const rides = [...db.rides].reverse().filter((r) => r.student_id === u.id && ['completed', 'cancelled'].includes(r.status) && r.paid_at).slice(0, 20);
  return { rides: rides.map((r) => view(db, r)) };
});

add('POST', '/rides/:id/cancel', ({ db, params }) => {
  const u = me(db, 'student');
  const r = db.rides.find((x) => x.id === Number(params.id) && x.student_id === u.id);
  if (!r) fail(404, 'Ride not found.');
  if (r.status === 'pending_payment') {
    r.status = 'cancelled';
    return { ok: true };
  }
  if (r.status !== 'requested') fail(409, 'A rider has already accepted this ride, so it can no longer be cancelled here. Contact your rider.');
  r.status = 'cancelled';
  r.refund_status = 'refunded';
  return { ok: true, refund_status: 'refunded' };
});

add('POST', '/rides/:id/rate', ({ db, params, body }) => {
  const u = me(db, 'student');
  const stars = Number(body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) fail(400, 'Choose 1 to 5 stars.');
  const r = db.rides.find((x) => x.id === Number(params.id) && x.student_id === u.id && x.status === 'completed' && !x.rating);
  if (!r) fail(409, 'This ride cannot be rated.');
  r.rating = stars;
  r.feedback = String(body.feedback || '').slice(0, 200);
  return { ok: true };
});

// ----- riders -----
function driverState(db, u) {
  const st = driverStats(db, u.id);
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, plate: u.plate, vehicle: u.vehicle, bank_code: u.bank_code || null,
    bank_name: u.bank_name || null, account_name: u.account_name || null, online: u.online, cancels: u.cancels,
    balance: balanceOf(db, u.id), rating: st.rating, trips: st.trips,
    account_last4: u.account_number ? u.account_number.slice(-4) : null, payout_ready: Boolean(u.account_number && u.bank_code && u.account_name),
  };
}
add('GET', '/driver/me', ({ db }) => ({ driver: driverState(db, me(db, 'driver')) }));
add('GET', '/banks', ({ db }) => {
  me(db, 'driver');
  return { banks: BANKS };
});
add('PUT', '/driver/profile', ({ db, body }) => {
  const u = me(db, 'driver');
  u.plate = str(body.plate, 5, 15, 'Plate number').toUpperCase();
  u.vehicle = ['Keke', 'Tricycle'].includes(body.vehicle) ? body.vehicle : 'Keke';
  return { ok: true };
});
add('PUT', '/driver/payout', ({ db, body }) => {
  const u = me(db, 'driver');
  const num = String(body.account_number || '').trim();
  if (!/^\d{10}$/.test(num)) fail(400, 'Account number must be 10 digits.');
  const bank = BANKS.find((b) => b.code === body.bank_code);
  if (!bank) fail(400, 'Choose your bank.');
  Object.assign(u, { bank_code: bank.code, bank_name: bank.name, account_number: num, account_name: u.name.toUpperCase() });
  return { ok: true, account_name: u.account_name };
});
add('POST', '/driver/online', ({ db, body }) => {
  const u = me(db, 'driver');
  u.online = Boolean(body.online);
  return { online: u.online };
});
add('GET', '/driver/requests', ({ db }) => {
  const u = me(db, 'driver');
  if (!u.online) return { requests: [], online: false };
  const requests = db.rides
    .filter((r) => r.status === 'requested' && !db.declines.some((d) => d.ride_id === r.id && d.driver_id === u.id))
    .slice(0, 20)
    .map((r) => ({
      id: r.id, pickup: r.pickup, dropoff: r.dropoff, time: r.pickup_time, fare: r.fare, created_at: r.created_at,
      student_name: firstName(db.users.find((s) => s.id === r.student_id)?.name), is_backup: Boolean(r.backup_notice),
    }));
  return { online: true, requests };
});
add('GET', '/driver/active', ({ db }) => {
  const u = me(db, 'driver');
  const r = busyDriver(db, u.id);
  if (!r) return { ride: null };
  const s = db.users.find((x) => x.id === r.student_id);
  return { ride: { id: r.id, pickup: r.pickup, dropoff: r.dropoff, time: r.pickup_time, fare: r.fare, status: r.status, student_name: s.name, student_phone: s.phone } };
});
add('POST', '/driver/rides/:id/accept', ({ db, params }) => {
  const u = me(db, 'driver');
  if (!u.online) fail(409, 'Go online to accept rides.');
  if (busyDriver(db, u.id)) fail(409, 'Finish your current ride first.');
  const id = Number(params.id);
  if (db.declines.some((d) => d.ride_id === id && d.driver_id === u.id)) fail(409, 'You cancelled this ride earlier.');
  const r = db.rides.find((x) => x.id === id && x.status === 'requested');
  if (!r) fail(409, 'Another rider already took this ride.');
  Object.assign(r, { status: 'accepted', driver_id: u.id, backup_notice: r.backup_notice ? 'Your previous rider cancelled. A backup rider has been matched.' : null });
  return { ok: true };
});
add('POST', '/driver/rides/:id/status', ({ db, params, body }) => {
  const u = me(db, 'driver');
  const r = db.rides.find((x) => x.id === Number(params.id) && x.driver_id === u.id);
  const action = body.action;
  if (!r) fail(409, 'That step is not available right now.');
  if (action === 'cancel') {
    if (!['accepted', 'arrived'].includes(r.status)) fail(409, 'This ride cannot be cancelled now.');
    Object.assign(r, { status: 'requested', driver_id: null, backup_notice: 'Your rider cancelled. We are finding a backup rider.' });
    db.declines.push({ ride_id: r.id, driver_id: u.id });
    u.cancels += 1;
    return { ok: true };
  }
  const step = { arrived: ['accepted', 'arrived'], start: ['arrived', 'in_progress'], complete: ['in_progress', 'completed'] }[action];
  if (!step) fail(400, 'Unknown action.');
  if (r.status !== step[0]) fail(409, 'That step is not available right now.');
  r.status = step[1];
  if (step[1] === 'completed') {
    r.completed_at = now();
    creditTrip(db, r);
  }
  return { ok: true };
});
add('GET', '/driver/wallet', ({ db }) => {
  const u = me(db, 'driver');
  return {
    balance: balanceOf(db, u.id),
    entries: db.ledger.filter((l) => l.driver_id === u.id).reverse().slice(0, 30),
    withdrawals: db.withdrawals.filter((w) => w.driver_id === u.id).reverse().slice(0, 15),
  };
});
add('POST', '/driver/withdraw', ({ db, body }) => {
  const u = me(db, 'driver');
  const amount = Number(body.amount);
  if (!Number.isInteger(amount) || amount < 500) fail(400, 'The minimum withdrawal is \u20A6500.');
  if (!u.account_number) fail(409, 'Add your bank account first.');
  if (balanceOf(db, u.id) < amount) fail(409, 'Your balance is lower than that amount.');
  const id = nextId(db, 'wd');
  db.withdrawals.push({ id, driver_id: u.id, amount, status: 'success', created_at: now() });
  db.ledger.push({ id: nextId(db, 'ledger'), driver_id: u.id, ride_id: null, kind: 'withdrawal', amount: -amount, note: `Withdrawal to ${u.bank_name}`, created_at: now() });
  return { ok: true, status: 'success' };
});

// ----- demo helpers, so the app can be shown by one person -----
add('POST', '/demo/request', ({ db }) => {
  me(db, 'driver');
  const student = ensureDemoUser(db, 'student');
  const pickup = PICKUPS[Math.floor(Math.random() * PICKUPS.length)];
  const options = DROPOFFS.filter((d) => d !== pickup.name);
  const dropoff = options[Math.floor(Math.random() * options.length)];
  db.rides.push({
    id: nextId(db, 'ride'), student_id: student.id, driver_id: null, pickup: pickup.name, dropoff, pickup_time: TIMES[Math.floor(Math.random() * TIMES.length)],
    fare: pickup.fare, service_charge: SERVICE_CHARGE, total: pickup.fare + SERVICE_CHARGE, status: 'requested', paid_at: now(), refund_status: null,
    backup_notice: null, rating: null, feedback: null, created_at: now(), completed_at: null,
  });
  return { ok: true };
});
add('POST', '/demo/accept', ({ db }) => {
  const u = me(db, 'student');
  const rider = ensureDemoUser(db, 'driver');
  const r = db.rides.find((x) => x.student_id === u.id && x.status === 'requested');
  if (!r) fail(409, 'No ride is waiting for a rider.');
  Object.assign(r, { status: 'accepted', driver_id: rider.id, backup_notice: r.backup_notice ? 'Your previous rider cancelled. A backup rider has been matched.' : null });
  return { ok: true };
});
add('POST', '/demo/advance', ({ db }) => {
  const u = me(db, 'student');
  const rider = db.users.find((x) => x.email === DEMO_RIDER);
  const r = rider && db.rides.find((x) => x.student_id === u.id && x.driver_id === rider.id && ACTIVE_LIVE.includes(x.status));
  if (!r) fail(409, 'The demo rider is not on this ride.');
  const next = { accepted: 'arrived', arrived: 'in_progress', in_progress: 'completed' }[r.status];
  r.status = next;
  if (next === 'completed') {
    r.completed_at = now();
    creditTrip(db, r);
  }
  return { ok: true };
});
add('POST', '/demo/reset', () => {
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(SESSION);
  return { ok: true };
});

export async function api(path, { method = 'GET', body } = {}) {
  await new Promise((r) => setTimeout(r, 120));
  const route = routes.find((r) => r.method === method && r.regex.test(path));
  if (!route) throw Object.assign(new Error('Not found.'), { status: 404 });
  const db = load();
  try {
    const result = route.handler({ db, body: body ?? {}, params: route.regex.exec(path).groups || {} });
    save(db);
    return result;
  } catch (e) {
    if (e instanceof DemoError) {
      save(db);
      throw e;
    }
    throw e;
  }
}
