// Keeps track of the logged-in user for the whole app.
import { useCallback, useEffect, useMemo, useState } from 'react';
import AuthContext from './authContext';
import * as authApi from '../api/authApi';
import { resetSession, setSessionLostHandler } from '../api/axios';
import { disconnectSocket } from '../utils/socket';

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true until we know whether a session exists
  // True after the user clicked "Log out", so route guards don't show "Please log in to access this page".
  const [loggedOut, setLoggedOut] = useState(false);
  const [signedInHere, setSignedInHere] = useState(false);
  // Set when a request found the session gone: route guards send the user to /login with SESSION_EXPIRED_MESSAGE,
  // and after logging in they return to `returnTo` (the page they were on).
  const [sessionExpired, setSessionExpired] = useState(false);
  const [returnTo, setReturnTo] = useState(null);

  // api/axios.js calls this when a request is made after the session expired (e.g. "Try again").
  useEffect(() => {
    setSessionLostHandler(() => {
      // Keep the first page only: background requests (e.g. notifications) can fire again from the login page.
      const here = `${window.location.pathname}${window.location.search}`;
      if (!window.location.pathname.startsWith('/login')) setReturnTo((previous) => previous ?? here);
      setSessionExpired(true);
      setUser(null);
      disconnectSocket();
    });
    return () => setSessionLostHandler(() => {});
  }, []);

  // On page load/refresh, ask the backend who is logged in (the cookie is sent automatically).
  useEffect(() => {
    let ignore = false;
    authApi.me()
      .then((u) => { if (!ignore) setUser(u); })
      .catch(() => { if (!ignore) setUser(null); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  const login = useCallback(async (email, password) => {
    disconnectSocket();
    const loggedIn = await authApi.login({ email, password });
    resetSession();
    setSessionExpired(false);
    setUser(loggedIn);
    setSignedInHere(true);
    setLoggedOut(false);
    return loggedIn;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout(); // ask the backend to clear the login cookie
    } catch {
      // Ignore the error so logout() never throws. The finally block still logs the user out here.
    } finally {
      disconnectSocket();
      setLoggedOut(true); // stops route guards showing "Please log in to access this page"
      setSessionExpired(false);
      setReturnTo(null);
      setUser(null); // forget the user, so ProtectedRoute sends them to /login
    }
  }, []);

  const clearReturnTo = useCallback(() => setReturnTo(null), []);

  const value = useMemo(
    () => ({ user, loading, loggedOut, signedInHere, sessionExpired, returnTo, clearReturnTo, login, logout }),
    [user, loading, loggedOut, signedInHere, sessionExpired, returnTo, clearReturnTo, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
