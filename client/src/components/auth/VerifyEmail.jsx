import React, { useEffect, useRef, useState } from 'react';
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

VerifyEmail.propTypes = {
  verifyEmail: PropTypes.func.isRequired,
  isAuthenticated: PropTypes.bool
};

const mapStateToProps = (state) => ({
  isAuthenticated: state.auth.isAuthenticated
});

export default connect(mapStateToProps, { verifyEmail })(VerifyEmail);