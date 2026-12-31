import { useEffect } from 'react';

/** Mantém a tela ligada enquanto `active`. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let current = true;
    const request = (): void => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (next) => (current ? (lock = next) : void next.release()),
        () => {}, // bateria fraca, por exemplo: a tela pode apagar, nada mais muda
      );
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      current = false;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, [active]);
}
