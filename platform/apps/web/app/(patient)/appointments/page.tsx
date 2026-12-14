'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { dayLabel, time, tnd } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { useLang, useT, type Copy } from '@/lib/i18n';
import { SPECIALTIES } from '@/lib/directory';
import { Avatar, Button, Empty, ErrorLine, LinkButton, Loading, Notice, PageHead, Pill } from '@/components/ui';

type Appt = { appointmentId: string; practitionerName: string; practitionerId: string; startsAt: string; feeMillimes: number; status: string; consultState: string; orgName: string; specialties: string[] };
const STATE: Record<string, { label: Copy; tone: 'neutral' | 'ok' | 'warn' | 'live' }> = {
  held: { label: { ar: 'في انتظار الدفع', fr: 'En attente de paiement' }, tone: 'warn' },
  scheduled: { label: { ar: 'مؤكَّد', fr: 'Confirmé' }, tone: 'ok' },
  waiting: { label: { ar: 'في قاعة الانتظار', fr: 'En salle d’attente' }, tone: 'warn' },
  in_call: { label: { ar: 'جارية الآن', fr: 'En cours' }, tone: 'live' },
  ended: { label: { ar: 'انتهت', fr: 'Terminée' }, tone: 'neutral' },
};

export default function Appointments() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const [list, setList] = useState<Appt[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { if (s) setList(await api<Appt[]>('/bookings', { token: s.token })); }, [s]);
  useEffect(() => { load(); const i = setInterval(load, 15000); return () => clearInterval(i); }, [load]);

  async function cancel(a: Appt) {
    if (!confirm(t({ ar: 'هل تريد إلغاء هذا الموعد؟', fr: 'Annuler ce rendez-vous ?' }))) return;
    setError(null); setMsg(null);
    try {
      const r = await api<{ status: string; refundedMillimes?: number }>(`/bookings/${a.appointmentId}/cancel`, { token: s!.token, body: {} });
      setMsg(r.refundedMillimes ? t({ ar: `أُلغي الموعد. سيُرجع إليك ${tnd(r.refundedMillimes, lang)}.`, fr: `Rendez-vous annulé. ${tnd(r.refundedMillimes, lang)} vous seront remboursés.` }) : t({ ar: 'أُلغي الموعد.', fr: 'Rendez-vous annulé.' }));
      await load();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'too_late_to_refund'
        ? t({ ar: 'لا يمكن إلغاء موعد مدفوع قبل أقل من 24 ساعة من بدايته: يحتفظ الطبيب بالمبلغ.', fr: 'Un rendez-vous payé ne peut plus être annulé à moins de 24 h : le tarif reste dû au médecin.' })
        : t({ ar: 'تعذّر الإلغاء. حاول مرة أخرى.', fr: 'L’annulation n’a pas abouti. Réessayez.' }));
    }
  }

  if (!s || !list) return <main className="page"><Loading /></main>;
  const upcoming = list.filter((a) => a.consultState !== 'ended');
  const past = list.filter((a) => a.consultState === 'ended');
  const comma = lang === 'ar' ? '، ' : ', ';
  const row = (a: Appt) => {
    const st = a.status === 'held' ? STATE.held : STATE[a.consultState] ?? STATE.scheduled;
    const joinable = a.status === 'confirmed' && a.consultState !== 'ended';
    return (
      <div key={a.appointmentId} className="appt" data-testid="appointment">
        <div className="appt-time"><span className="t">{time(a.startsAt, lang)}</span><span className="d">{dayLabel(a.startsAt, lang)}</span></div>
        <div className="row-main" style={{ display: 'flex', gap: '.85rem', alignItems: 'center' }}>
          <Avatar name={a.practitionerName} size="sm" />
          <div>
            <p className="row-title"><bdi>{a.practitionerName}</bdi></p>
            <p className="row-meta"><span>{a.specialties.map((x) => (SPECIALTIES[x] ? t(SPECIALTIES[x]) : x)).join(comma)}</span><span>{a.feeMillimes ? tnd(a.feeMillimes, lang) : t({ ar: 'مجانًا', fr: 'Gratuit' })}</span><Pill tone={st.tone}>{t(st.label)}</Pill></p>
          </div>
        </div>
        <div className="appt-actions">
          {joinable && <LinkButton href={`/consult/${a.appointmentId}`} variant={a.consultState === 'in_call' ? 'yes' : 'primary'} icon="video" size="sm">{a.consultState === 'in_call' ? t({ ar: 'انضم الآن', fr: 'Rejoindre' }) : t({ ar: 'ادخل قاعة الانتظار', fr: 'Salle d’attente' })}</LinkButton>}
          {a.consultState === 'scheduled' && <Button variant="quiet" size="sm" onClick={() => cancel(a)}>{t({ ar: 'إلغاء', fr: 'Annuler' })}</Button>}
          {a.consultState === 'ended' && <LinkButton href="/record" variant="secondary" size="sm" icon="record">{t({ ar: 'الوصفة والملاحظات', fr: 'Ordonnance et notes' })}</LinkButton>}
        </div>
      </div>
    );
  };
  return (
    <main className="page wide">
      <PageHead title={t({ ar: 'مواعيدي', fr: 'Mes rendez-vous' })} lede={t({ ar: 'ادخل قاعة الانتظار وقت موعدك، وسيقبلك الطبيب في الاستشارة.', fr: 'Entrez en salle d’attente à l’heure du rendez-vous : le médecin vous fera entrer.' })}
        action={<LinkButton href="/directory" icon="plus" variant="secondary">{t({ ar: 'موعد جديد', fr: 'Nouveau rendez-vous' })}</LinkButton>} />
      {msg && <Notice tone="ok" icon="check">{msg}</Notice>}
      <ErrorLine error={error} />
      {upcoming.length === 0 ? (
        <Empty icon="calendar" title={t({ ar: 'لا مواعيد قادمة.', fr: 'Aucun rendez-vous à venir.' })} action={<LinkButton href="/directory" icon="search">{t({ ar: 'ابحث عن طبيب', fr: 'Trouver un médecin' })}</LinkButton>}>
          {t({ ar: 'احجز استشارة بالفيديو مع طبيب من القطاع العمومي أو الخاص.', fr: 'Réservez une téléconsultation avec un médecin du public ou du privé.' })}
        </Empty>
      ) : <div>{upcoming.map(row)}</div>}
      {past.length > 0 && (<><h2 className="section-title">{t({ ar: 'استشارات سابقة', fr: 'Consultations passées' })}</h2><div>{past.map(row)}</div></>)}
      <p className="small muted" style={{ marginTop: '1.5rem' }}>{t({ ar: 'في هذا العرض يمكنك دخول الاستشارة في أي وقت، دون انتظار ساعة الموعد.', fr: 'Dans cette démo, vous pouvez entrer en consultation à tout moment, sans attendre l’heure du rendez-vous.' })}</p>
    </main>
  );
}
