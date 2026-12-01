import crypto from 'node:crypto';
import { one, query, tx } from './db.js';
import { fail, HttpError } from './http.js';
import { currentUser, hashPassword, checkPassword, sessionCookie, clearCookie, throttle, clearThrottle } from './auth.js';
import * as ps from './paystack.js';
import { PICKUPS, DROPOFFS, TIMES, SERVICE_CHARGE } from '../shared/pricing.js';

export const routes = [];
const add = (method, path, handler) =>
  routes.push({ method, path, regex: new RegExp('^' + path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });

// ---------- validation ----------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function str(v, min, max, label) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) fail(400, `${label} must be ${min} to ${max} characters.`);
  return s;
}
const toId = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) fail(400, 'Invalid id.');
  return n;
};
const firstName = (n) => String(n || '').split(' ')[0];

// ---------- config ----------
add('GET', '/config', async () => ({
  paymentsMode: ps.isMock() ? 'mock' : 'live',
  paystackPublicKey: process.env.PAYSTACK_PUBLIC_KEY || '',
  serviceCharge: SERVICE_CHARGE,
}));

// ---------- auth ----------
add('POST', '/auth/signup', async (c) => {
  const b = c.body;
  const role = b.role;
  if (!['student', 'driver'].includes(role)) fail(400, 'Choose whether you are a student or a driver.');
  const name = str(b.name, 2, 80, 'Name');
  const email = str(b.email, 3, 120, 'Email').toLowerCase();
  if (!EMAIL.test(email)) fail(400, 'Enter a valid email address.');
  const phone = str(b.phone, 7, 20, 'Phone number');
  if (phone.replace(/\D/g, '').length < 10) fail(400, 'Enter a phone number with at least 10 digits.');
  const password = typeof b.password === 'string' ? b.password : '';
  if (password.length < 8 || password.length > 100) fail(400, 'Password must be at least 8 characters.');
  let plate = '';
  let vehicle = 'Keke';
  if (role === 'driver') {
    plate = str(b.plate, 5, 15, 'Plate number').toUpperCase();
    vehicle = ['Keke', 'Tricycle'].includes(b.vehicle) ? b.vehicle : 'Keke';
  }
  const hash = await hashPassword(password);
  let user;
  try {
    user = await tx(async (t) => {
      const { rows } = await t.query(
        'insert into users(role, name, email, phone, password_hash) values ($1,$2,$3,$4,$5) returning id, role, name, email, phone',
        [role, name, email, phone, hash]
      );
      if (role === 'driver') await t.query('insert into drivers(user_id, plate, vehicle) values ($1,$2,$3)', [rows[0].id, plate, vehicle]);
      return rows[0];
    });
  } catch (e) {
    if (e.code === '23505' || /unique|duplicate/i.test(e.message || '')) fail(409, 'An account with this email already exists. Log in instead.');
    throw e;
  }
  c.setCookie(sessionCookie(user.id));
  return { user };
});

add('POST', '/auth/login', async (c) => {
  const email = str(c.body.email, 3, 120, 'Email').toLowerCase();
  const password = typeof c.body.password === 'string' ? c.body.password : '';
  const key = `${c.ip}:${email}`;
  throttle(key);
  const row = await one('select id, role, name, email, phone, password_hash from users where email = $1', [email]);
  const ok = row ? await checkPassword(password, row.password_hash) : false;
  if (!ok) fail(401, 'Incorrect email or password.');
  clearThrottle(key);
  c.setCookie(sessionCookie(row.id));
  const { password_hash: _ignored, ...user } = row;
  return { user };
});

add('POST', '/auth/logout', async (c) => {
  c.setCookie(clearCookie());
  return { ok: true };
});

add('GET', '/auth/me', async (c) => {
  try {
    return { user: await currentUser(c.req) };
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) return { user: null };
    throw e;
  }
});

// ---------- rides (students) ----------
const RIDE_SQL = `
  select r.id, r.pickup, r.dropoff, r.pickup_time as time, r.fare, r.service_charge, r.total, r.status,
         r.refund_status, r.backup_notice, r.rating, r.created_at, r.completed_at, r.payment_ref,
         r.driver_id, d.name as driver_name, d.phone as driver_phone, dr.plate as driver_plate, dr.vehicle as driver_vehicle,
         (select round(avg(x.rating)::numeric, 1)::float from rides x where x.driver_id = r.driver_id and x.rating is not null) as driver_rating,
         (select count(*)::int from rides x where x.driver_id = r.driver_id and x.status = 'completed') as driver_trips
  from rides r
  left join users d on d.id = r.driver_id
  left join drivers dr on dr.user_id = r.driver_id`;

