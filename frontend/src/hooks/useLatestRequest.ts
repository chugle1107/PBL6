import { useCallback, useRef } from 'react';

/**
 * For a list that is fetched again when its filter changes: call it when a request starts, and the function it
 * returns says whether that request is still the newest. An older, slower answer must not replace a newer one.
 */
export const useLatestRequest = () => {
  const latest = useRef(0);
  return useCallback(() => {
    const mine = ++latest.current;
    return () => mine === latest.current;
  }, []);
};
