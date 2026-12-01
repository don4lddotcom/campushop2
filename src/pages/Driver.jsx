import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { AppHeader, Avatar } from '../components.jsx';
import { naira } from '../../shared/pricing.js';

const NEXT = {
  accepted: { action: 'arrived', label: 'I have arrived', text: 'Go to the pickup point. Tap below when you get there.' },
  arrived: { action: 'start', label: 'Start trip', text: 'Passenger on board? Start the trip.' },
  in_progress: { action: 'complete', label: 'Complete trip', text: 'Drop the passenger off, then complete the trip to get paid.' },
};

const when = (d) => new Date(d).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Requests({ me, requests, onAccept, onDemo, busy }) {
  if (!me.online) {
    return <p className="empty">You are offline. Go online to see paid ride requests.</p>;
  }
  if (!requests.length) {
    return (
      <div className="empty">
        <p>No requests right now. This list refreshes every few seconds.</p>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={onDemo}>Demo: simulate a passenger request</button>
      </div>
    );
  }
  return (
    <ul className="req-list">
      {requests.map((r) => (
        <li key={r.id} className="req">
          <div className="req-main">
            <strong>{r.pickup} to {r.dropoff}</strong>
            <span>{r.time} today | {r.student_name}{r.is_backup ? ' | Backup request' : ''}</span>
          </div>
          <div className="req-side">
            <span className="earn">{naira(r.fare)}</span>
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => onAccept(r.id)}>Accept</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Wallet({ wallet, me, reload, setError }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function withdraw(e) {
    e.preventDefault();
    setError('');
    setMsg('');
    setBusy(true);
    try {
      const d = await api('/driver/withdraw', { method: 'POST', body: { amount: Number(amount) } });
      setMsg('Withdrawal sent to your bank (demo).');
      setAmount('');
      await reload();
    } catch (err) {
      setError(err.message);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="balance">
        <span>Wallet balance</span>
        <strong>{naira(wallet.balance)}</strong>
      </div>
      {me.payout_ready ? (
        <form className="inline-form" onSubmit={withdraw}>
          <label className="field">
            <span>Withdraw to {me.bank_name} ending {me.account_last4}</span>
            <input type="number" inputMode="numeric" min="500" step="1" placeholder="Amount, minimum 500" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Sending...' : 'Withdraw'}</button>
        </form>
      ) : (
        <p className="notice">Add your bank account under Profile to withdraw your earnings.</p>
      )}
      {msg && <p className="notice ok" role="status">{msg}</p>}
      <h3 className="sub-h">Activity</h3>
      {wallet.entries.length === 0 ? (
        <p className="empty">No activity yet. Complete a trip to earn.</p>
      ) : (
        <ul className="ledger">
          {wallet.entries.map((e) => (
            <li key={e.id}>
              <span>{e.note || e.kind}<small>{when(e.created_at)}</small></span>
              <strong className={e.amount < 0 ? 'neg' : 'pos'}>{e.amount < 0 ? '-' : '+'}{naira(Math.abs(e.amount))}</strong>
            </li>
          ))}
        </ul>
      )}
      {wallet.withdrawals.length > 0 && (
        <>
          <h3 className="sub-h">Withdrawals</h3>
          <ul className="ledger">
            {wallet.withdrawals.map((w) => (
              <li key={w.id}>
                <span>{naira(w.amount)}<small>{when(w.created_at)}</small></span>
                <strong className={`pill-${w.status}`}>{{ pending: 'Processing', success: 'Paid', failed: 'Failed, refunded to wallet', reversed: 'Reversed, refunded to wallet' }[w.status]}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Profile({ me, reload, setError }) {
  const [vehicle, setVehicle] = useState({ plate: me.plate, vehicle: me.vehicle });
  const [banks, setBanks] = useState([]);
  const [bank, setBank] = useState({ bank_code: me.bank_code || '', account_number: '' });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api('/banks').then((d) => setBanks(d.banks)).catch((e) => setError(e.message));
  }, [setError]);

  async function saveVehicle(e) {
    e.preventDefault();
    setError(''); setMsg(''); setBusy('vehicle');
    try {
      await api('/driver/profile', { method: 'PUT', body: vehicle });
      setMsg('Vehicle details saved.');
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function savePayout(e) {
    e.preventDefault();
    setError(''); setMsg(''); setBusy('payout');
    try {
      const d = await api('/driver/payout', { method: 'PUT', body: bank });
      setMsg(`Bank account saved for ${d.account_name}.`);
      setBank((b) => ({ ...b, account_number: '' }));
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="stack">
      {msg && <p className="notice ok" role="status">{msg}</p>}
      <form className="panel flat" onSubmit={saveVehicle}>
        <h3 className="sub-h">Your vehicle</h3>
        <label className="field">
          <span>Vehicle</span>
          <select value={vehicle.vehicle} onChange={(e) => setVehicle({ ...vehicle, vehicle: e.target.value })}>
            <option>Keke</option>
            <option>Tricycle</option>
          </select>
        </label>
        <label className="field">
          <span>Plate number</span>
          <input value={vehicle.plate} onChange={(e) => setVehicle({ ...vehicle, plate: e.target.value })} required />
        </label>
        <button className="btn btn-ghost" type="submit" disabled={busy === 'vehicle'}>Save vehicle</button>
      </form>
      <form className="panel flat" onSubmit={savePayout}>
        <h3 className="sub-h">Payout account</h3>
        {me.payout_ready && <p className="muted">Current: {me.bank_name}, ending {me.account_last4} ({me.account_name}). Enter new details to change it.</p>}
        <label className="field">
          <span>Bank</span>
          <select value={bank.bank_code} onChange={(e) => setBank({ ...bank, bank_code: e.target.value })} required>
            <option value="">Choose your bank</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Account number</span>
          <input inputMode="numeric" maxLength={10} pattern="\d{10}" placeholder="10 digits" value={bank.account_number} onChange={(e) => setBank({ ...bank, account_number: e.target.value.replace(/\D/g, '') })} required />
        </label>
        <button className="btn btn-primary" type="submit" disabled={busy === 'payout'}>{busy === 'payout' ? 'Checking account...' : 'Verify and save'}</button>
        <p className="hint left">Demo: bank details are saved in this browser only.</p>
      </form>
    </div>
  );
}

export default function Driver() {
  const [me, setMe] = useState(null);
  const [active, setActive] = useState(undefined);
  const [requests, setRequests] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [tab, setTab] = useState('rides');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadMe = useCallback(async () => setMe((await api('/driver/me')).driver), []);
  const loadActive = useCallback(async () => setActive((await api('/driver/active')).ride), []);
  const loadWallet = useCallback(async () => setWallet(await api('/driver/wallet')), []);
  const loadRequests = useCallback(async () => setRequests((await api('/driver/requests')).requests), []);

  const refresh = useCallback(async () => {
    try {
      await Promise.all([loadMe(), loadActive(), loadWallet()]);
    } catch (e) {
      setError(e.message);
    }
  }, [loadMe, loadActive, loadWallet]);

  useEffect(() => { refresh(); }, [refresh]);

  const online = me?.online;
  const hasActive = Boolean(active);
  useEffect(() => {
    if (!online || hasActive) { setRequests([]); return undefined; }
    const tick = () => loadRequests().catch(() => {});
    tick();
    const id = setInterval(tick, 4000);
    return () => clearInterval(id);
  }, [online, hasActive, loadRequests]);

  useEffect(() => {
    if (!hasActive) return undefined;
    const id = setInterval(() => loadActive().catch(() => {}), 5000);
    return () => clearInterval(id);
  }, [hasActive, loadActive]);

  async function run(fn) {
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const toggleOnline = () => run(async () => {
    await api('/driver/online', { method: 'POST', body: { online: !me.online } });
    await loadMe();
  });
  const accept = (id) => run(async () => {
    try {
      await api(`/driver/rides/${id}/accept`, { method: 'POST' });
    } finally {
      await Promise.all([loadActive(), loadRequests()]);
    }
  });
  const simulate = () => run(async () => {
    await api('/demo/request', { method: 'POST' });
    await loadRequests();
  });
  const step = (action) => run(async () => {
    try {
      await api(`/driver/rides/${active.id}/status`, { method: 'POST', body: { action } });
    } finally {
      await Promise.all([loadActive(), loadMe(), loadWallet()]);
    }
  });

  if (!me || active === undefined || !wallet) {
    return (
      <>
        <AppHeader />
        <main className="app-main">
          {error ? <p className="banner-error" role="alert">{error}</p> : <p className="page-loading" role="status">Loading...</p>}
        </main>
      </>
    );
  }

  const next = active ? NEXT[active.status] : null;

  return (
    <>
      <AppHeader />
      <main className="app-main">
        <section className="driver-top">
          <div className="driver-id">
            <Avatar name={me.name} size={52} />
            <div>
              <strong>{me.name}</strong>
              <span>{me.vehicle} | {me.plate}</span>
              <span className="rating">{me.rating ? `${me.rating} rating, ` : 'New rider, '}{me.trips} {me.trips === 1 ? 'trip' : 'trips'}</span>
            </div>
          </div>
          <button type="button" className={`switch ${me.online ? 'on' : ''}`} role="switch" aria-checked={me.online} disabled={busy || hasActive} onClick={toggleOnline}>
            <span className="knob" />
            <span>{me.online ? 'Online' : 'Offline'}</span>
          </button>
        </section>

        {error && <p className="banner-error" role="alert">{error}</p>}

        {active && (
          <section className="panel active-ride" aria-label="Current ride">
            <h1>Current ride</h1>
            <dl className="details">
              <div><dt>Pickup</dt><dd>{active.pickup}</dd></div>
              <div><dt>Drop-off</dt><dd>{active.dropoff}</dd></div>
              <div><dt>Time</dt><dd>{active.time}</dd></div>
              <div><dt>Passenger</dt><dd>{active.student_name.split(' ')[0]}</dd></div>
              <div><dt>You earn</dt><dd>{naira(active.fare)}</dd></div>
            </dl>
            <a className="btn btn-ghost btn-block" href={`tel:${active.student_phone}`}>Call passenger</a>
            <p className="muted">{next.text}</p>
            <button className="btn btn-primary btn-block" type="button" disabled={busy} onClick={() => step(next.action)}>{next.label}</button>
            {['accepted', 'arrived'].includes(active.status) && (
              <button className="text-btn" type="button" disabled={busy} onClick={() => step('cancel')}>Cancel this ride (the passenger gets a backup rider)</button>
            )}
          </section>
        )}

        <div className="tabs" role="tablist" aria-label="Rider sections">
          {[['rides', 'Requests'], ['wallet', 'Wallet'], ['profile', 'Profile']].map(([key, label]) => (
            <button key={key} role="tab" type="button" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>

        {tab === 'rides' && (hasActive ? <p className="empty">Finish your current ride to see new requests.</p> : <Requests me={me} requests={requests} onAccept={accept} onDemo={simulate} busy={busy} />)}
        {tab === 'wallet' && <Wallet wallet={wallet} me={me} reload={refresh} setError={setError} />}
        {tab === 'profile' && <Profile me={me} reload={refresh} setError={setError} />}
      </main>
    </>
  );
}
