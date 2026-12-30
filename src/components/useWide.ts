import { useEffect, useState } from 'react';

/** Is there room for something beside the plays? As the styles have it. */
const WIDE = '(min-width: 1100px)';
export function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const m = window.matchMedia(WIDE), on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
