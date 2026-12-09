import { useCallback, useState } from 'react';

function readStored(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeStored(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* storage unavailable — not persisted */ }
}

/** Open/closed state remembered in localStorage under `key` ('1' / '0'). */
export function usePersistedOpen(key: string, defaultOpen: boolean): [boolean, () => void] {
  const [open, setOpen] = useState(() => {
    const stored = readStored(key);
    return stored === null ? defaultOpen : stored === '1';
  });
  const toggle = useCallback(() => {
    setOpen((o) => {
      writeStored(key, o ? '0' : '1');
      return !o;
    });
  }, [key]);
  return [open, toggle];
}
