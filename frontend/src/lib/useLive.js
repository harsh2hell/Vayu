import { useCallback, useEffect, useRef, useState } from 'react';

// Polls a loader while the tab is visible. Keeps the last good data on error.
// Until the first success it retries every 10 s, so a server that is waking up is picked up quickly.
export function useLive(loader, { interval = 60000, deps = [] } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const hasData = useRef(false);
  const retryTimer = useRef(null);

  const load = useCallback(async () => {
    clearTimeout(retryTimer.current);
    try {
      const result = await loaderRef.current();
      hasData.current = true;
      setData(result);
      setError(null);
    } catch (e) {
      setError(e);
      if (!hasData.current) retryTimer.current = setTimeout(() => loadRef.current(), 10000);
    } finally {
      setLoading(false);
    }
  }, []);
  const loadRef = useRef(load);

  useEffect(() => {
    load();
    if (!interval) return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, interval);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); clearTimeout(retryTimer.current); document.removeEventListener('visibilitychange', onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload: load };
}