function publicRide(r) {
  if (!r) return null;
  const live = ['accepted', 'arrived', 'in_progress'].includes(r.status);
  const { payment_ref: _ref, ...rest } = r;
  return { ...rest, driver_phone: live ? r.driver_phone : null };
}

async function markPaid(rideId) {
  return one(`update rides set status = 'requested', paid_at = now() where id = $1 and status = 'pending_payment' returning id`, [rideId]);
}

// Ask Paystack whether this ride's payment went through, and mark it paid if the amount matches.
async function reconcile(ride) {
  if (ride.status !== 'pending_payment') return true;
  if (ps.isMock()) return false;
  let data;
  try {
    data = await ps.verifyTransaction(ride.payment_ref);
  } catch {
    return false;
  }
  if (data && data.status === 'success' && data.currency === 'NGN' && Number(data.amount) === ride.total * 100 && data.reference === ride.payment_ref) {
    await markPaid(ride.id);
    return true;
  }
  return false;
}

const ACTIVE = `(r.status in ('requested','accepted','arrived','in_progress') or (r.status = 'completed' and r.rating is null))`;

add('POST', '/rides', async (c) => {
  const u = await currentUser(c.req, 'student');
  const pickup = PICKUPS.find((p) => p.id === c.body.pickup_id);
  const dropoff = DROPOFFS.find((d) => d === c.body.dropoff);
  const time = TIMES.find((t) => t === c.body.time);
  if (!pickup || !dropoff || !time) fail(400, 'Choose a valid pickup, drop-off and time.');
  if (pickup.name === dropoff) fail(400, 'Pickup and drop-off are the same place.');

  // A ride left unpaid (e.g. the payment window was closed): check whether it was actually paid, otherwise discard it.
  const stale = await query(`select id, total, status, payment_ref from rides where student_id = $1 and status = 'pending_payment'`, [u.id]);
  for (const s of stale.rows) {
    if (!(await reconcile(s))) await query(`update rides set status = 'cancelled', cancelled_by = 'system' where id = $1 and status = 'pending_payment'`, [s.id]);
  }
  const active = await one(`select r.id from rides r where r.student_id = $1 and ${ACTIVE}`, [u.id]);
  if (active) fail(409, 'You already have an active ride. Finish or cancel it first.');

  const reference = `CH-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const total = pickup.fare + SERVICE_CHARGE;
  const ride = await one(
    `insert into rides(student_id, pickup, dropoff, pickup_time, fare, service_charge, total, payment_ref)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
    [u.id, pickup.name, dropoff, time, pickup.fare, SERVICE_CHARGE, total, reference]
  );
  return { rideId: ride.id, payment: { reference, amountKobo: total * 100, email: u.email } };
});

add('POST', '/rides/:id/verify', async (c) => {
  const u = await currentUser(c.req, 'student');
  const ride = await one('select id, total, status, payment_ref from rides where id = $1 and student_id = $2', [toId(c.params.id), u.id]);
  if (!ride) fail(404, 'Ride not found.');
  if (ride.status === 'pending_payment') {
    if (ps.isMock()) await markPaid(ride.id);
    else if (!(await reconcile(ride))) fail(402, 'We have not received your payment yet. If you were charged, wait a moment and refresh.');
  }
  return { ok: true };
});

add('GET', '/rides/active', async (c) => {
  const u = await currentUser(c.req, 'student');
  const ride = await one(
    `${RIDE_SQL} where r.student_id = $1 and (r.status = 'pending_payment' or ${ACTIVE}) order by r.id desc limit 1`,
    [u.id]
  );
  if (ride && ride.status === 'pending_payment') {
    // The student may have paid and closed the tab before we confirmed; check before showing "pay now".
    if (await reconcile(ride)) return { ride: publicRide(await one(`${RIDE_SQL} where r.id = $1`, [ride.id])) };
    return { ride: { ...publicRide(ride), payment: { reference: ride.payment_ref, amountKobo: ride.total * 100 } } };
  }
  return { ride: publicRide(ride) };
});

