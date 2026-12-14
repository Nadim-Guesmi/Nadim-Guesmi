'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { tnd, when } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { useLang, useT } from '@/lib/i18n';
import { Button, ErrorLine, Loading, SimBadge } from '@/components/ui';

type Stored = { intentId: string; amountMillimes: number; provider: string; doctor?: string; startsAt?: string; slotId: string; pid: string };

/** Stand-in for the D17 / Flouci hosted checkout. The booking is confirmed only after the server verifies the payment. */
export default function SimCheckout() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const { provider, ref } = useParams<{ provider: string; ref: string }>();
  const [info, setInfo] = useState<Stored | null>(null);
  const [result, setResult] = useState<'succeeded' | 'failed' | 'refunded' | 'pending' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setInfo(JSON.parse(sessionStorage.getItem(`edoctour.intent.${ref}`) ?? 'null')); }, [ref]);
  const name = provider === 'D17' ? 'D17' : 'Flouci';

  async function decide(approve: boolean) {
    setBusy(true); setError(null);
    try {
      await api(`/payments/sim/${provider}/${ref}`, { token: s!.token, body: { approve } });
      setResult((await api<{ status: typeof result }>(`/payments/intents/${info!.intentId}/verify`, { token: s!.token, body: {} })).status);
    } catch { setError(t({ en: 'We could not confirm the payment. Nothing was charged twice: check your appointments.', fr: 'Nous n’avons pas pu confirmer le paiement. Rien n’a été débité deux fois : vérifiez vos rendez-vous.' })); }
    finally { setBusy(false); }
  }

  if (!s) return <main><Loading /></main>;
  if (!info) return <main><p>{t({ en: 'This payment link has expired. Start again from the doctor’s page.', fr: 'Ce lien de paiement a expiré. Recommencez depuis la fiche du médecin.' })}</p></main>;
  return (
    <main>
      <p><SimBadge what={name} /></p>
      <h1>{t({ en: `${name} checkout`, fr: `Paiement ${name}` })}</h1>
      {!result && (
        <section className="panel">
          <p className="status">{tnd(info.amountMillimes)}</p>
          <p>{t({ en: 'Consultation', fr: 'Consultation' })}{info.doctor ? `: ${info.doctor}` : ''}{info.startsAt ? `, ${when(info.startsAt, lang)}` : ''}</p>
          <div className="row-actions">
            <Button onClick={() => decide(true)} disabled={busy}>{t({ en: 'Approve payment', fr: 'Valider le paiement' })}</Button>
            <Button onClick={() => decide(false)} disabled={busy} variant="secondary">{t({ en: 'Decline', fr: 'Refuser' })}</Button>
          </div>
        </section>
      )}
      <div data-testid="booking-status" aria-live="polite">
        {result === 'succeeded' && <p className="notice"><span className="ok">{t({ en: 'Confirmed.', fr: 'Confirmé.' })}</span> {t({ en: `Payment received: ${tnd(info.amountMillimes)} via ${name}. Your consultation is confirmed${info.startsAt ? ' for ' + when(info.startsAt, lang) : ''}.`, fr: `Paiement reçu : ${tnd(info.amountMillimes)} via ${name}. Votre consultation est confirmée${info.startsAt ? ' pour ' + when(info.startsAt, lang) : ''}.` })}</p>}
        {result === 'refunded' && <p className="notice">{t({ en: `The hold ended before the payment arrived, so the slot was released. ${tnd(info.amountMillimes)} will be refunded to your ${name} account.`, fr: `La réservation a expiré avant le paiement : le créneau a été libéré. ${tnd(info.amountMillimes)} vous seront remboursés sur ${name}.` })}</p>}
        {result === 'failed' && <p className="notice">{t({ en: 'The payment was declined. Your slot stays held until the timer ends.', fr: 'Le paiement a été refusé. Votre créneau reste réservé jusqu’à la fin du minuteur.' })} <Link href={`/book/${info.slotId}?p=${info.pid}`}>{t({ en: 'Try again', fr: 'Réessayer' })}</Link></p>}
        {result === 'pending' && <p className="notice">{t({ en: 'The payment is still being processed. Check your appointments in a minute.', fr: 'Le paiement est en cours. Consultez vos rendez-vous dans une minute.' })}</p>}
      </div>
      {result && <Link className="btn btn-secondary" href="/appointments">{t({ en: 'See my appointments', fr: 'Voir mes rendez-vous' })}</Link>}
      <ErrorLine error={error} />
    </main>
  );
}
