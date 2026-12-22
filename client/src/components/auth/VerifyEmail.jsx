import { useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import { Navigate, useNavigate } from 'react-router-dom';
import PropTypes from 'prop-types';
import { verifyEmail } from '../../actions/auth';

const VerifyEmail = ({ verifyEmail, isAuthenticated }) => {
  const navigate = useNavigate();
  const verificationStarted = useRef(false);
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('Enter your account password to verify your email address.');
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (verificationStarted.current) return;
    verificationStarted.current = true;

    const verificationToken = new URLSearchParams(window.location.search).get('token');
    navigate('/verify-email', { replace: true });

    if (!verificationToken) {
      setStatus('This verification link is invalid or expired.');
      return;
    }

    setToken(verificationToken);
  }, [navigate]);

  const onSubmit = async (event) => {
    event.preventDefault();
    setVerifying(true);
    const verified = await verifyEmail(token, password);
    setVerifying(false);
    setStatus(
      verified
        ? 'Email verified successfully. Redirecting to your dashboard...'
        : 'Verification failed. Check your password and try again.'
    );
  };

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <section className="container">
      <h1 className="large text-primary">Verify Email</h1>
      <p>{status}</p>
      {token && !isAuthenticated && (
        <form className="form" onSubmit={onSubmit}>
          <div className="form-group">
            <label htmlFor="verification-password">Account password</label>
            <input
              id="verification-password"
              type="password"
              name="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <input
            type="submit"
            className="btn btn-primary"
            value={verifying ? 'Verifying...' : 'Verify email'}
            disabled={verifying}
          />
        </form>
      )}
    </section>
  );
};

VerifyEmail.propTypes = {
  verifyEmail: PropTypes.func.isRequired,
  isAuthenticated: PropTypes.bool
};

const mapStateToProps = (state) => ({
  isAuthenticated: state.auth.isAuthenticated
});

export default connect(mapStateToProps, { verifyEmail })(VerifyEmail);