'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useLang, useT } from '@/lib/i18n';
import { Button, ErrorLine, Loading } from '@/components/ui';

type Appt = { appointmentId: string; patientId: string; patientName: string; startsAt: string; status: string };
type Grant = { grantId: string; patientId: string; categories: string[]; status: string; expiresAt: string };
const ASK = ['LAB', 'MED', 'NOTE'];

export default function DoctorHome() {
  const s = useRequire('practitioner');
  const t = useT();
  const { lang } = useLang();
  const [appts, setAppts] = useState<Appt[] | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!s) return;
    setAppts(await api('/bookings', { token: s.token }));
    setGrants(await api('/consent/grants', { token: s.token }));
  }, [s]);
  useEffect(() => { load(); }, [load]);

  async function ask(a: Appt) {
    setError(null);
    try {
      await api('/consent/requests', { token: s!.token, body: { patientId: a.patientId, categories: ASK, purpose: 'treatment', permissions: ['read', 'append', 'prescribe'], appointmentId: a.appointmentId } });
      setAsked(new Set([...asked, a.patientId]));
    } catch { setError(t({ en: 'The request was not sent. Try again.', fr: 'La demande n’a pas été envoyée. Réessayez.' })); }
  }

  if (!s || !appts) return <main className="wide"><Loading /></main>;
  const patients = [...new Map(appts.filter((a) => a.status === 'confirmed' || a.status === 'held').map((a) => [a.patientId, a])).values()];
  return (
    <main className="wide">
      <h1>{t({ en: 'Your patients', fr: 'Vos patients' })}</h1>
      <p className="muted">{s.name}. {t({ en: 'Records open only with the patient’s consent, and only the parts they share.', fr: 'Les dossiers s’ouvrent uniquement avec l’accord du patient, et seulement les parties partagées.' })}</p>
      <ErrorLine error={error} />
      {patients.length === 0 ? <p>{t({ en: 'No upcoming appointment.', fr: 'Aucun rendez-vous à venir.' })}</p> : (
        <ul className="rows">
          {patients.map((a) => {
            const g = grants.find((x) => x.patientId === a.patientId && x.status === 'active');
            return (
              <li key={a.patientId} data-testid="patient-row">
                <div>
                  <strong>{a.patientName}</strong>
                  <div className="muted small">{when(a.startsAt, lang)}</div>
                  {g && <div className="small">{t({ en: 'Shared with you', fr: 'Partagé avec vous' })}: {g.categories.map((c) => t(CATEGORY_NAMES[c] ?? { en: c, fr: c })).join(', ')}</div>}
                </div>
                <div className="aside">
                  {g ? <Link className="btn btn-primary" href={`/doctor/patients/${a.patientId}`}>{t({ en: 'Open record', fr: 'Ouvrir le dossier' })}</Link>
                    : asked.has(a.patientId) ? <span className="muted">{t({ en: 'Waiting for the patient', fr: 'En attente du patient' })}</span>
                    : <Button variant="secondary" onClick={() => ask(a)}>{t({ en: 'Request access', fr: 'Demander l’accès' })}</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
