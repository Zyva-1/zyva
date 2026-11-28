'use client';
import { useEffect, useState } from 'react';
/** True on screens >= 1024px. False on first render so phones never mount the desktop layout. */
export function useDesktop() {
  const [d, setD] = useState(false);
  useEffect(() => { const m = window.matchMedia('(min-width: 1024px)'); const f = () => setD(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return d;
}
