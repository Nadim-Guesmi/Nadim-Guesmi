'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { tnd, when } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { useLang, useT } from '@/lib/i18n';
import { Button, Empty, ErrorLine, LinkButton, Loading, Notice, SimBadge } from '@/components/ui';
import { Icon } from '@/components/Icon';

type Stored = { intentId: string; amountMillimes: number; provider: string; doctor?: string; startsAt?: string; pid: string };

/** Stand-in for the D17 / Flouci hosted checkout. The booking is confirmed only after the server verifies the payment. */
export default function SimCheckout() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const { provider, ref } = useParams<{ provider: string; ref: string }>();
  const [info, setInfo] = useState<Stored | null | undefined>(undefined);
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
    } catch { setError(t({ ar: 'تعذّر تأكيد الدفع. لم يُخصم أي مبلغ مرتين: راجع مواعيدك.', fr: 'Le paiement n’a pas pu être confirmé. Rien n’a été débité deux fois : vérifiez vos rendez-vous.' })); }
    finally { setBusy(false); }
  }

  if (!s || info === undefined) return <main className="page"><Loading /></main>;
  if (!info) return <main className="page"><Empty icon="wallet" title={t({ ar: 'انتهت صلاحية رابط الدفع هذا.', fr: 'Ce lien de paiement a expiré.' })} action={<LinkButton href="/directory" variant="secondary">{t({ ar: 'ابدأ من صفحة الطبيب', fr: 'Recommencer depuis la fiche du médecin' })}</LinkButton>} /></main>;
  const amount = tnd(info.amountMillimes, lang);
  return (
    <main className="checkout">
      <div className="sheet">
        <p><SimBadge what={name} /></p>
        <span className={`pay-logo ${provider === 'D17' ? 'd17' : 'flouci'}`} style={{ margin: '0 auto 1rem', width: 64, height: 64, fontSize: '1rem' }}>{provider === 'D17' ? 'D17' : 'F'}</span>
        {!result && (
          <>
            <h1 className="small muted" style={{ fontWeight: 500 }}>{t({ ar: `الدفع عبر ${name}`, fr: `Paiement ${name}` })}</h1>
            <p className="amount" dir="ltr">{amount}</p>
            <p className="muted">{t({ ar: 'استشارة', fr: 'Consultation' })}{info.doctor ? <> · <bdi>{info.doctor}</bdi></> : ''}{info.startsAt ? <><br />{when(info.startsAt, lang)}</> : ''}</p>
            <div className="actions" style={{ justifyContent: 'center' }}>
              <Button size="lg" onClick={() => decide(true)} disabled={busy}>{t({ ar: 'أوافق على الدفع', fr: 'Valider le paiement' })}</Button>
              <Button variant="quiet" onClick={() => decide(false)} disabled={busy}>{t({ ar: 'رفض', fr: 'Refuser' })}</Button>
            </div>
          </>
        )}
        <div data-testid="booking-status" aria-live="polite">
          {result === 'succeeded' && (
            <>
              <div className="confirm-mark"><Icon name="check" size={32} /></div>
              <h1 style={{ fontSize: 'var(--step-2)' }}>{t({ ar: 'تم تأكيد الموعد.', fr: 'Rendez-vous confirmé.' })}</h1>
              <p>{t({ ar: `تم استلام الدفع: ${amount} عبر ${name}.`, fr: `Paiement reçu : ${amount} via ${name}.` })} {info.startsAt && t({ ar: `استشارتك بالفيديو ${when(info.startsAt, lang)}.`, fr: `Votre téléconsultation : ${when(info.startsAt, lang)}.` })}</p>
            </>
          )}
          {result === 'refunded' && <Notice tone="warn" icon="clock">{t({ ar: `انتهى الحجز قبل وصول الدفع، فأُفرج عن الموعد. سيُرجع إليك ${amount} على حساب ${name}.`, fr: `La réservation a expiré avant le paiement : le créneau a été libéré. ${amount} vous seront remboursés sur ${name}.` })}</Notice>}
          {result === 'failed' && <Notice tone="warn" icon="alert">{t({ ar: 'رُفض الدفع. موعدك يبقى محجوزًا حتى نهاية العدّاد.', fr: 'Le paiement a été refusé. Votre créneau reste réservé jusqu’à la fin du minuteur.' })}</Notice>}
          {result === 'pending' && <Notice icon="clock">{t({ ar: 'الدفع قيد المعالجة. راجع مواعيدك بعد دقيقة.', fr: 'Le paiement est en cours. Consultez vos rendez-vous dans une minute.' })}</Notice>}
        </div>
        {result && (
          <div className="actions" style={{ justifyContent: 'center' }}>
            <LinkButton href="/appointments" icon="calendar">{t({ ar: 'مواعيدي', fr: 'Mes rendez-vous' })}</LinkButton>
            {result === 'failed' && <LinkButton href={`/doctors/${info.pid}`} variant="secondary">{t({ ar: 'حاول مرة أخرى', fr: 'Réessayer' })}</LinkButton>}
          </div>
        )}
        <ErrorLine error={error} />
      </div>
    </main>
  );
}
