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
    </section>
  );
};

export default VerifyEmail;
