import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AdminLoginPage() {
  const { user, adminLogin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (user) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await adminLogin(email, password);
      navigate('/admin');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid admin credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper auth-admin">
      <div className="auth-shell">
        <aside className="auth-side auth-side-admin">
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
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="M9 12l2 2 4-4" />
              </svg>
            </div>
            <h2>SliceCraft Operations Console</h2>
            <p>Dedicated staff workspace separated from customer accounts and signup flows.</p>
            <ul className="auth-highlights">
              <li>Track incoming online &amp; COD orders in real time</li>
              <li>Advance kitchen stages &amp; confirm cash payments</li>
              <li>Edit stock thresholds, alerts &amp; archive old orders</li>
            </ul>
          </div>
          <div className="auth-side-foot">Restricted Admin Access</div>
        </aside>

        <div className="auth-card auth-card-admin">
          <span className="auth-badge auth-badge-admin">Admin Portal</span>
          <h1>Admin Sign In</h1>
          <p className="muted-text" style={{ marginBottom: '1.25rem' }}>
            Authorized store administrators only. Manage live orders and inventory.
          </p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="admin-email">Admin Email</label>
              <input
                id="admin-email"
                type="email"
                className="form-control"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="admin-password">Password</label>
              <input
                id="admin-password"
                type="password"
                className="form-control"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                required
              />
            </div>

            <button type="submit" className="btn btn-admin btn-block" disabled={submitting}>
              {submitting ? 'Signing in...' : 'Sign In to Console'}
            </button>
          </form>

          <div className="auth-links">
            <Link to="/">Back to menu</Link>
            <Link to="/login">Customer login</Link>
          </div>
        </div>
      </div>
    </div>
  );
}