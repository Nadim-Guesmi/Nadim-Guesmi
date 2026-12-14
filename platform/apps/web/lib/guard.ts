'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession, homeFor, type Role, type Session } from './session';

/** Returns the session when it has the role; otherwise sends the visitor to sign in (or to their own home). */
export function useRequire(role: Role): Session | null {
  const s = useSession();
  const router = useRouter();
  useEffect(() => {
    if (s === null) router.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    else if (s && s.role !== role) router.replace(homeFor(s.role));
  }, [s, role, router]);
  return s && s.role === role ? s : null;
}
