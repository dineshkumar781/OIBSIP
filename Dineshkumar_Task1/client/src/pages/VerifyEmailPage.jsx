import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../api/api';

export default function VerifyEmailPage() {
  const { token } = useParams();
  const hasRequested = useRef(false);
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('Verifying your email address...');

  useEffect(() => {
    if (hasRequested.current) return;
    hasRequested.current = true;

    api
      .get(`/auth/verify-email/${token}`)
      .then((res) => {
        setStatus('success');
        setMessage(res.data.message || 'Email verified successfully! You can now log in.');
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err.response?.data?.message || 'Invalid or expired verification link.');
      });
  }, [token]);

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <h1>Email Verification</h1>
        <div
          className={`alert ${
            status === 'success'
              ? 'alert-success'
              : status === 'error'
                ? 'alert-error'
                : 'alert-info'
          }`}
          style={{ marginTop: '1rem' }}
        >
          {message}
        </div>

        <Link to="/login" className="btn btn-primary btn-block">
          Go to Login
        </Link>
      </div>
    </div>
  );
}