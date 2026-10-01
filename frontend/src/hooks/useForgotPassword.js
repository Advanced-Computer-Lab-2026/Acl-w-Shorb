// All state and API calls for the forgot-password pop-up (Req 2).
// The components in components/auth/ only display what this hook returns,
// so they can be restyled freely without touching the logic.
import { useEffect, useState } from 'react';
import * as authApi from '../api/authApi';
import errorMessage from '../utils/errorMessage';
import { EMAIL_DOMAIN_MESSAGE, isGucEmail, meetsPasswordRules } from '../utils/validation';

export const STEPS = Object.freeze({
  EMAIL: 'email', // 1. enter your email
  CODE: 'code', // 2. enter the 6-digit code
  PASSWORD: 'password', // 3. choose a new password
  DONE: 'done', // 4. success
});

export default function useForgotPassword(initialEmail = '') {
  const [step, setStep] = useState(STEPS.EMAIL);
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0); // seconds until "Resend code" is allowed
  const [expiresInMinutes, setExpiresInMinutes] = useState(null);
  const [requestedEmail, setRequestedEmail] = useState('');

  // Count the resend cooldown down once per second.
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Typing into any field clears the previous error.
  const editing = (setter) => (value) => {
    setter(value);
    setError('');
  };

  // Runs one API call with loading + error handling.
  const run = async (action) => {
    setError('');
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const sendCode = () => {
    if (!isGucEmail(email)) {
      setError(EMAIL_DOMAIN_MESSAGE);
      return;
    }
    run(async () => {
      const res = await authApi.forgotPassword(email.trim());
      setNotice(res.message);
      setCooldown(res.cooldownSeconds);
      setExpiresInMinutes(res.expiresInMinutes);
      setRequestedEmail(email.trim());
      setCode('');
      setStep(STEPS.CODE);
    });
  };

  const resendCode = () => {
    if (cooldown > 0 || loading) return;
    run(async () => {
      const res = await authApi.forgotPassword(email.trim());
      setNotice('If this email is registered, a new code has been sent. Older codes no longer work.');
      setCooldown(res.cooldownSeconds);
      setRequestedEmail(email.trim());
      setCode('');
    });
  };

  const verifyCode = () => {
    if (!/^\d{6}$/.test(code)) {
      setError('Enter all 6 digits of the code');
      return;
    }
    run(async () => {
      try {
        const res = await authApi.verifyOtp(email.trim(), code);
        setResetToken(res.resetToken);
        setNotice('');
        setStep(STEPS.PASSWORD);
      } catch (err) {
        setCode(''); // let the user type the code again
        throw err;
      }
    });
  };

  const submitPassword = () => {
    if (!meetsPasswordRules(password)) {
      setError('Your new password does not meet all the requirements');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    run(async () => {
      await authApi.resetPassword(resetToken, password, confirmPassword);
      setStep(STEPS.DONE);
    });
  };

  const backToEmail = () => {
    setStep(STEPS.EMAIL);
    setCode('');
    setError('');
    setNotice('');
  };

  const backToCode = () => {
    if (requestedEmail !== email.trim()) return;
    setStep(STEPS.CODE);
    setError('');
  };

  return {
    step,
    email,
    setEmail: editing(setEmail),
    code,
    setCode: editing(setCode),
    password,
    setPassword: editing(setPassword),
    confirmPassword,
    setConfirmPassword: editing(setConfirmPassword),
    error,
    notice,
    loading,
    cooldown,
    canReturnToCode: Boolean(requestedEmail && requestedEmail === email.trim()),
    expiresInMinutes,
    sendCode,
    resendCode,
    verifyCode,
    submitPassword,
    backToEmail,
    backToCode,
  };
}
