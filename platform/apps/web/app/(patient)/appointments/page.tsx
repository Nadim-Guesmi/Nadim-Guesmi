'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { tnd, when } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { useLang, useT, type Copy } from '@/lib/i18n';
import { Loading } from '@/components/ui';

type Appt = { appointmentId: string; practitionerName: string; startsAt: string; feeMillimes: number; status: string };
const STATUS: Record<string, Copy> = {
  held: { en: 'Waiting for payment', fr: 'En attente de paiement' }, confirmed: { en: 'Confirmed', fr: 'Confirmé' },
  cancelled: { en: 'Cancelled', fr: 'Annulé' }, expired: { en: 'Hold expired', fr: 'Réservation expirée' },
};

export default function Appointments() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const [list, setList] = useState<Appt[] | null>(null);
  useEffect(() => { if (s) api<Appt[]>('/bookings', { token: s.token }).then(setList); }, [s]);
  if (!s || !list) return <main><Loading /></main>;
  return (
    <main>
      <h1>{t({ en: 'Appointments', fr: 'Rendez-vous' })}</h1>
      {list.length === 0 ? <p>{t({ en: 'No appointment yet.', fr: 'Aucun rendez-vous pour l’instant.' })} <Link href="/directory">{t({ en: 'Find a doctor', fr: 'Trouver un médecin' })}</Link></p> : (
        <ul className="rows">
          {list.map((a) => (
            <li key={a.appointmentId}>
              <div><strong>{a.practitionerName}</strong><div className="muted small">{when(a.startsAt, lang)}</div></div>
              <div className="aside"><div className="status">{t(STATUS[a.status] ?? { en: a.status, fr: a.status })}</div><div className="muted small">{a.feeMillimes ? tnd(a.feeMillimes) : t({ en: 'No fee', fr: 'Sans frais' })}</div></div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
