import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, homeFor } from '../auth.jsx';
import { AppHeader } from '../components.jsx';

function Shell({ title, subtitle, children, footer }) {
  return (
    <>
      <AppHeader />
      <main className="auth-page">
        <div className="auth-card">
          <h1>{title}</h1>
          <p className="auth-sub">{subtitle}</p>
          {children}
          <p className="auth-foot">{footer}</p>
        </div>
      </main>
    </>
  );
}

function Field({ label, error, ...props }) {
  const id = `f-${props.name}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-err` : undefined} {...props} />
      {error && <em className="field-error light" id={`${id}-err`}>{error}</em>}
    </div>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user)} replace />;

  const onChange = (e) => setValues((v) => ({ ...v, [e.target.name]: e.target.value }));
  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const u = await login(values.email, values.password);
      navigate(homeFor(u), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title="Log in" subtitle="Welcome back." footer={<>New to CampusHop? <Link to="/signup">Create an account</Link></>}>
      <form onSubmit={submit} className="auth-form">
        <Field label="Email" name="email" type="email" autoComplete="email" value={values.email} onChange={onChange} required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" value={values.password} onChange={onChange} required />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'Logging in...' : 'Log in'}</button>
      </form>
    </Shell>
  );
}

export function Signup() {
  const { user, signup } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const [role, setRole] = useState(params.get('role') === 'driver' ? 'driver' : 'student');
  const [values, setValues] = useState({ name: '', email: '', phone: '', password: '', plate: '', vehicle: 'Keke' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user)} replace state={location.state} />;

  const onChange = (e) => {
    setValues((v) => ({ ...v, [e.target.name]: e.target.value }));
    setErrors((er) => ({ ...er, [e.target.name]: '' }));
  };

  function validate() {
    const er = {};
    if (values.name.trim().length < 2) er.name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) er.email = 'Enter a valid email address.';
    if (values.phone.replace(/\D/g, '').length < 10) er.phone = 'Enter a phone number with at least 10 digits.';
    if (values.password.length < 8) er.password = 'Use at least 8 characters.';
    if (role === 'driver' && values.plate.trim().length < 5) er.plate = 'Enter your plate number.';
    return er;
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    const er = validate();
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const u = await signup({ role, ...values });
      navigate(homeFor(u), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title="Create your account"
      subtitle={role === 'driver' ? 'Get booked, paid-up passengers.' : 'Book a confirmed ride to class.'}
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}
    >
      <div className="role-switch" role="radiogroup" aria-label="I am a">
        {[['student', 'I am a student'], ['driver', 'I drive a keke']].map(([key, label]) => (
          <button key={key} type="button" role="radio" aria-checked={role === key} className={role === key ? 'on' : ''} onClick={() => setRole(key)}>
            {label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="auth-form" noValidate>
        <Field label="Full name" name="name" autoComplete="name" value={values.name} onChange={onChange} error={errors.name} />
        <Field label="Email" name="email" type="email" autoComplete="email" value={values.email} onChange={onChange} error={errors.email} />
        <Field label="Phone number" name="phone" type="tel" autoComplete="tel" value={values.phone} onChange={onChange} error={errors.phone} />
        <Field label="Password" name="password" type="password" autoComplete="new-password" value={values.password} onChange={onChange} error={errors.password} />
        {role === 'driver' && (
          <>
            <div className="field">
              <label htmlFor="f-vehicle">Vehicle</label>
              <select id="f-vehicle" name="vehicle" value={values.vehicle} onChange={onChange}>
                <option>Keke</option>
                <option>Tricycle</option>
              </select>
            </div>
            <Field label="Plate number" name="plate" autoComplete="off" value={values.plate} onChange={onChange} error={errors.plate} />
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <p className="hint left">Demo only: use a made-up password. Your account stays in this browser.</p>
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? 'Creating account...' : 'Create account'}</button>
      </form>
    </Shell>
  );
}
