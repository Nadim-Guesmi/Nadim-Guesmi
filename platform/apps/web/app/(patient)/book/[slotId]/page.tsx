'use client';
import { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { tnd, when } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { useLang, useT } from '@/lib/i18n';
import { Button, ErrorLine, Loading, SimBadge } from '@/components/ui';
import type { DirectoryEntry } from '@/lib/directory';

type Hold = { appointmentId: string; status: 'held' | 'confirmed'; feeMillimes: number; holdExpiresAt: string | null };

function Book() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const router = useRouter();
  const { slotId } = useParams<{ slotId: string }>();
  const pid = useSearchParams().get('p');
  const [doc, setDoc] = useState<DirectoryEntry | null>(null);
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pid) return;
    api<DirectoryEntry[]>('/directory').then((l) => setDoc(l.find((d) => d.practitionerId === pid) ?? null));
    api<{ slotId: string; startsAt: string }[]>(`/practitioners/${pid}/slots`).then((l) => setStartsAt(l.find((x) => x.slotId === slotId)?.startsAt ?? null));
  }, [pid, slotId]);

  useEffect(() => {
    if (!hold?.holdExpiresAt) return;
    const tick = () => setLeft(Math.max(0, new Date(hold.holdExpiresAt!).getTime() - Date.now()));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [hold]);

  async function holdSlot() {
    setBusy(true); setError(null);
    try { setHold(await api<Hold>('/bookings/hold', { token: s!.token, body: { slotId } })); }
    catch (e) { setError(e instanceof ApiError && e.code === 'slot_taken' ? t({ en: 'Someone booked this slot a moment ago. Pick another time.', fr: 'Ce créneau vient d’être réservé. Choisissez une autre heure.' }) : t({ en: 'The slot could not be held. Try again.', fr: 'Le créneau n’a pas pu être réservé. Réessayez.' })); }
    finally { setBusy(false); }
  }

  async function pay(provider: 'D17' | 'FLOUCI') {
    setBusy(true); setError(null);
    try {
      const i = await api<{ intentId: string; providerRef: string; redirectUrl: string; amountMillimes: number }>('/payments/intents', { token: s!.token, body: { appointmentId: hold!.appointmentId, provider } });
      sessionStorage.setItem(`edoctour.intent.${i.providerRef}`, JSON.stringify({ ...i, provider, appointmentId: hold!.appointmentId, doctor: doc?.displayName, startsAt, slotId, pid }));
      const u = new URL(i.redirectUrl);
      router.push(u.pathname + u.search);
    } catch { setError(t({ en: 'The payment could not start. Your slot is still held.', fr: 'Le paiement n’a pas pu démarrer. Votre créneau reste réservé.' })); }
    finally { setBusy(false); }
  }

  if (!s) return <main><Loading /></main>;
  const mm = Math.floor(left / 60000), ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
  return (
    <main>
      <h1>{t({ en: 'Book a consultation', fr: 'Réserver une consultation' })}</h1>
      {doc && <p><strong>{doc.displayName}</strong>, {doc.orgName}. {startsAt && when(startsAt, lang)}. {doc.feeMillimes ? tnd(doc.feeMillimes) : t({ en: 'No fee (public sector).', fr: 'Sans frais (secteur public).' })}</p>}
      {!hold && <Button onClick={holdSlot} disabled={busy}>{t({ en: 'Hold this slot', fr: 'Réserver ce créneau' })}</Button>}
      {hold?.status === 'confirmed' && (
        <p className="notice ok" data-testid="booking-status">{t({ en: 'Your consultation is confirmed.', fr: 'Votre consultation est confirmée.' })}</p>
      )}
      {hold?.status === 'held' && (
        <section className="panel">
          <p>{t({ en: 'This slot is held for you for', fr: 'Ce créneau vous est réservé pendant' })} <strong>{mm}:{ss}</strong>. {t({ en: 'Pay to confirm it.', fr: 'Payez pour le confirmer.' })}</p>
          <p className="status">{tnd(hold.feeMillimes)}</p>
          <div className="row-actions">
            <Button onClick={() => pay('D17')} disabled={busy || left === 0}>{t({ en: 'Pay with D17', fr: 'Payer avec D17' })}</Button>
            <Button onClick={() => pay('FLOUCI')} disabled={busy || left === 0} variant="secondary">{t({ en: 'Pay with Flouci', fr: 'Payer avec Flouci' })}</Button>
          </div>
          <p className="small muted" style={{ marginTop: 12 }}><SimBadge /> {t({ en: 'D17 and Flouci are simulated in this demo.', fr: 'D17 et Flouci sont simulés dans cette démo.' })}</p>
        </section>
      )}
      <ErrorLine error={error} />
    </main>
  );
}
export default function Page() { return <Suspense><Book /></Suspense>; }
