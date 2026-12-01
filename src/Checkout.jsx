import { useEffect, useRef, useState } from 'react';
import { naira } from '../shared/pricing.js';

const METHODS = [
  ['card', 'Card'],
  ['transfer', 'Bank transfer'],
  ['ussd', 'USSD'],
];

// A pretend checkout window. No real payment happens anywhere.
export default function Checkout({ total, onPay, onClose }) {
  const [method, setMethod] = useState('card');
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState({ number: '4242 4242 4242 4242', expiry: '12/30', cvv: '123' });
  const [error, setError] = useState('');
  const first = useRef(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function pay() {
    setError('');
    if (method === 'card' && (card.number.replace(/\D/g, '').length < 13 || !card.expiry.trim() || card.cvv.replace(/\D/g, '').length < 3)) {
      setError('Enter a card number, expiry date and CVV. The prefilled demo card works.');
      return;
    }
    setBusy(true);
    await new Promise((r) => setTimeout(r, 1300));
    await onPay(method);
  }

  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="checkout" role="dialog" aria-modal="true" aria-labelledby="co-title">
        <div className="checkout-head">
          <div>
            <h2 id="co-title">Pay {naira(total)}</h2>
            <p>Demo checkout. No real money moves.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close checkout">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg>
          </button>
        </div>

        <div className="tabs small" role="tablist" aria-label="Payment method">
          {METHODS.map(([key, label], i) => (
            <button key={key} ref={i === 0 ? first : null} role="tab" type="button" aria-selected={method === key} className={method === key ? 'on' : ''} onClick={() => setMethod(key)} disabled={busy}>
              {label}
            </button>
          ))}
        </div>

        {method === 'card' && (
          <div className="stack tight">
            <label className="field">
              <span>Card number</span>
              <input inputMode="numeric" autoComplete="off" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} disabled={busy} />
            </label>
            <div className="two">
              <label className="field">
                <span>Expiry</span>
                <input autoComplete="off" value={card.expiry} onChange={(e) => setCard({ ...card, expiry: e.target.value })} disabled={busy} />
              </label>
              <label className="field">
                <span>CVV</span>
                <input inputMode="numeric" autoComplete="off" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value })} disabled={busy} />
              </label>
            </div>
          </div>
        )}
        {method === 'transfer' && (
          <div className="transfer-box">
            <p>Send exactly <strong>{naira(total)}</strong> to:</p>
            <dl className="details">
              <div><dt>Bank</dt><dd>Demo Bank</dd></div>
              <div><dt>Account number</dt><dd>0123456789</dd></div>
              <div><dt>Account name</dt><dd>CampusHop (demo)</dd></div>
            </dl>
            <p className="muted">Then tap the button below. In the demo, we mark it as received.</p>
          </div>
        )}
        {method === 'ussd' && (
          <div className="transfer-box">
            <p>On your phone, dial:</p>
            <p className="ussd">*000*{total}#</p>
            <p className="muted">Follow the prompts, then tap the button below. This is a demo code and will not work on a real phone.</p>
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn btn-primary btn-block" onClick={pay} disabled={busy}>
          {busy ? 'Processing...' : method === 'transfer' ? `I have sent ${naira(total)}` : method === 'ussd' ? 'I have paid' : `Pay ${naira(total)}`}
        </button>
      </div>
    </div>
  );
}
