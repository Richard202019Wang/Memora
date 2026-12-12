import { useEffect, useRef, useState, useLayoutEffect } from 'react';

export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return ref;
}
export function useCodeTimer() {
  const [seconds, set] = useState(0);
  useEffect(() => {
    if (!seconds) return;
    const id = setTimeout(() => set((v) => v - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);
  return { seconds, start: () => set(60), reset: () => set(0) };
}
