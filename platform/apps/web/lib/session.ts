'use client';
import { useEffect, useState } from 'react';

export type Role = 'patient' | 'practitioner' | 'pharmacist';
export type Session = { token: string; userId: string; role: Role; name: string; patientId?: string; practitionerId?: string };

const KEY = 'edoctour.session';

export function getSession(): Session | null {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}
export function setSession(s: Session | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('edoctour-session'));
}

/** Current session; `undefined` while loading on the client, `null` when signed out. */
export function useSession(): Session | null | undefined {
  const [s, set] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const read = () => set(getSession());
    read();
    window.addEventListener('edoctour-session', read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener('edoctour-session', read); window.removeEventListener('storage', read); };
  }, []);
  return s;
}

export const homeFor = (r: Role) => (r === 'patient' ? '/record' : r === 'practitioner' ? '/doctor' : '/pharmacy');
