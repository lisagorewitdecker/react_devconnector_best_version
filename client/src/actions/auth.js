import api, { isCurrentAuthRequest } from '../utils/api';
import { setAlert } from './alert';
import {
  REGISTER_SUCCESS,
  REGISTER_FAIL,
  USER_LOADED,
  AUTH_ERROR,
  LOGIN_SUCCESS,
  LOGIN_FAIL,
  LOGOUT
} from './types';

/*
  NOTE: we don't need a config object for axios as the
 default headers in axios are already Content-Type: application/json
 also axios stringifies and parses JSON for you, so no need for 
 JSON.stringify or JSON.parse
*/

// Load User
export const loadUser = () => async (dispatch) => {
  try {
    const res = await api.get('/auth');

    dispatch({
      type: USER_LOADED,
      payload: res.data
    });
  } catch (err) {
    if (err.response?.status === 401 && !isCurrentAuthRequest(err)) return;
    dispatch({
      type: AUTH_ERROR
    });
  }
};

async function registerUser(formData, dispatch) {
  try {
    await api.post('/users', formData);
    dispatch(setAlert('Registration successful. Check your email to verify your account.', 'success'));
    return true;
  } catch (err) {
    const errors = err.response?.data?.errors;

    if (errors) {
      errors.forEach((error) => {
        dispatch(setAlert(error.msg, 'danger'));
      });
    } else {
      dispatch(setAlert(err.response?.data?.msg || 'Registration failed', 'danger'));
    }

    dispatch({
      type: REGISTER_FAIL
    });
    return false;
  }
}

// Register User
export const register = (formData) => (dispatch) =>
  registerUser(formData, dispatch);

// Verify Email
export const verifyEmail = (token, password) => async (dispatch) => {
  try {
    const res = await api.post('/users/verify-email', { token, password });
    dispatch({
      type: REGISTER_SUCCESS,
      payload: res.data
    });
    await dispatch(loadUser());
    return true;
  } catch (err) {
    const message = err.response?.data?.msg || 'Verification link is invalid or expired';
    dispatch(setAlert(message, 'danger'));
    return false;
  }
};

async function requestVerificationEmail(email, dispatch) {
  try {
    const res = await api.post('/users/resend-verification', { email });
    dispatch(setAlert(res.data.msg, 'success'));
  } catch {
    dispatch(setAlert('Unable to request a verification email right now', 'danger'));
  }
}

// Resend Email Verification
export const resendVerification = (email) => (dispatch) =>
  requestVerificationEmail(email, dispatch);

// Login User
export const login = (email, password) => async (dispatch) => {
  const body = { email, password };

  try {
    const res = await api.post('/auth', body);

    dispatch({
      type: LOGIN_SUCCESS,
      payload: res.data
    });

    dispatch(loadUser());
  } catch (err) {
    const errors = err.response?.data?.errors;

    if (errors) {
      errors.forEach((error) => {
        dispatch(setAlert(error.msg, 'danger'));
      });
    } else {
      dispatch(setAlert(err.response?.data?.msg || 'Login failed', 'danger'));
    }

    dispatch({
      type: LOGIN_FAIL
    });
  }
};

// Logout
export const logout = () => ({ type: LOGOUT });
