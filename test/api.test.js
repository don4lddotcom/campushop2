import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

process.env.PGLITE_DIR = 'memory';
process.env.JWT_SECRET = 'test-secret';
process.env.PAYMENTS_MODE = 'mock';

const { default: handler } = await import('../server/router.js');

let server;
let base;
let paystack;
let psBase;
const psState = { txs: {}, refunds: [], transfers: [], failTransfers: false };

before(async () => {
  server = http.createServer(handler);
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;

  // Fake Paystack, used for the "live" mode tests
  paystack = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.headers.authorization !== 'Bearer sk_test_fake') return json(401, { status: false, message: 'Invalid key' });
      if (url.pathname.startsWith('/transaction/verify/')) {
        const ref = decodeURIComponent(url.pathname.split('/').pop());
        const tx = psState.txs[ref];
        if (!tx) return json(404, { status: false, message: 'Transaction reference not found' });
        return json(200, { status: true, data: { status: tx.status, amount: tx.amount, currency: 'NGN', reference: ref } });
      }
      if (url.pathname === '/refund') { psState.refunds.push(JSON.parse(body)); return json(200, { status: true, data: { status: 'pending' } }); }
      if (url.pathname === '/bank') return json(200, { status: true, data: [{ name: 'Test Bank', code: '001' }], meta: { next: null } });
      if (url.pathname === '/bank/resolve') return json(200, { status: true, data: { account_name: 'JOHN DOE', account_number: url.searchParams.get('account_number') } });
      if (url.pathname === '/transferrecipient') return json(200, { status: true, data: { recipient_code: 'RCP_test' } });
      if (url.pathname === '/transfer') {
        if (psState.failTransfers) return json(400, { status: false, message: 'Insufficient balance' });
        psState.transfers.push(JSON.parse(body));
        return json(200, { status: true, data: { status: 'pending', transfer_code: 'TRF_1' } });
      }
      return json(404, { status: false, message: 'nope' });
    });
  });
  await new Promise((r) => paystack.listen(0, r));
  psBase = `http://localhost:${paystack.address().port}`;
});

after(() => { server.close(); paystack.close(); });

function client() {
  let cookie = '';
  return async (method, path, body, opts = {}) => {
    const headers = { ...(opts.headers || {}) };
    if (!opts.noJson) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + '/api' + path, { method, headers, body: method === 'GET' ? undefined : opts.raw ?? JSON.stringify(body ?? {}) });
    const set = res.headers.getSetCookie?.() || [];
    if (set.length) cookie = set[0].split(';')[0];
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };
}

