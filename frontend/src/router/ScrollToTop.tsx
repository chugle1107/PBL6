import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** A page opened from a link starts at its top; Back and Forward keep the position the browser restores. */
export const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    if (type !== 'POP') window.scrollTo(0, 0);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
};
