// A success message handed over by the previous page (navigate(path, { state: { flash } })), shown once:
// it is read when the page mounts and removed from the history entry, so a refresh or Back does not show it again.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export default function useFlash() {
  const location = useLocation();
  const navigate = useNavigate();
  const [flash, setFlash] = useState(location.state?.flash || '');
  useEffect(() => {
    if (!location.state?.flash) return;
    navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
  }, [location, navigate]);
  return [flash, setFlash];
}
