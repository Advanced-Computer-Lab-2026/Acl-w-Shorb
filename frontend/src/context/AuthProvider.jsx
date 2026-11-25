// Keeps track of the logged-in user for the whole app.
import { useCallback, useEffect, useMemo, useState } from 'react';
import AuthContext from './authContext';
import * as authApi from '../api/authApi';

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true until we know whether a session exists
  // True after the user clicked "Log out", so route guards don't show "Please log in to access this page".
  const [loggedOut, setLoggedOut] = useState(false);
  const [signedInHere, setSignedInHere] = useState(false);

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
    const loggedIn = await authApi.login({ email, password });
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
      setLoggedOut(true); // stops route guards showing "Please log in to access this page"
      setUser(null); // forget the user, so ProtectedRoute sends them to /login
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, loggedOut, signedInHere, login, logout }),
    [user, loading, loggedOut, signedInHere, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