add('GET', '/rides', async (c) => {
  const u = await currentUser(c.req, 'student');
  const { rows } = await query(
    `${RIDE_SQL} where r.student_id = $1 and r.status in ('completed','cancelled') and r.paid_at is not null order by r.id desc limit 20`,
    [u.id]
  );
  return { rides: rows.map(publicRide) };
});

add('POST', '/rides/:id/cancel', async (c) => {
  const u = await currentUser(c.req, 'student');
  const id = toId(c.params.id);
  const result = await tx(async (t) => {
    const { rows } = await t.query('select id, status, payment_ref from rides where id = $1 and student_id = $2 for update', [id, u.id]);
    const ride = rows[0];
    if (!ride) fail(404, 'Ride not found.');
    if (ride.status === 'pending_payment') {
      await t.query(`update rides set status = 'cancelled', cancelled_by = 'student' where id = $1`, [id]);
      return { refund: false };
    }
    if (ride.status !== 'requested') fail(409, 'A rider has already accepted this ride, so it can no longer be cancelled here. Contact your rider.');
    await t.query(`update rides set status = 'cancelled', cancelled_by = 'student', refund_status = 'pending' where id = $1`, [id]);
    return { refund: true, reference: ride.payment_ref };
  });
  if (result.refund) {
    let status = 'failed';
    try {
      const out = await ps.refundTransaction(result.reference);
      status = out.status === 'processed' ? 'refunded' : 'processing';
    } catch {
      status = 'failed';
    }
    await query('update rides set refund_status = $1 where id = $2', [status, id]);
    return { ok: true, refund_status: status };
  }
  return { ok: true };
});

add('POST', '/rides/:id/rate', async (c) => {
  const u = await currentUser(c.req, 'student');
  const stars = Number(c.body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) fail(400, 'Choose 1 to 5 stars.');
  const feedback = typeof c.body.feedback === 'string' ? c.body.feedback.slice(0, 200) : null;
  const row = await one(
    `update rides set rating = $1, feedback = $2 where id = $3 and student_id = $4 and status = 'completed' and rating is null returning id`,
    [stars, feedback, toId(c.params.id), u.id]
  );
  if (!row) fail(409, 'This ride cannot be rated.');
  return { ok: true };
});

// ---------- drivers ----------
async function driverState(userId) {
  const d = await one(
    `select u.id, u.name, u.email, u.phone, dr.plate, dr.vehicle, dr.bank_code, dr.bank_name, dr.account_number, dr.account_name,
            dr.online, dr.cancels,
            coalesce((select sum(amount) from ledger where driver_id = u.id), 0)::int as balance,
            (select round(avg(x.rating)::numeric, 1)::float from rides x where x.driver_id = u.id and x.rating is not null) as rating,
            (select count(*)::int from rides x where x.driver_id = u.id and x.status = 'completed') as trips
     from users u join drivers dr on dr.user_id = u.id where u.id = $1`,
    [userId]
  );
  const { account_number: num, ...rest } = d;
  return { ...rest, account_last4: num ? num.slice(-4) : null, payout_ready: Boolean(num && d.bank_code && d.account_name) };
}

add('GET', '/driver/me', async (c) => {
  const u = await currentUser(c.req, 'driver');
  return { driver: await driverState(u.id) };
});

add('PUT', '/driver/profile', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const plate = str(c.body.plate, 5, 15, 'Plate number').toUpperCase();
  const vehicle = ['Keke', 'Tricycle'].includes(c.body.vehicle) ? c.body.vehicle : 'Keke';
  await query('update drivers set plate = $1, vehicle = $2 where user_id = $3', [plate, vehicle, u.id]);
  return { ok: true };
});

add('GET', '/banks', async (c) => {
  await currentUser(c.req, 'driver');
  return { banks: await ps.listBanks() };
});

add('PUT', '/driver/payout', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const accountNumber = String(c.body.account_number || '').trim();
  if (!/^\d{10}$/.test(accountNumber)) fail(400, 'Account number must be 10 digits.');
  const banks = await ps.listBanks();
  const bank = banks.find((b) => b.code === c.body.bank_code);
  if (!bank) fail(400, 'Choose your bank.');
  const resolved = await ps.resolveAccount(accountNumber, bank.code);
  await query(
    `update drivers set bank_code = $1, bank_name = $2, account_number = $3, account_name = $4, recipient_code = null where user_id = $5`,
    [bank.code, bank.name, accountNumber, resolved.account_name, u.id]
  );
  return { ok: true, account_name: resolved.account_name };
});

