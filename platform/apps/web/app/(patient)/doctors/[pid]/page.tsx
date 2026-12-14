'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { dayLabel, dayNum, localDate, time, tnd, weekday, when } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useLang, useT } from '@/lib/i18n';
import { GOVERNORATES, SECTORS, SPECIALTIES, type DirectoryEntry } from '@/lib/directory';
import { Avatar, Button, Empty, ErrorLine, LinkButton, Loading, Notice, Pill, SimBadge } from '@/components/ui';
import { Icon } from '@/components/Icon';

type Slot = { slotId: string; startsAt: string; minutes: number };
type Hold = { appointmentId: string; status: 'held' | 'confirmed'; feeMillimes: number; holdExpiresAt: string | null };

export default function DoctorBooking() {
  const t = useT();
  const { lang } = useLang();
  const s = useSession();
  const router = useRouter();
  const { pid } = useParams<{ pid: string }>();
  const [doc, setDoc] = useState<DirectoryEntry | null | 'missing'>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadSlots() {
    const from = new Date().toISOString(), to = new Date(Date.now() + 15 * 86_400_000).toISOString();
    const l = await api<Slot[]>(`/practitioners/${pid}/slots?from=${from}&to=${to}`);
    setSlots(l);
    // Arriving from the directory's "next time" button: that time is already chosen.
    const wanted = l.find((x) => x.slotId === new URLSearchParams(window.location.search).get('slot'));
    if (wanted) { setDay(localDate(wanted.startsAt)); setSlot((cur) => cur ?? wanted); return; }
    setDay((d) => d && l.some((x) => localDate(x.startsAt) === d) ? d : l[0] ? localDate(l[0].startsAt) : null);
  }
  useEffect(() => {
    api<DirectoryEntry[]>('/directory').then((l) => setDoc(l.find((d) => d.practitionerId === pid) ?? 'missing'));
    loadSlots().catch(() => setSlots([]));
  }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!hold?.holdExpiresAt) return;
    const tick = () => setLeft(Math.max(0, new Date(hold.holdExpiresAt!).getTime() - Date.now()));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [hold]);

  const days = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const x of slots ?? []) m.set(localDate(x.startsAt), [...(m.get(localDate(x.startsAt)) ?? []), x]);
    return [...m.entries()];
  }, [slots]);

  async function holdSlot() {
    if (!slot) return;
    setBusy(true); setError(null);
    try { setHold(await api<Hold>('/bookings/hold', { token: s!.token, body: { slotId: slot.slotId } })); setTimeout(() => document.querySelector('.sheet')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }
    catch (e) {
      if (e instanceof ApiError && e.code === 'slot_taken') { setError(t({ ar: 'حُجز هذا الموعد قبل لحظة. اختر وقتًا آخر.', fr: 'Ce créneau vient d’être réservé. Choisissez une autre heure.' })); setSlot(null); await loadSlots(); }
      else setError(t({ ar: 'تعذّر حجز الموعد. حاول مرة أخرى.', fr: 'Le créneau n’a pas pu être réservé. Réessayez.' }));
    } finally { setBusy(false); }
  }

  async function pay(provider: 'D17' | 'FLOUCI') {
    setBusy(true); setError(null);
    try {
      const i = await api<{ intentId: string; providerRef: string; redirectUrl: string; amountMillimes: number }>('/payments/intents', { token: s!.token, body: { appointmentId: hold!.appointmentId, provider } });
      const d = doc as DirectoryEntry;
      sessionStorage.setItem(`edoctour.intent.${i.providerRef}`, JSON.stringify({ ...i, provider, appointmentId: hold!.appointmentId, doctor: d.displayName, startsAt: slot!.startsAt, pid }));
      const u = new URL(i.redirectUrl);
      router.push(u.pathname + u.search);
    } catch { setError(t({ ar: 'تعذّر بدء الدفع. موعدك ما زال محجوزًا.', fr: 'Le paiement n’a pas pu démarrer. Votre créneau reste réservé.' })); }
    finally { setBusy(false); }
  }

  if (doc === 'missing') return <main className="page"><Empty icon="search" title={t({ ar: 'هذا الطبيب غير موجود في الدليل.', fr: 'Ce médecin n’est pas dans l’annuaire.' })} action={<LinkButton href="/directory" variant="secondary">{t({ ar: 'العودة إلى الدليل', fr: 'Retour à l’annuaire' })}</LinkButton>} /></main>;
  if (!doc) return <main className="page"><Loading /></main>;
  const comma = lang === 'ar' ? '، ' : ', ';
  const mm = Math.floor(left / 60000), ss = String(Math.floor((left % 60000) / 1000)).padStart(2, '0');
  const daySlots = days.find(([d]) => d === day)?.[1] ?? [];
  const patient = s?.role === 'patient';

  return (
    <main className="page wide">
      <p><Link href="/directory" className="small"><Icon name="back" size={16} /> {t({ ar: 'كل الأطباء', fr: 'Tous les médecins' })}</Link></p>
      <div className="profile">
        <Avatar name={doc.displayName} size="lg" />
        <div>
          <h1><bdi>{doc.displayName}</bdi></h1>
          <p className="row-meta">
            <span>{doc.specialties.map((x) => (SPECIALTIES[x] ? t(SPECIALTIES[x]) : x)).join(comma)}</span>
            <span><bdi>{doc.orgName}</bdi>{comma}{GOVERNORATES[doc.governorate] ? t(GOVERNORATES[doc.governorate]) : doc.governorate}</span>
            <Pill tone={doc.sector === 'public' ? 'ok' : 'neutral'}>{t(SECTORS[doc.sector])}</Pill>
            <Pill><Icon name="video" size={14} />{t({ ar: 'استشارة بالفيديو', fr: 'Téléconsultation' })}</Pill>
          </p>
        </div>
      </div>

      <div className="split">
        <section aria-labelledby="pick">
          <h2 id="pick" className="section-title" style={{ marginTop: 0 }}><Icon name="calendar" />{t({ ar: 'اختر يومًا ثم ساعة', fr: 'Choisissez un jour, puis une heure' })}</h2>
          {!slots ? <Loading /> : days.length === 0 ? (
            <Empty icon="calendar" title={t({ ar: 'لا مواعيد شاغرة في الأيام الـ14 القادمة.', fr: 'Aucun créneau libre dans les 14 prochains jours.' })}>{t({ ar: 'جرّب طبيبًا آخر من نفس الاختصاص.', fr: 'Essayez un autre médecin de la même spécialité.' })}</Empty>
          ) : (
            <>
              <div className="days" role="group" aria-label={t({ ar: 'الأيام', fr: 'Jours' })}>
                {days.map(([d, l]) => (
                  <button key={d} type="button" aria-pressed={d === day} onClick={() => { setDay(d); setSlot(null); }} disabled={!!hold}>
                    <span>{weekday(l[0].startsAt, lang)}</span><span>{dayNum(l[0].startsAt, lang)}</span>
                  </button>
                ))}
              </div>
              <p className="small muted">{day && daySlots[0] && dayLabel(daySlots[0].startsAt, lang)} · {t({ ar: `${daySlots.length} موعد شاغر`, fr: `${daySlots.length} créneau${daySlots.length > 1 ? 'x' : ''} libre${daySlots.length > 1 ? 's' : ''}` })}</p>
              <div className="times" role="group" aria-label={t({ ar: 'الساعات', fr: 'Heures' })} data-testid="times">
                {daySlots.map((x) => (
                  <button key={x.slotId} type="button" aria-pressed={slot?.slotId === x.slotId} onClick={() => setSlot(x)} disabled={!!hold}>{time(x.startsAt, lang)}</button>
                ))}
              </div>
            </>
          )}
        </section>

        <aside className="sticky">
          <div className="sheet">
            <h2 className="panel-title">{t({ ar: 'موعدك', fr: 'Votre rendez-vous' })}</h2>
            <dl className="summary">
              <div className="summary-row"><dt>{t({ ar: 'الطبيب', fr: 'Médecin' })}</dt><dd><bdi>{doc.displayName}</bdi></dd></div>
              <div className="summary-row"><dt>{t({ ar: 'الموعد', fr: 'Date' })}</dt><dd>{slot ? when(slot.startsAt, lang) : '—'}</dd></div>
              <div className="summary-row"><dt>{t({ ar: 'النوع', fr: 'Type' })}</dt><dd>{t({ ar: 'استشارة بالفيديو، 30 دقيقة', fr: 'Vidéo, 30 minutes' })}</dd></div>
              <div className="summary-row summary-total"><dt>{t({ ar: 'المبلغ', fr: 'Montant' })}</dt><dd className="num">{doc.feeMillimes ? tnd(doc.feeMillimes, lang) : t({ ar: 'مجانًا (قطاع عمومي)', fr: 'Gratuit (secteur public)' })}</dd></div>
            </dl>
            <ErrorLine error={error} />
            {!hold && (
              <div className="actions">
                {s === null || (s && !patient) ? (
                  s ? <Notice icon="user">{t({ ar: 'الحجز متاح لحسابات المرضى فقط.', fr: 'La réservation est réservée aux comptes patients.' })}</Notice>
                    : <LinkButton href={`/login?next=${encodeURIComponent(`/doctors/${pid}`)}`} size="lg">{t({ ar: 'ادخل لتحجز', fr: 'Connectez-vous pour réserver' })}</LinkButton>
                ) : (
                  <Button size="lg" className="full" onClick={holdSlot} disabled={busy || !slot} data-testid="hold">{doc.feeMillimes ? t({ ar: 'احجز هذا الموعد', fr: 'Réserver ce créneau' }) : t({ ar: 'أكّد الموعد', fr: 'Confirmer le rendez-vous' })}</Button>
                )}
              </div>
            )}
            {hold?.status === 'confirmed' && (
              <div data-testid="booking-status" style={{ marginTop: '1rem' }}>
                <Notice tone="ok" icon="check">{t({ ar: 'تم تأكيد استشارتك.', fr: 'Votre consultation est confirmée.' })} {slot && when(slot.startsAt, lang)}.</Notice>
                <LinkButton href="/appointments" variant="secondary">{t({ ar: 'مواعيدي', fr: 'Mes rendez-vous' })}</LinkButton>
              </div>
            )}
            {hold?.status === 'held' && (
              <div style={{ marginTop: '1rem' }}>
                <p className="timer" aria-live="polite"><Icon name="clock" />{t({ ar: 'الموعد محجوز لك لمدة', fr: 'Créneau réservé pour vous pendant' })} <span className="num">{mm}:{ss}</span></p>
                <p className="small">{t({ ar: 'ادفع لتأكيده. يُسترجع المبلغ كاملًا إذا ألغيت قبل 24 ساعة.', fr: 'Payez pour le confirmer. Remboursement intégral si vous annulez 24 h avant.' })}</p>
                <div className="pay-options">
                  <button type="button" className="pay-option" onClick={() => pay('D17')} disabled={busy || left === 0}>
                    <span className="pay-logo d17">D17</span><span><strong>{t({ ar: 'الدفع عبر D17', fr: 'Payer avec D17' })}</strong><br /><span className="small muted">{t({ ar: 'تطبيق البريد التونسي', fr: 'Application de La Poste Tunisienne' })}</span></span>
                  </button>
                  <button type="button" className="pay-option" onClick={() => pay('FLOUCI')} disabled={busy || left === 0}>
                    <span className="pay-logo flouci">F</span><span><strong>{t({ ar: 'الدفع عبر Flouci', fr: 'Payer avec Flouci' })}</strong><br /><span className="small muted">{t({ ar: 'محفظة إلكترونية', fr: 'Portefeuille mobile' })}</span></span>
                  </button>
                </div>
                <p className="small muted" style={{ marginTop: '.75rem' }}><SimBadge /> {t({ ar: 'D17 وFlouci في وضع المحاكاة: لن يُخصم أي مبلغ.', fr: 'D17 et Flouci sont simulés : rien ne sera débité.' })}</p>
              </div>
            )}
          </div>
        </aside>
      </div>
      {!hold && (
        <div className="book-bar" aria-hidden={!slot}>
          <div className="what">
            {slot ? <><b>{time(slot.startsAt, lang)}</b>{dayLabel(slot.startsAt, lang)}</> : t({ ar: 'اختر ساعة للحجز', fr: 'Choisissez une heure' })}
          </div>
          {s === null ? <LinkButton href={`/login?next=${encodeURIComponent(`/doctors/${pid}`)}`}>{t({ ar: 'ادخل لتحجز', fr: 'Se connecter' })}</LinkButton>
            : patient && <Button onClick={holdSlot} disabled={busy || !slot}>{doc.feeMillimes ? t({ ar: 'احجز', fr: 'Réserver' }) : t({ ar: 'أكّد', fr: 'Confirmer' })}</Button>}
        </div>
      )}
    </main>
  );
}
