'use client';

import { useEffect, useState } from 'react';

// Kunci paket untuk tampilan (menyembunyikan menu). Penegakannya tetap di server (requireAuthRole).
let janji: Promise<string[]> | null = null;

function muat() {
  janji ??= fetch('/api/profile')
    .then((r) => r.json())
    .then((j) => (j?.success ? (j.kunci as string[]) ?? [] : []))
    .catch(() => {
      janji = null;
      return [];
    });
  return janji;
}

export function useKunci(): string[] {
  const [kunci, setKunci] = useState<string[]>([]);
  useEffect(() => {
    let hidup = true;
    muat().then((k) => hidup && setKunci(k));
    return () => {
      hidup = false;
    };
  }, []);
  return kunci;
}
