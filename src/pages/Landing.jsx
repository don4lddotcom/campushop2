import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import RouteMap from '../RouteMap.jsx';
import { Logo } from '../components.jsx';
import { useAuth, homeFor } from '../auth.jsx';
import { SERVICE_CHARGE, naira } from '../../shared/pricing.js';

function Header() {
  const { user } = useAuth();
  return (
    <header className="site-header">
      <div className="container bar">
        <Logo />
        <nav aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#pricing">Pricing</a>
          <a href="#drivers">Drive with us</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="bar-right">
          {user ? (
            <Link className="header-btn" to={homeFor(user)}>Open app</Link>
          ) : (
            <>
              <Link className="header-link" to="/login">Log in</Link>
              <Link className="header-btn" to="/signup">Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

// A looping illustration of a rider approaching, not live data.
function HeroPreview() {
  const [p, setP] = useState(0.15);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setP(0.6); return undefined; }
    const start = performance.now();
    const id = setInterval(() => setP(((performance.now() - start) / 9000) % 1), 120);
    return () => clearInterval(id);
  }, []);
  const eta = Math.max(1, Math.ceil((1 - p) * 5));
  return (
    <div className="hero-preview" aria-hidden="true">
      <RouteMap progress={p} />
      <div className="hero-preview-bar">
        <strong>Rider arriving in {eta} min</strong>
        <span>Emeka O. | Keke | 4.9 rating</span>
      </div>
    </div>
  );
}

const STEPS = [
  ['Book and pay', 'Choose your pickup, drop-off and time, then pay by card, bank transfer or USSD in the demo checkout.'],
  ['A rider accepts', 'Riders only see paid bookings. One accepts, and you see their name, plate and rating.'],
  ['Ride to class', 'Your rider arrives, takes you to class, and the trip is marked complete.'],
  ['Rate the ride', 'Your rating keeps riders reliable. The rider is paid into their CampusHop wallet.'],
];

const ROWS = [
  ['Does the rider commit?', 'A promise on a phone call', 'Your booking is paid, and a rider accepts it'],
  ['If the rider cancels', 'You are stranded', 'A backup rider is matched automatically'],
  ['If nobody comes', 'You lose time and money', 'Cancel any time before acceptance for a refund'],
  ['Who is driving?', 'Someone you do not know', 'Registered riders with ratings and plate numbers'],
];

const FAQS = [
  ['How do I pay?', 'When you book, you pay the fare plus the service charge by card, bank transfer or USSD. Riders only see your booking after it is paid. In this demo the checkout is simulated, so no real money moves.'],
  ['What if my rider cancels?', 'The booking goes back to other online riders, and the rider who cancelled cannot take it again. You will see a message while we find your backup.'],
  ['Can I get a refund?', 'Yes. Cancel before a rider accepts and the full amount is refunded.'],
  ['How do riders get paid?', 'When a trip is completed, the full fare goes into the rider\u2019s CampusHop wallet. They can withdraw to their bank account any time (minimum \u20A6500).'],
  ['Is this a real service yet?', 'No. CampusHop is a student innovation demo. Accounts, rides and wallets are stored in your own browser, and no real riders or payments are involved. To see a rider and a student together, open the site in two tabs of the same browser.'],
];

export default function Landing() {
  return (
    <>
      <Header />
      <main>
        <section className="hero" id="top">
          <div className="container hero-grid">
            <div className="hero-copy">
              <h1>Your ride to class, confirmed.</h1>
              <p className="lead">
                Book and pay for a keke or tricycle before you leave your room. A rider accepts your booking, so they actually show up.
              </p>
              <div className="hero-cta">
                <Link className="btn btn-keke" to="/signup">Sign up to ride</Link>
                <Link className="link-light" to="/signup?role=driver">I drive a keke</Link>
              </div>
              <ul className="hero-facts">
                <li>Pay by card, bank transfer or USSD</li>
                <li>A backup rider if one cancels</li>
                <li>Refund if no rider accepts</li>
              </ul>
            </div>
            <HeroPreview />
          </div>
        </section>

        <section className="section" id="how">
          <div className="container">
            <h2 className="section-title">How a booking works</h2>
            <ol className="timeline">
              {STEPS.map(([title, text], i) => (
                <li key={title}>
                  <span className="tl-num">{i + 1}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="section tint">
          <div className="container compare">
            <div>
              <h2 className="section-title">Why students switch</h2>
              <p className="section-lead">Calling a rider is a gamble. CampusHop turns it into a paid booking that both sides are held to.</p>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col"><span className="sr-only">Question</span></th>
                    <th scope="col">Calling a rider</th>
                    <th scope="col" className="us">With CampusHop</th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map(([q, a, b]) => (
                    <tr key={q}>
                      <th scope="row">{q}</th>
                      <td>{a}</td>
                      <td className="us">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="section" id="pricing">
          <div className="container pricing">
            <div>
              <h2 className="section-title">Simple pricing</h2>
              <p className="section-lead">
                You pay the rider&rsquo;s fare plus a small service charge. Riders keep the full fare. The service charge pays for payments, backup matching and support.
              </p>
            </div>
            <div className="ticket" aria-label="Example price breakdown">
              <p className="ticket-title">Hostel Gate B to Lecture Block A</p>
              <dl>
                <div><dt>Rider&rsquo;s fare</dt><dd>{naira(500)}</dd></div>
                <div><dt>Service charge</dt><dd>{naira(SERVICE_CHARGE)}</dd></div>
                <div className="total"><dt>You pay</dt><dd>{naira(500 + SERVICE_CHARGE)}</dd></div>
              </dl>
            </div>
          </div>
        </section>

        <section className="section dark" id="drivers">
          <div className="container riders">
            <div>
              <h2 className="section-title">Drive with CampusHop</h2>
              <p className="section-lead">
                Take booked, already-paid passengers instead of waiting at the gate. Your earnings go into your wallet after every trip, and you can withdraw to your bank any time.
              </p>
            </div>
            <div className="driver-points">
              <ul>
                <li>You keep the full fare. Passengers pay the service charge on top.</li>
                <li>Go online when you want to work, and go offline when you do not.</li>
                <li>See each request&rsquo;s pickup, drop-off and what you will earn before you accept.</li>
              </ul>
              <Link className="btn btn-keke" to="/signup?role=driver">Create a rider account</Link>
            </div>
          </div>
        </section>

        <section className="section tint" id="faq">
          <div className="container faq">
            <h2 className="section-title">Questions</h2>
            <div>
              {FAQS.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="container foot">
          <Logo />
          <p>A student innovation demo. Nothing here is real.</p>
        </div>
      </footer>
    </>
  );
}
