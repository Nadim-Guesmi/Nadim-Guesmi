'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { dayLabel, time } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useLang, useT, type Copy } from '@/lib/i18n';
import { Empty, Loading, PageHead } from '@/components/ui';
import { Icon, type IconName } from '@/components/Icon';

type Row = { at: string; who: string; role: string; action: string; what: string | null; decision: 'permit' | 'deny'; grantId: string | null };
const ACTIONS: Record<string, { label: Copy; icon: IconName }> = {
  'record.read': { label: { ar: 'اطّلع على', fr: 'a consulté' }, icon: 'eye' },
  'record.append': { label: { ar: 'أضاف إلى', fr: 'a ajouté à' }, icon: 'plus' },
  'record.prescribe': { label: { ar: 'كتب وصفة', fr: 'a rédigé une ordonnance' }, icon: 'pill' },
  'consent.grant': { label: { ar: 'شاركتَ ملفك مع طبيب', fr: 'avez partagé votre dossier avec un médecin' }, icon: 'unlock' },
  'consent.revoke': { label: { ar: 'أوقفتَ مشاركة مع طبيب', fr: 'avez arrêté un partage' }, icon: 'lock' },
  'rx.verify': { label: { ar: 'تحقّق من وصفة', fr: 'a vérifié une ordonnance' }, icon: 'qr' },
  'rx.dispense': { label: { ar: 'صرف وصفة', fr: 'a délivré une ordonnance' }, icon: 'pill' },
  'consult.start': { label: { ar: 'بدأ استشارة بالفيديو معك', fr: 'a commencé une téléconsultation avec vous' }, icon: 'video' },
  'consult.end': { label: { ar: 'أنهى الاستشارة', fr: 'a terminé la consultation' }, icon: 'check' },
};

export default function AccessLog() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { if (s) api<Row[]>(`/patients/${s.patientId}/access-log`, { token: s.token }).then((r) => setRows([...r].reverse())); }, [s]);
  if (!s || !rows) return <main className="page"><Loading /></main>;
  const what = (w: string | null) => {
    const m = /^label:(.+)$/.exec(w ?? '');
    return m ? m[1].split(',').map((c) => (CATEGORY_NAMES[c] ? t(CATEGORY_NAMES[c]) : c === '*' ? t({ ar: 'ملفك كاملًا', fr: 'tout votre dossier' }) : c)).join(lang === 'ar' ? '، ' : ', ') : '';
  };
  const shown = rows.filter((r) => r.who !== 'You' || r.action.startsWith('consent'));
  return (
    <main className="page">
      <PageHead title={t({ ar: 'من اطّلع على ماذا', fr: 'Qui a consulté quoi' })}
        lede={t({ ar: 'كل اطّلاع على ملفك، مسموحًا كان أو مرفوضًا. لا يمكن تعديل هذه القائمة، حتى من إي-دكتور.', fr: 'Chaque accès à votre dossier, autorisé ou refusé. Cette liste ne peut pas être modifiée, même par E-Doctour.' })} />
      {shown.length === 0 ? <Empty icon="eye" title={t({ ar: 'لم يطّلع أحد على ملفك بعد.', fr: 'Personne n’a encore consulté votre dossier.' })} /> : (
        <ul className="log" data-testid="access-log">
          {shown.map((r, i) => {
            const a = ACTIONS[r.action];
            const you = r.who === 'You';
            return (
              <li key={i} data-testid="access-row" data-deny={r.decision === 'deny'}>
                <span className="log-icon"><Icon name={r.decision === 'deny' ? 'x' : a?.icon ?? 'eye'} size={18} /></span>
                <div>
                  <p className="log-text">
                    <strong>{you ? t({ ar: 'أنت', fr: 'Vous' }) : <bdi>{r.who}</bdi>}</strong> {a ? t(a.label) : r.action} {what(r.what)}
                    {r.decision === 'deny' && <strong style={{ color: '#A61B1B' }}> {r.action.startsWith('rx.') ? t({ ar: '(رُفض: صُرفت من قبل أو انتهت صلاحيتها)', fr: '(refusé : déjà délivrée ou expirée)' }) : t({ ar: '(رُفض: لا إذن)', fr: '(refusé : pas d’autorisation)' })}</strong>}
                  </p>
                  <span className="log-when">{dayLabel(r.at, lang)} · <span className="num" dir="ltr">{time(r.at, lang)}</span></span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="chain"><Icon name="shield" size={16} />{t({ ar: 'كل سطر مرتبط بالذي قبله ببصمة تشفيرية: أي حذف أو تعديل يُكشف.', fr: 'Chaque ligne est liée à la précédente par une empreinte : toute suppression ou modification se voit.' })}</p>
    </main>
  );
}