add('POST', '/driver/online', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const online = Boolean(c.body.online);
  await query('update drivers set online = $1 where user_id = $2', [online, u.id]);
  return { online };
});

add('GET', '/driver/requests', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const d = await one('select online from drivers where user_id = $1', [u.id]);
  if (!d.online) return { requests: [], online: false };
  const { rows } = await query(
    `select r.id, r.pickup, r.dropoff, r.pickup_time as time, r.fare, r.created_at, s.name as student_name, (r.backup_notice is not null) as is_backup
     from rides r join users s on s.id = r.student_id
     where r.status = 'requested'
       and not exists (select 1 from ride_declines x where x.ride_id = r.id and x.driver_id = $1)
     order by r.created_at asc limit 20`,
    [u.id]
  );
  return { online: true, requests: rows.map((r) => ({ ...r, student_name: firstName(r.student_name) })) };
});

add('GET', '/driver/active', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const ride = await one(
    `select r.id, r.pickup, r.dropoff, r.pickup_time as time, r.fare, r.status, s.name as student_name, s.phone as student_phone
     from rides r join users s on s.id = r.student_id
     where r.driver_id = $1 and r.status in ('accepted','arrived','in_progress') limit 1`,
    [u.id]
  );
  return { ride };
});

add('POST', '/driver/rides/:id/accept', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const d = await one('select online, plate from drivers where user_id = $1', [u.id]);
  if (!d.online) fail(409, 'Go online to accept rides.');
  const busy = await one(`select id from rides where driver_id = $1 and status in ('accepted','arrived','in_progress')`, [u.id]);
  if (busy) fail(409, 'Finish your current ride first.');
  const id = toId(c.params.id);
  const declined = await one('select 1 as x from ride_declines where ride_id = $1 and driver_id = $2', [id, u.id]);
  if (declined) fail(409, 'You cancelled this ride earlier.');
  const row = await one(
    `update rides set status = 'accepted', driver_id = $1, accepted_at = now(),
       backup_notice = case when backup_notice is null then null else $3::text end
     where id = $2 and status = 'requested' returning id`,
    [u.id, id, 'Your previous rider cancelled. A backup rider has been matched.']
  );
  if (!row) fail(409, 'Another rider already took this ride.');
  return { ok: true };
});

add('POST', '/driver/rides/:id/status', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const id = toId(c.params.id);
  const action = c.body.action;

  if (action === 'cancel') {
    await tx(async (t) => {
      const { rows } = await t.query(`select id from rides where id = $1 and driver_id = $2 and status in ('accepted','arrived') for update`, [id, u.id]);
      if (!rows[0]) fail(409, 'This ride cannot be cancelled now.');
      await t.query(
        `update rides set status = 'requested', driver_id = null, accepted_at = null, backup_notice = $2 where id = $1`,
        [id, 'Your rider cancelled. We are finding a backup rider.']
      );
      await t.query('insert into ride_declines(ride_id, driver_id) values ($1,$2) on conflict do nothing', [id, u.id]);
      await t.query('update drivers set cancels = cancels + 1 where user_id = $1', [u.id]);
    });
    return { ok: true };
  }

  if (action === 'complete') {
    await tx(async (t) => {
      const { rows } = await t.query(
        `update rides set status = 'completed', completed_at = now() where id = $1 and driver_id = $2 and status = 'in_progress' returning fare`,
        [id, u.id]
      );
      if (!rows[0]) fail(409, 'This ride cannot be completed right now.');
      await t.query(`insert into ledger(driver_id, ride_id, kind, amount, note) values ($1,$2,'earning',$3,$4) on conflict do nothing`, [
        u.id, id, rows[0].fare, `Fare for ride #${id}`,
      ]);
    });
    return { ok: true };
  }

  const next = { arrived: ['accepted', 'arrived'], start: ['arrived', 'in_progress'] }[action];
  if (!next) fail(400, 'Unknown action.');
  const row = await one(`update rides set status = $4 where id = $1 and driver_id = $2 and status = $3 returning id`, [id, u.id, next[0], next[1]]);
  if (!row) fail(409, 'That step is not available right now.');
  return { ok: true };
});

add('GET', '/driver/wallet', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const bal = await one('select coalesce(sum(amount), 0)::int as balance from ledger where driver_id = $1', [u.id]);
  const entries = await query('select id, kind, amount, note, created_at from ledger where driver_id = $1 order by id desc limit 30', [u.id]);
  const wds = await query('select id, amount, status, error, created_at from withdrawals where driver_id = $1 order by id desc limit 15', [u.id]);
  return { balance: bal.balance, entries: entries.rows, withdrawals: wds.rows };
});

