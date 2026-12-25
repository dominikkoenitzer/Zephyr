import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/** Opens a path in the app. A new page starts at its top; the page you are on keeps its place. */
export function useGoTo() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return useCallback(
    (path) => navigate(path, { preventScrollReset: path.split('?')[0] === pathname }),
    [navigate, pathname]
  );
}