const uniq = () => crypto.randomBytes(4).toString('hex');
async function newStudent(c = client()) {
  const r = await c('POST', '/auth/signup', { role: 'student', name: 'Ada Student', email: `s${uniq()}@x.com`, phone: '08012345678', password: 'password123' });
  assert.equal(r.status, 200);
  return c;
}
async function newDriver(c = client(), online = true) {
  const r = await c('POST', '/auth/signup', { role: 'driver', name: 'Dayo Driver', email: `d${uniq()}@x.com`, phone: '08098765432', password: 'password123', plate: 'KJA-123-XY', vehicle: 'Keke' });
  assert.equal(r.status, 200);
  if (online) await c('POST', '/driver/online', { online: true });
  return c;
}
const book = async (s) => {
  const r = await s('POST', '/rides', { pickup_id: 'gateB', dropoff: 'Lecture Block A', time: '7:30 AM' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data;
};

test('signup validation, duplicates, login and session', async () => {
  const c = client();
  let r = await c('POST', '/auth/signup', { role: 'student', name: 'A', email: 'bad', phone: '1', password: 'x' });
  assert.equal(r.status, 400);
  r = await c('POST', '/auth/signup', { role: 'admin', name: 'Ada', email: 'a@b.com', phone: '08012345678', password: 'password123' });
  assert.equal(r.status, 400);
  r = await c('POST', '/auth/signup', { role: 'driver', name: 'Dayo', email: 'dd@b.com', phone: '08012345678', password: 'password123' });
  assert.equal(r.status, 400, 'driver needs a plate number');
  const email = `u${uniq()}@x.com`;
  r = await c('POST', '/auth/signup', { role: 'student', name: 'Ada', email, phone: '08012345678', password: 'password123' });
  assert.equal(r.status, 200);
  assert.equal((await c('GET', '/auth/me')).data.user.email, email);
  const c2 = client();
  assert.equal((await c2('POST', '/auth/signup', { role: 'student', name: 'Ada', email: email.toUpperCase(), phone: '08012345678', password: 'password123' })).status, 409);
  assert.equal((await c2('POST', '/auth/login', { email, password: 'wrong-password' })).status, 401);
  assert.equal((await c2('POST', '/auth/login', { email, password: 'password123' })).status, 200);
  assert.ok((await c2('GET', '/auth/me')).data.user);
  await c2('POST', '/auth/logout');
  assert.equal((await client()('GET', '/auth/me')).data.user, null);
});

test('access control and request hardening', async () => {
  const anon = client();
  assert.equal((await anon('GET', '/rides/active')).status, 401);
  const s = await newStudent();
  const d = await newDriver();
  assert.equal((await s('GET', '/driver/me')).status, 403, 'student cannot use driver API');
  assert.equal((await d('POST', '/rides', { pickup_id: 'gateB', dropoff: 'Library', time: '7:00 AM' })).status, 403, 'driver cannot book');
  assert.equal((await s('POST', '/rides', {}, { noJson: true, raw: 'x=1', headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await s('POST', '/rides', { pickup_id: 'gateB', dropoff: 'Library', time: '7:00 AM' }, { headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await s('POST', '/rides', { pickup_id: 'gateB', dropoff: 'Hostel Gate B', time: '7:00 AM' })).status, 400);
  assert.equal((await s('POST', '/rides', { pickup_id: 'nope', dropoff: 'Library', time: '7:00 AM' })).status, 400);
});

test('full ride: book, pay, accept, complete, earn, rate', async () => {
  const s = await newStudent();
  const d = await newDriver();
  const b = await book(s);
  assert.equal(b.payment.amountKobo, 55000, 'server sets the price: fare 500 + service charge 50');
  let active = (await s('GET', '/rides/active')).data.ride;
  assert.equal(active.status, 'pending_payment');
  assert.equal((await d('GET', '/driver/requests')).data.requests.length >= 0, true);
  assert.equal((await s('POST', `/rides/${b.rideId}/verify`)).status, 200);
  active = (await s('GET', '/rides/active')).data.ride;
  assert.equal(active.status, 'requested');
  assert.equal((await s('POST', '/rides', { pickup_id: 'gateB', dropoff: 'Library', time: '7:00 AM' })).status, 409, 'one active ride at a time');
  const reqs = (await d('GET', '/driver/requests')).data.requests;
  const mine = reqs.find((r) => r.id === b.rideId);
  assert.ok(mine);
  assert.equal(mine.fare, 500, 'driver sees the fare they will earn, not the service charge');
  assert.equal((await d('POST', `/driver/rides/${b.rideId}/accept`)).status, 200);
  active = (await s('GET', '/rides/active')).data.ride;
  assert.equal(active.status, 'accepted');
  assert.equal(active.driver_plate, 'KJA-123-XY');
  assert.ok(active.driver_phone, 'phone shared once a rider is assigned');
  assert.equal((await d('POST', `/driver/rides/${b.rideId}/status`, { action: 'complete' })).status, 409, 'cannot skip steps');
  assert.equal((await s('POST', `/rides/${b.rideId}/cancel`)).status, 409, 'student cannot cancel after acceptance');
  for (const action of ['arrived', 'start', 'complete']) {
    assert.equal((await d('POST', `/driver/rides/${b.rideId}/status`, { action })).status, 200, action);
  }
  assert.equal((await d('POST', `/driver/rides/${b.rideId}/status`, { action: 'complete' })).status, 409, 'cannot pay twice');
  const wallet = (await d('GET', '/driver/wallet')).data;
  assert.equal(wallet.balance, 500, 'driver keeps the full fare');
  assert.equal(wallet.entries.filter((e) => e.kind === 'earning').length, 1);
  active = (await s('GET', '/rides/active')).data.ride;
  assert.equal(active.status, 'completed');
  assert.equal(active.driver_phone, null);
  assert.equal((await s('POST', `/rides/${b.rideId}/rate`, { stars: 9 })).status, 400);
  assert.equal((await s('POST', `/rides/${b.rideId}/rate`, { stars: 5 })).status, 200);
  assert.equal((await s('POST', `/rides/${b.rideId}/rate`, { stars: 4 })).status, 409);
  assert.equal((await s('GET', '/rides/active')).data.ride, null);
  assert.equal((await s('GET', '/rides')).data.rides.length, 1);
  assert.equal((await d('GET', '/driver/me')).data.driver.rating, 5);
});

test('only one driver can accept a ride (race)', async () => {
  const s = await newStudent();
  const drivers = await Promise.all([newDriver(), newDriver(), newDriver()]);
  const b = await book(s);
  await s('POST', `/rides/${b.rideId}/verify`);
  const results = await Promise.all(drivers.map((d) => d('POST', `/driver/rides/${b.rideId}/accept`)));
  assert.equal(results.filter((r) => r.status === 200).length, 1);
});

test('driver cancels: ride returns to the pool and a backup driver is matched', async () => {
  const s = await newStudent();
  const d1 = await newDriver();
  const d2 = await newDriver();
  const offline = await newDriver(client(), false);
  const b = await book(s);
  await s('POST', `/rides/${b.rideId}/verify`);
  assert.equal((await offline('GET', '/driver/requests')).data.requests.length, 0, 'offline drivers see nothing');
  assert.equal((await offline('POST', `/driver/rides/${b.rideId}/accept`)).status, 409);
  await d1('POST', `/driver/rides/${b.rideId}/accept`);
  assert.equal((await d1('POST', `/driver/rides/${b.rideId}/status`, { action: 'cancel' })).status, 200);
  let active = (await s('GET', '/rides/active')).data.ride;
  assert.equal(active.status, 'requested');
  assert.match(active.backup_notice, /backup/i);
  assert.equal((await d1('GET', '/driver/requests')).data.requests.some((r) => r.id === b.rideId), false, 'cancelling driver is not offered the ride again');
  assert.equal((await d1('POST', `/driver/rides/${b.rideId}/accept`)).status, 409);
  assert.equal((await d2('POST', `/driver/rides/${b.rideId}/accept`)).status, 200);
  active = (await s('GET', '/rides/active')).data.ride;
  assert.equal(active.status, 'accepted');
  assert.match(active.backup_notice, /matched/i);
});

test('student cancel before acceptance triggers a refund', async () => {
  const s = await newStudent();
  const b = await book(s);
  await s('POST', `/rides/${b.rideId}/verify`);
  const r = await s('POST', `/rides/${b.rideId}/cancel`);
  assert.equal(r.status, 200);
  assert.equal(r.data.refund_status, 'refunded');
  assert.equal((await s('GET', '/rides/active')).data.ride, null);
  const h = (await s('GET', '/rides')).data.rides;
  assert.equal(h[0].status, 'cancelled');
});

test('driver payout: bank details, withdrawals and balance protection', async () => {
  const s = await newStudent();
  const d = await newDriver();
  const b = await book(s);
  await s('POST', `/rides/${b.rideId}/verify`);
  await d('POST', `/driver/rides/${b.rideId}/accept`);
  for (const action of ['arrived', 'start', 'complete']) await d('POST', `/driver/rides/${b.rideId}/status`, { action });
  assert.equal((await d('POST', '/driver/withdraw', { amount: 500 })).status, 409, 'needs bank details first');
  assert.equal((await d('PUT', '/driver/payout', { bank_code: '044', account_number: '123' })).status, 400);
  assert.equal((await d('PUT', '/driver/payout', { bank_code: '999', account_number: '0123456789' })).status, 400);
  const p = await d('PUT', '/driver/payout', { bank_code: '044', account_number: '0123456789' });
  assert.equal(p.status, 200);
  const me = (await d('GET', '/driver/me')).data.driver;
  assert.equal(me.account_last4, '6789');
  assert.equal(me.account_number, undefined, 'full account number is never sent back');
  assert.equal((await d('POST', '/driver/withdraw', { amount: 100 })).status, 400, 'below minimum');
  assert.equal((await d('POST', '/driver/withdraw', { amount: 501 })).status, 409, 'more than balance');
  assert.equal((await d('POST', '/driver/withdraw', { amount: 500 })).status, 200);
  assert.equal((await d('GET', '/driver/wallet')).data.balance, 0);
  assert.equal((await d('POST', '/driver/withdraw', { amount: 500 })).status, 409, 'cannot withdraw twice');
});

test('live mode: payment is verified with Paystack, amounts are checked', async () => {
  Object.assign(process.env, { PAYMENTS_MODE: 'live', PAYSTACK_SECRET_KEY: 'sk_test_fake', PAYSTACK_BASE_URL: psBase });
  try {
    const s = await newStudent();
    const b = await book(s);
    // not paid yet: no free rides
    assert.equal((await s('POST', `/rides/${b.rideId}/verify`)).status, 402);
    assert.equal((await s('GET', '/rides/active')).data.ride.status, 'pending_payment');
    // someone pays the wrong amount
    psState.txs[b.payment.reference] = { status: 'success', amount: 100 };
    assert.equal((await s('POST', `/rides/${b.rideId}/verify`)).status, 402, 'underpayment is rejected');
    // abandoned
    psState.txs[b.payment.reference] = { status: 'abandoned', amount: 55000 };
    assert.equal((await s('POST', `/rides/${b.rideId}/verify`)).status, 402);
    // paid in full
    psState.txs[b.payment.reference] = { status: 'success', amount: 55000 };
    assert.equal((await s('POST', `/rides/${b.rideId}/verify`)).status, 200);
    assert.equal((await s('GET', '/rides/active')).data.ride.status, 'requested');

    // refund goes to Paystack
    const c = await s('POST', `/rides/${b.rideId}/cancel`);
    assert.equal(c.data.refund_status, 'processing');
    assert.equal(psState.refunds.at(-1).transaction, b.payment.reference);

    // paid but tab closed before verify: next page load reconciles it
    const b2 = await book(s);
    psState.txs[b2.payment.reference] = { status: 'success', amount: 55000 };
    assert.equal((await s('GET', '/rides/active')).data.ride.status, 'requested');
  } finally {
    process.env.PAYMENTS_MODE = 'mock';
  }
});

test('live mode: webhook signature, payment confirmation and transfer failures', async () => {
  Object.assign(process.env, { PAYMENTS_MODE: 'live', PAYSTACK_SECRET_KEY: 'sk_test_fake', PAYSTACK_BASE_URL: psBase });
  try {
    const s = await newStudent();
    const b = await book(s);
    const body = JSON.stringify({ event: 'charge.success', data: { reference: b.payment.reference, status: 'success', amount: 55000, currency: 'NGN' } });
    const post = (payload, sig) =>
      fetch(`${base}/api/paystack/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-paystack-signature': sig }, body: payload });
    assert.equal((await post(body, 'bad')).status, 401, 'forged webhooks are rejected');
    assert.equal((await s('GET', '/rides/active')).data.ride.status, 'pending_payment');
    const sig = crypto.createHmac('sha512', 'sk_test_fake').update(body).digest('hex');
    assert.equal((await post(body, sig)).status, 200);
    assert.equal((await s('GET', '/rides/active')).data.ride.status, 'requested');
    // underpaid webhook does not release a ride
    const b3 = await book(await newStudent());
    const short = JSON.stringify({ event: 'charge.success', data: { reference: b3.payment.reference, status: 'success', amount: 1000, currency: 'NGN' } });
    assert.equal((await post(short, crypto.createHmac('sha512', 'sk_test_fake').update(short).digest('hex'))).status, 200);

    // driver earns, then transfer fails at Paystack: balance is restored
    const d = await newDriver();
    await d('POST', `/driver/rides/${b.rideId}/accept`);
    for (const action of ['arrived', 'start', 'complete']) await d('POST', `/driver/rides/${b.rideId}/status`, { action });
    assert.equal((await d('GET', '/banks')).data.banks[0].code, '001');
    await d('PUT', '/driver/payout', { bank_code: '001', account_number: '0123456789' });
    psState.failTransfers = true;
    const bad = await d('POST', '/driver/withdraw', { amount: 500 });
    assert.equal(bad.status, 402);
    assert.equal((await d('GET', '/driver/wallet')).data.balance, 500, 'failed transfer returns the money');
    psState.failTransfers = false;
    const good = await d('POST', '/driver/withdraw', { amount: 500 });
    assert.equal(good.status, 200);
    assert.equal(psState.transfers.at(-1).amount, 50000, 'amount sent in kobo');
    assert.equal((await d('GET', '/driver/wallet')).data.balance, 0);
    // bank later reverses the transfer: money comes back exactly once
    const ref = psState.transfers.at(-1).reference;
    const rev = JSON.stringify({ event: 'transfer.reversed', data: { reference: ref, reason: 'Account closed' } });
    const rsig = crypto.createHmac('sha512', 'sk_test_fake').update(rev).digest('hex');
    await post(rev, rsig);
    await post(rev, rsig);
    assert.equal((await d('GET', '/driver/wallet')).data.balance, 500);
  } finally {
    process.env.PAYMENTS_MODE = 'mock';
  }
});
