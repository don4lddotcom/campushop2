import { Link } from 'react-router-dom';
import { useAuth, homeFor } from './auth.jsx';

export function Logo() {
  return (
    <Link className="logo" to="/" aria-label="CampusHop home">
      <span className="logo-mark" aria-hidden="true">C</span>
      CampusHop
    </Link>
  );
}

// Header used on the app pages (student and driver dashboards) and the auth pages.
export function AppHeader() {
  const { user, logout } = useAuth();
  return (
    <>
    <div className="demo-banner">Demo: your data stays in this browser. No real payments or riders. Do not use a real password.</div>
    <header className="site-header">
      <div className="container bar">
        <Logo />
        <div className="bar-right">
          {user ? (
            <>
              <span className="who">{user.name.split(' ')[0]}</span>
              <button className="header-btn" type="button" onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <Link className="header-link" to="/login">Log in</Link>
              <Link className="header-btn" to="/signup">Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
    </>
  );
}

export function Avatar({ name, size = 44 }) {
  const initials = String(name || '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.34 }} aria-hidden="true">
      {initials}
    </span>
  );
}

export function Check() {
  return (
    <span className="check-badge" aria-hidden="true">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
        <path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

export const homeLink = (user) => homeFor(user);
