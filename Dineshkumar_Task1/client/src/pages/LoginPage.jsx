import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import api from '../api/api';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  if (user) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setNeedsVerification(false);
    setSubmitting(true);

    try {
      await login(email, password);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please check your credentials.');
      if (err.response?.data?.needsVerification) {
        setNeedsVerification(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!email) {
      setError('Enter your email above first.');
      return;
    }
    setError('');
    setInfo('');
    setResending(true);

    try {
      const res = await api.post('/auth/resend-verification', { email });
      setInfo(res.data.message || 'Verification link sent. Check your email or server terminal.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not resend verification link.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-wrapper auth-customer">
      <div className="auth-shell">
        <aside className="auth-side auth-side-customer">
          <div>
            <div className="auth-icon-box" aria-hidden="true">
              <svg
                width="26"
                height="26"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2L3 20l9-3 9 3L12 2z" />
                <circle cx="12" cy="11" r="1" fill="currentColor" />
                <circle cx="9.5" cy="14.5" r="1" fill="currentColor" />
                <circle cx="14.5" cy="14.5" r="1" fill="currentColor" />
              </svg>
            </div>
            <h2>Handcrafted Pizza, Live to Your Door</h2>
            <p>Sign in to pick a signature variety or craft your own custom pizza in seconds.</p>
            <ul className="auth-highlights">
              <li>4-step custom base, sauce, cheese &amp; veggies</li>
              <li>Online demo checkout with receipt or Cash on Delivery</li>
              <li>Real-time kitchen &amp; delivery status tracking</li>
            </ul>
          </div>
          <div className="auth-side-foot">SliceCraft Customer Portal</div>
        </aside>

        <div className="auth-card">
          <span className="auth-badge auth-badge-customer">Customer Portal</span>
          <h1>Customer Login</h1>
          <p className="muted-text" style={{ marginBottom: '1.25rem' }}>
            Welcome back! Enter your account details to start ordering.
          </p>

          {error && <div className="alert alert-error">{error}</div>}
          {info && <div className="alert alert-success">{info}</div>}

          {needsVerification && (
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="btn btn-outline btn-block"
              style={{ marginBottom: '1rem' }}
            >
              {resending ? 'Sending link...' : 'Resend Verification Email'}
            </button>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'Logging in...' : 'Login'}
            </button>
          </form>

          <div className="auth-links">
            <Link to="/forgot-password">Forgot password?</Link>
            <Link to="/register">Create account</Link>
          </div>
        </div>
      </div>
    </div>
  );
}