async function failWithdrawal(reference, status, error) {
  await tx(async (t) => {
    const { rows } = await t.query(
      `update withdrawals set status = $2, error = $3 where reference = $1 and status in ('pending','success') returning driver_id, amount`,
      [reference, status, error ? String(error).slice(0, 200) : null]
    );
    if (rows[0]) {
      await t.query(`insert into ledger(driver_id, kind, amount, note) values ($1,'withdrawal_reversal',$2,$3)`, [
        rows[0].driver_id, rows[0].amount, `Returned: ${reference}`,
      ]);
    }
  });
}

add('POST', '/driver/withdraw', async (c) => {
  const u = await currentUser(c.req, 'driver');
  const amount = Number(c.body.amount);
  if (!Number.isInteger(amount) || amount < 500) fail(400, 'The minimum withdrawal is \u20A6500.');

  const { w, d } = await tx(async (t) => {
    const { rows: drows } = await t.query('select * from drivers where user_id = $1 for update', [u.id]);
    const d0 = drows[0];
    if (!d0.bank_code || !d0.account_number || !d0.account_name) fail(409, 'Add your bank account first.');
    const { rows: brows } = await t.query('select coalesce(sum(amount), 0)::int as balance from ledger where driver_id = $1', [u.id]);
    if (brows[0].balance < amount) fail(409, 'Your balance is lower than that amount.');
    const reference = `ch-wd-${u.id}-${crypto.randomBytes(6).toString('hex')}`;
    const { rows: wrows } = await t.query('insert into withdrawals(driver_id, amount, reference) values ($1,$2,$3) returning id, reference', [u.id, amount, reference]);
    await t.query(`insert into ledger(driver_id, kind, amount, note) values ($1,'withdrawal',$2,$3)`, [u.id, -amount, `Withdrawal to ${d0.bank_name}`]);
    return { w: wrows[0], d: d0 };
  });

  try {
    let recipient = d.recipient_code;
    if (!recipient) {
      recipient = await ps.createRecipient({ name: d.account_name, accountNumber: d.account_number, bankCode: d.bank_code });
      await query('update drivers set recipient_code = $1 where user_id = $2', [recipient, u.id]);
    }
    const out = await ps.sendTransfer({ amountNaira: amount, recipient, reference: w.reference, reason: 'CampusHop earnings' });
    if (out.status === 'otp') throw new HttpError(502, 'The transfer needs OTP approval. Turn off OTP for transfers in your Paystack dashboard settings.');
    if (['failed', 'reversed'].includes(out.status)) throw new HttpError(502, 'The bank rejected the transfer.');
    if (out.status === 'success') await query(`update withdrawals set status = 'success' where reference = $1`, [w.reference]);
    return { ok: true, status: out.status === 'success' ? 'success' : 'pending' };
  } catch (e) {
    await failWithdrawal(w.reference, 'failed', e.message);
    throw new HttpError(e.status || 502, `Withdrawal failed and your balance was restored. ${e.message || ''}`.trim());
  }
});

// ---------- Paystack webhook ----------
add('POST', '/paystack/webhook', async (c) => {
  if (!ps.isMock() && !ps.validSignature(c.raw, c.req.headers['x-paystack-signature'])) fail(401, 'Invalid signature.');
  const ev = c.body || {};
  const d = ev.data || {};
  if (ev.event === 'charge.success') {
    const ride = await one('select id, total from rides where payment_ref = $1', [d.reference]);
    if (ride && d.status === 'success' && d.currency === 'NGN' && Number(d.amount) === ride.total * 100) await markPaid(ride.id);
  } else if (ev.event === 'transfer.success') {
    await query(`update withdrawals set status = 'success' where reference = $1 and status = 'pending'`, [d.reference]);
  } else if (ev.event === 'transfer.failed' || ev.event === 'transfer.reversed') {
    await failWithdrawal(d.reference, ev.event === 'transfer.reversed' ? 'reversed' : 'failed', d.reason || 'Transfer failed');
  } else if (ev.event === 'refund.processed') {
    await query(`update rides set refund_status = 'refunded' where payment_ref = $1`, [d.transaction_reference]);
  }
  return { received: true };
});
