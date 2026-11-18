import { useEffect, useRef, useState, useCallback } from 'react';

export function useWakeLock() {
  const [isLocked, setIsLocked] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sentinelRef = useRef<any>(null);

  const requestLock = useCallback(async () => {
    if ('wakeLock' in navigator && !sentinelRef.current) {
      try {
        const sentinel = await (navigator as any).wakeLock.request('screen');
        sentinelRef.current = sentinel;
        setIsLocked(true);

        sentinel.addEventListener('release', () => {
          sentinelRef.current = null;
          setIsLocked(false);
        });
      } catch (err) {
        // Wake lock can fail if battery is low or not focused
        console.warn('Wake lock request error:', err);
      }
    }
  }, []);

  const releaseLock = useCallback(async () => {
    if (sentinelRef.current) {
      try {
        await sentinelRef.current.release();
      } catch {
        // ignore
      }
      sentinelRef.current = null;
      setIsLocked(false);
    }
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isLocked) {
        requestLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      releaseLock();
    };
  }, [isLocked, requestLock, releaseLock]);

  return { isLocked, requestLock, releaseLock };
}
