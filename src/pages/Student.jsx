import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { AppHeader, Avatar, Check } from '../components.jsx';
import { openPaystack } from '../paystack.js';
import { PICKUPS, DROPOFFS, TIMES, SERVICE_CHARGE, naira } from '../../shared/pricing.js';

const LIVE = ['requested', 'accepted', 'arrived', 'in_progress'];
const FEEDBACK = ['On time', 'Friendly', 'Safe driving', 'Clean keke'];

function Star({ filled }) {
  return (
    <svg width="38" height="38" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.4l-5.9 3.3 1.2-6.6L2.5 9.5l6.6-.9z" fill={filled ? '#f7b500' : 'none'} stroke={filled ? '#f7b500' : '#c3cfc7'} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function RideSummary({ ride }) {
  return (
    <dl className="details">
      <div><dt>Pickup</dt><dd>{ride.pickup}</dd></div>
      <div><dt>Drop-off</dt><dd>{ride.dropoff}</dd></div>
      <div><dt>Time</dt><dd>Today, {ride.time}</dd></div>
      <div><dt>Total paid</dt><dd>{naira(ride.total)}</dd></div>
    </dl>
  );
}

function DriverCard({ ride }) {
  return (
    <div className="rider-card">
      <Avatar name={ride.driver_name} size={52} />
      <div>
        <strong>{ride.driver_name}</strong>
        <span>{ride.driver_vehicle} | {ride.driver_plate}</span>
        <span className="rating">
          {ride.driver_rating ? `${ride.driver_rating} rating, ` : 'New rider, '}
          {ride.driver_trips} {ride.driver_trips === 1 ? 'trip' : 'trips'}
        </span>
        {ride.driver_phone && <a className="phone-link" href={`tel:${ride.driver_phone}`}>Call {ride.driver_phone}</a>}
      </div>
    </div>
  );
}

function Timeline({ status }) {
  const idx = { accepted: 0, arrived: 1, in_progress: 2 }[status] ?? 0;
  return (
    <ol className="status big" aria-label="Ride progress">
      {['Accepted', 'Arrived', 'On the way to class'].map((s, i) => (
        <li key={s} className={i <= idx ? 'on' : ''} aria-current={i === idx ? 'step' : undefined}>{s}</li>
      ))}
    </ol>
  );
}

export default function Student() {
  const { user } = useAuth();
  const [config, setConfig] = useState(null);
  const [ride, setRide] = useState(undefined);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState({ pickup_id: 'gateB', dropoff: 'Lecture Block A', time: '7:30 AM' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(5);
  const [tags, setTags] = useState(['On time']);

  const loadRide = useCallback(async () => {
    try {
      const d = await api('/rides/active');
      setRide(d.ride);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  const loadHistory = useCallback(async () => {
    try {
      setHistory((await api('/rides')).rides);
    } catch { /* history is non-critical */ }
  }, []);

  useEffect(() => {
    api('/config').then(setConfig).catch((e) => setError(e.message));
    loadRide();
    loadHistory();
  }, [loadRide, loadHistory]);

  useEffect(() => {
    if (!ride || !LIVE.includes(ride.status)) return undefined;
    const id = setInterval(loadRide, 3000);
    return () => clearInterval(id);
  }, [ride, loadRide]);

  const pickup = PICKUPS.find((p) => p.id === form.pickup_id);
  const total = pickup.fare + SERVICE_CHARGE;
  const test = config?.paymentsMode === 'mock';

  async function confirmPayment(rideId) {
    try {
      await api(`/rides/${rideId}/verify`, { method: 'POST' });
      await loadRide();
    } catch (e) {
      setError(e.message);
      await loadRide();
    } finally {
      setBusy(false);
    }
  }

  async function pay(rideId, payment) {
    setError('');
    setBusy(true);
    if (test) return confirmPayment(rideId);
    if (!config?.paystackPublicKey) {
      setBusy(false);
      setError('Payments are not set up yet. Please try again later.');
      return undefined;
    }
    try {
      await openPaystack({
        key: config.paystackPublicKey,
        email: payment.email || user.email,
        amountKobo: payment.amountKobo,
        reference: payment.reference,
        onSuccess: () => confirmPayment(rideId),
        onClose: () => { setBusy(false); loadRide(); },
      });
    } catch (e) {
      setBusy(false);
      setError(e.message);
    }
    return undefined;
  }

  async function book(e) {
    e.preventDefault();
    setError('');
    if (pickup.name === form.dropoff) {
      setError('Pickup and drop-off are the same place. Pick a different drop-off.');
      return;
    }
    setBusy(true);
    try {
      const d = await api('/rides', { method: 'POST', body: form });
      await pay(d.rideId, d.payment);
    } catch (err) {
      setBusy(false);
      setError(err.message);
      loadRide();
    }
  }

  async function cancel() {
    setError('');
    setBusy(true);
    try {
      await api(`/rides/${ride.id}/cancel`, { method: 'POST' });
      await loadRide();
      await loadHistory();
    } catch (e) {
      setError(e.message);
      loadRide();
    } finally {
      setBusy(false);
    }
  }

  async function rate() {
    setBusy(true);
    try {
      await api(`/rides/${ride.id}/rate`, { method: 'POST', body: { stars, feedback: tags.join(', ') } });
      setStars(5);
      setTags(['On time']);
      await loadRide();
      await loadHistory();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const toggleTag = (t) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  let body;
  if (ride === undefined) {
    body = <p className="page-loading" role="status">Loading...</p>;
  } else if (!ride) {
    body = (
      <form className="panel" onSubmit={book}>
        <h1>Where to today?</h1>
        <label className="field">
          <span>Pickup</span>
          <select value={form.pickup_id} onChange={(e) => setForm({ ...form, pickup_id: e.target.value })}>
            {PICKUPS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Drop-off</span>
          <select value={form.dropoff} onChange={(e) => setForm({ ...form, dropoff: e.target.value })}>
            {DROPOFFS.map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>
        <fieldset className="field">
          <legend>Pickup time (today)</legend>
          <div className="chips">
            {TIMES.map((t) => (
              <button key={t} type="button" className={`chip ${form.time === t ? 'sel' : ''}`} aria-pressed={form.time === t} onClick={() => setForm({ ...form, time: t })}>{t}</button>
            ))}
          </div>
        </fieldset>
        <dl className="receipt">
          <div><dt>Rider&rsquo;s fare</dt><dd>{naira(pickup.fare)}</dd></div>
          <div><dt>Service charge</dt><dd>{naira(SERVICE_CHARGE)}</dd></div>
          <div className="total"><dt>You pay now</dt><dd>{naira(total)}</dd></div>
        </dl>
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || !config}>
          {busy ? 'Working...' : test ? `Pay ${naira(total)} (simulated)` : `Pay ${naira(total)} and request ride`}
        </button>
        <p className="hint left">{test ? 'Test mode: no real money is charged.' : 'Pay by card, bank transfer or USSD. Full refund if no rider accepts.'}</p>
      </form>
    );
  } else if (ride.status === 'pending_payment') {
    body = (
      <div className="panel">
        <h1>Complete your payment</h1>
        <p className="muted">Your ride is not requested until payment goes through.</p>
        <dl className="receipt">
          <div><dt>{ride.pickup} to {ride.dropoff}</dt><dd>{ride.time}</dd></div>
          <div className="total"><dt>You pay</dt><dd>{naira(ride.total)}</dd></div>
        </dl>
        <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={() => pay(ride.id, ride.payment)}>
          {test ? `Pay ${naira(ride.total)} (simulated)` : `Pay ${naira(ride.total)}`}
        </button>
        <button className="btn btn-ghost btn-block" type="button" disabled={busy} onClick={cancel}>Cancel</button>
      </div>
    );
  } else if (ride.status === 'requested') {
    body = (
      <div className="panel center-panel">
        <span className="searching" aria-hidden="true"><i /><i /><i /></span>
        <h1>Finding you a rider</h1>
        <p className="muted">Your payment is confirmed. Riders nearby can see your booking now.</p>
        {ride.backup_notice && <p className="notice" role="status">{ride.backup_notice}</p>}
        <RideSummary ride={ride} />
        <button className="btn btn-ghost btn-block" type="button" disabled={busy} onClick={cancel}>Cancel and get a refund</button>
      </div>
    );
  } else if (['accepted', 'arrived', 'in_progress'].includes(ride.status)) {
    const headline = { accepted: 'Your rider is on the way', arrived: 'Your rider is here', in_progress: 'Enjoy the ride' }[ride.status];
    body = (
      <div className="panel">
        <h1>{headline}</h1>
        {ride.backup_notice && <p className="notice" role="status">{ride.backup_notice}</p>}
        <Timeline status={ride.status} />
        <DriverCard ride={ride} />
        <RideSummary ride={ride} />
      </div>
    );
  } else if (ride.status === 'completed') {
    body = (
      <div className="panel center-panel">
        <Check />
        <h1>Trip complete</h1>
        <p className="muted">You arrived at {ride.dropoff}. How was {ride.driver_name}?</p>
        <div className="stars" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => setStars(n)}><Star filled={n <= stars} /></button>
          ))}
        </div>
        <div className="chips center">
          {FEEDBACK.map((t) => (
            <button key={t} type="button" className={`chip ${tags.includes(t) ? 'sel soft' : ''}`} aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>{t}</button>
          ))}
        </div>
        <dl className="receipt">
          <div><dt>Fare</dt><dd>{naira(ride.fare)}</dd></div>
          <div><dt>Service charge</dt><dd>{naira(ride.service_charge)}</dd></div>
          <div className="total"><dt>Total paid</dt><dd>{naira(ride.total)}</dd></div>
        </dl>
        <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={rate}>Submit rating</button>
      </div>
    );
  }

  return (
    <>
      <AppHeader />
      <main className="app-main">
        <p className="greeting">Hi {user.name.split(' ')[0]}</p>
        {error && <p className="banner-error" role="alert">{error}</p>}
        {body}
        {history.length > 0 && (
          <section className="history" aria-labelledby="hist">
            <h2 id="hist">Your rides</h2>
            <ul className="trip-list">
              {history.map((t) => (
                <li key={t.id}>
                  <span className="trip-date">{new Date(t.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}</span>
                  <span className="trip-route">{t.pickup} to {t.dropoff}</span>
                  <span className="trip-meta">
                    {t.status === 'cancelled'
                      ? `Cancelled, refund ${t.refund_status === 'refunded' ? 'sent' : t.refund_status === 'failed' ? 'needs follow-up' : 'in progress'}`
                      : `${t.time} with ${t.driver_name}${t.rating ? `, ${t.rating} stars` : ''}`}
                  </span>
                  <span className="trip-total">{naira(t.total)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}
