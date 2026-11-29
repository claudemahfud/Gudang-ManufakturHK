'use client';

// ============================================================
// MULTI-TOUCH GESTURE ENGINE (1 s/d 5 Jari)
// Ramah Smartphone & Tablet Touchscreen:
// - 1 Jari: Tarik ke bawah (Pull-to-Refresh), Tahan 550ms (Hold Quick Info), Geser tepi (Sidebar)
// - 2 Jari: Cubit (Pinch In/Out -> Skala UI 90%-120%), Geser Kiri/Kanan (Maju/Mundur halaman)
// - 3 Jari: Geser Atas (Ke Atas), Geser Bawah (Mega Menu), Ketuk 3 Jari (Toggle Sidebar)
// - 4 Jari: Cubit 4 Jari (Ke Dashboard), Geser Kiri/Kanan (Pindah Menu Utama)
// - 5 Jari: Ketuk / Cubit 5 Jari (Buka Panel & Panduan Gestur Sentuh)
// ============================================================

export interface GestureEventInfo {
  ikon: string;
  label: string;
}

export const SKALA_KEY = 'ui_touch_scale';
export const SKALA_STEPS = [0.9, 1, 1.1, 1.2] as const;

export function bacaSkalaSentuh(): number {
  try {
    const v = Number(localStorage.getItem(SKALA_KEY));
    if (SKALA_STEPS.includes(v as (typeof SKALA_STEPS)[number])) return v;
  } catch {}
  return 1;
}

export function terapkanSkalaSentuh(skala: number) {
  try {
    localStorage.setItem(SKALA_KEY, String(skala));
  } catch {}
  if (typeof document !== 'undefined') {
    document.documentElement.style.fontSize = `${Math.round(skala * 16)}px`;
  }
}

export function jarak2Jari(t1: Touch, t2: Touch): number {
  return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
}

export function sebaranJari(touches: TouchList): number {
  if (touches.length < 2) return 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < touches.length; i++) {
    cx += touches[i].clientX;
    cy += touches[i].clientY;
  }
  cx /= touches.length;
  cy /= touches.length;
  let sum = 0;
  for (let i = 0; i < touches.length; i++) {
    sum += Math.hypot(touches[i].clientX - cx, touches[i].clientY - cy);
  }
  return sum / touches.length;
}

export function titikTengah(touches: TouchList): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (let i = 0; i < touches.length; i++) {
    x += touches[i].clientX;
    y += touches[i].clientY;
  }
  const n = Math.max(1, touches.length);
  return { x: x / n, y: y / n };
}

export function getarRingan(ms = 14) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {}
}
