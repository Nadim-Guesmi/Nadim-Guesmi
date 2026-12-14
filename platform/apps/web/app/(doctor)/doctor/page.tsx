'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { dayLabel, localDate, time, tnd } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useLang, useT } from '@/lib/i18n';
import { Avatar, Button, Empty, ErrorLine, LinkButton, Loading, PageHead, Pill } from '@/components/ui';
import { Icon } from '@/components/Icon';

type Appt = { appointmentId: string; patientId: string; patientName: string; startsAt: string; status: string; consultState: string; feeMillimes: number };
type Grant = { grantId: string; patientId: string; categories: string[]; status: string; expiresAt: string };
const ASK = ['GEN', 'LAB', 'MED', 'NOTE'];

export default function DoctorAgenda() {
  const s = useRequire('practitioner');
  const t = useT();
  const { lang } = useLang();
  const [appts, setAppts] = useState<Appt[] | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!s) return;
    const [a, g] = await Promise.all([api<Appt[]>('/bookings', { token: s.token }), api<Grant[]>('/consent/grants', { token: s.token })]);
    setAppts(a); setGrants(g);
  }, [s]);
  useEffect(() => { load(); const i = setInterval(load, 8000); return () => clearInterval(i); }, [load]);

  async function ask(a: Appt) {
    setError(null);
    try {
      await api('/consent/requests', { token: s!.token, body: { patientId: a.patientId, categories: ASK, purpose: 'treatment', permissions: ['read', 'append', 'prescribe'], appointmentId: a.appointmentId } });
      setAsked(new Set([...asked, a.patientId]));
    } catch { setError(t({ ar: 'لم يُرسل الطلب. حاول مرة أخرى.', fr: 'La demande n’a pas été envoyée. Réessayez.' })); }
  }

  if (!s || !appts) return <main className="page wide"><Loading /></main>;
  const confirmed = appts.filter((a) => a.status === 'confirmed');
  const upcoming = confirmed.filter((a) => a.consultState !== 'ended');
  const done = confirmed.filter((a) => a.consultState === 'ended');
  const today = localDate(new Date().toISOString());
  const waiting = upcoming.filter((a) => a.consultState === 'waiting' || a.consultState === 'in_call');
  const groups = new Map<string, Appt[]>();
  for (const a of upcoming) groups.set(localDate(a.startsAt), [...(groups.get(localDate(a.startsAt)) ?? []), a]);
  const grantFor = (pid: string) => grants.find((x) => x.patientId === pid && x.status === 'active');

  const row = (a: Appt) => {
    const g = grantFor(a.patientId);
    return (
      <div key={a.appointmentId} className="appt" data-testid="patient-row">
        <div className="appt-time"><span className="t">{time(a.startsAt, lang)}</span><span className="d">{t({ ar: '30 دقيقة', fr: '30 min' })}</span></div>
        <div className="row-main" style={{ display: 'flex', gap: '.85rem', alignItems: 'center' }}>
          <Avatar name={a.patientName} size="sm" />
          <div>
            <p className="row-title"><bdi>{a.patientName}</bdi></p>
            <p className="row-meta">
              {a.consultState === 'waiting' && <Pill tone="yes"><Icon name="clock" size={13} />{t({ ar: 'ينتظرك الآن', fr: 'Vous attend' })}</Pill>}
              {a.consultState === 'in_call' && <Pill tone="live">{t({ ar: 'جارية', fr: 'En cours' })}</Pill>}
              {a.consultState === 'ended' && <Pill>{t({ ar: 'انتهت', fr: 'Terminée' })}</Pill>}
              {g ? <span><Icon name="unlock" size={14} /> {g.categories.map((c) => t(CATEGORY_NAMES[c] ?? { ar: c, fr: c })).join(lang === 'ar' ? '، ' : ', ')}</span>
                : <span><Icon name="lock" size={14} /> {t({ ar: 'لم يشارك ملفه بعد', fr: 'Dossier non partagé' })}</span>}
              <span>{a.feeMillimes ? tnd(a.feeMillimes, lang) : t({ ar: 'مجانًا', fr: 'Gratuit' })}</span>
            </p>
          </div>
        </div>
        <div className="appt-actions">
          {a.consultState !== 'ended' && <LinkButton href={`/consult/${a.appointmentId}`} icon="video" size="sm" variant={a.consultState === 'waiting' ? 'yes' : 'primary'}>{a.consultState === 'in_call' ? t({ ar: 'العودة إلى الاستشارة', fr: 'Reprendre' }) : t({ ar: 'ابدأ الاستشارة', fr: 'Démarrer' })}</LinkButton>}
          {g ? <LinkButton href={`/doctor/patients/${a.patientId}`} variant="secondary" size="sm" icon="record">{t({ ar: 'افتح الملف', fr: 'Ouvrir le dossier' })}</LinkButton>
            : asked.has(a.patientId) ? <span className="small muted">{t({ ar: 'في انتظار ردّ المريض', fr: 'En attente du patient' })}</span>
            : <Button variant="secondary" size="sm" icon="key" onClick={() => ask(a)}>{t({ ar: 'اطلب الاطلاع', fr: 'Demander l’accès' })}</Button>}
        </div>
      </div>
    );
  };

  return (
    <main className="page wide">
      <PageHead title={t({ ar: 'جدول مواعيدي', fr: 'Mon agenda' })}
        lede={<><bdi>{s.name}</bdi>. {t({ ar: 'لا يُفتح ملف المريض إلا بموافقته، وفي الأجزاء التي يشاركها فقط.', fr: 'Un dossier ne s’ouvre qu’avec l’accord du patient, et seulement pour les parties partagées.' })}</>}
        action={<Link href="/directory" className="small">{t({ ar: 'كيف يراني المرضى في الدليل', fr: 'Ma fiche dans l’annuaire' })}</Link>} />
      <div className="kpis">
        <div className="kpi"><b>{upcoming.filter((a) => localDate(a.startsAt) === today).length}</b><span>{t({ ar: 'استشارات اليوم', fr: 'consultations aujourd’hui' })}</span></div>
        <div className="kpi"><b>{waiting.length}</b><span>{t({ ar: 'مرضى في قاعة الانتظار', fr: 'patients en salle d’attente' })}</span></div>
        <div className="kpi"><b>{upcoming.length}</b><span>{t({ ar: 'مواعيد قادمة', fr: 'rendez-vous à venir' })}</span></div>
        <div className="kpi"><b>{grants.filter((g) => g.status === 'active').length}</b><span>{t({ ar: 'ملفات مشارَكة معك', fr: 'dossiers partagés avec vous' })}</span></div>
      </div>
      <ErrorLine error={error} />
      {upcoming.length === 0 ? (
        <Empty icon="calendar" title={t({ ar: 'لا مواعيد قادمة بعد.', fr: 'Aucun rendez-vous à venir.' })}>
          {t({ ar: 'جدولك مفتوح للحجز في الدليل من الإثنين إلى السبت. ستظهر هنا الحجوزات المؤكدة.', fr: 'Votre agenda est ouvert à la réservation du lundi au samedi. Les réservations confirmées apparaîtront ici.' })}
        </Empty>
      ) : [...groups.entries()].map(([d, list]) => (
        <section key={d} className="day-group">
          <h2 className="day-title">{dayLabel(list[0].startsAt, lang)}</h2>
          {list.map(row)}
        </section>
      ))}
      {done.length > 0 && (<><h2 className="section-title">{t({ ar: 'استشارات منتهية', fr: 'Consultations terminées' })}</h2>{done.slice(-10).reverse().map(row)}</>)}
    </main>
  );
}
