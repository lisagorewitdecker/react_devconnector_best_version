import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../../utils/api';

const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(false);
  const token = searchParams.get('token');

  const onVerify = async () => {
    try {
      const res = await api.post('/users/verify', { token });
      setMessage(res.data.msg);
      setVerified(true);
    } catch (err) {
      setError(err.response?.data?.msg || 'Unable to verify your email address.');
    }
  };

  return (
    <section className="container">
      <h1 className="large text-primary">Verify your email</h1>
      {message && <p>{message}</p>}
      {error && <p>{error}</p>}
      {!verified && (
        <button className="btn btn-primary" onClick={onVerify} disabled={!token}>
          Confirm email address
        </button>
      )}
      {verified && <Link to="/login">Sign in</Link>}
import { useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import { Navigate, useNavigate } from 'react-router-dom';
import PropTypes from 'prop-types';
import { verifyEmail } from '../../actions/auth';

const VerifyEmail = ({ verifyEmail, isAuthenticated }) => {
  const navigate = useNavigate();
  const verificationStarted = useRef(false);
  const [status, setStatus] = useState('Verifying your email address...');

  useEffect(() => {
    if (verificationStarted.current) return;
    verificationStarted.current = true;

    const token = new URLSearchParams(window.location.search).get('token');
    navigate('/verify-email', { replace: true });

    if (!token) {
      setStatus('This verification link is invalid or expired.');
      return;
    }

    verifyEmail(token).then((verified) => {
      setStatus(
        verified
          ? 'Email verified successfully. Redirecting to your dashboard...'
          : 'This verification link is invalid or expired.'
      );
    });
  }, [navigate, verifyEmail]);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <section className="container">
      <h1 className="large text-primary">Verify Email</h1>
      <p>{status}</p>
    </section>
  );
};

export default VerifyEmail;
VerifyEmail.propTypes = {
  verifyEmail: PropTypes.func.isRequired,
  isAuthenticated: PropTypes.bool
};

const mapStateToProps = (state) => ({
  isAuthenticated: state.auth.isAuthenticated
});

export default connect(mapStateToProps, { verifyEmail })(VerifyEmail);
