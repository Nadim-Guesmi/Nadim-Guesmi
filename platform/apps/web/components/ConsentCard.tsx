'use client';
import { useState } from 'react';
import { SENSITIVE, type Category } from '@edoctour/crypto';
import { CATEGORY_NAMES, PURPOSES, useT } from '@/lib/i18n';
import { Avatar, Button } from './ui';
import { Icon } from './Icon';

export type ConsentRequest = {
  requestId: string; practitionerId: string; practitionerName: string; categories: Category[]; permissions: string[]; purpose: string;
  appointmentId?: string; doctorKeys: { signPublic: string; boxPublic: string; fpr: string | null };
};
const DAYS: Record<string, number> = { treatment: 90, referral: 90, second_opinion: 30 };

/** Who, what, how long, in one sentence. The patient picks the parts; sensitive ones always start unticked. */
export function ConsentCard({ req, onApprove, onDecline, busy }: { req: ConsentRequest; onApprove: (cats: Category[]) => void; onDecline: () => void; busy: boolean }) {
  const t = useT();
  const [picked, setPicked] = useState<Category[]>(req.categories.filter((c) => !SENSITIVE.includes(c)));
  const toggle = (c: Category) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const days = DAYS[req.purpose] ?? 90;
  const purpose = t(PURPOSES[req.purpose] ?? PURPOSES.treatment);
  const extra = [req.permissions.includes('append') && t({ ar: 'إضافة ملاحظات', fr: 'ajouter des notes' }), req.permissions.includes('prescribe') && t({ ar: 'كتابة وصفات', fr: 'rédiger des ordonnances' })].filter(Boolean) as string[];
  return (
    <article className="consent" data-testid="consent-request">
      <div className="demo-consent-who">
        <Avatar name={req.practitionerName} />
        <div><strong><bdi>{req.practitionerName}</bdi></strong><p className="muted small" style={{ margin: 0 }}>{t({ ar: 'طلب اطلاع على ملفك', fr: 'Demande d’accès à votre dossier' })}</p></div>
      </div>
      <p className="consent-line">
        {t({ ar: `يطلب الاطلاع على أجزاء من ملفك لمدة ${days} يومًا، من أجل ${purpose}.`, fr: `Demande à consulter une partie de votre dossier pendant ${days} jours, pour ${purpose}.` })}
      </p>
      <p className="small">{t({ ar: 'أنت من يختار ما تتم مشاركته:', fr: 'C’est vous qui choisissez ce qui est partagé :' })}</p>
      <div className="consent-cats" role="group" aria-label={t({ ar: 'الأجزاء المشارَكة من ملفك', fr: 'Parties partagées de votre dossier' })}>
        {req.categories.map((c) => (
          <label key={c} className="cat-toggle" data-sensitive={SENSITIVE.includes(c)}>
            <input type="checkbox" checked={picked.includes(c)} onChange={() => toggle(c)} name={`cat-${c}`} />
            <Icon name={picked.includes(c) ? 'unlock' : 'lock'} size={16} />{t(CATEGORY_NAMES[c])}
          </label>
        ))}
      </div>
      {extra.length > 0 && <p className="small">{t({ ar: `ويمكنه أيضًا ${extra.join(' و')} في الأجزاء التي تشاركها.`, fr: `Ce médecin pourra aussi ${extra.join(' et ')} dans les parties partagées.` })}</p>}
      <p className="fpr"><Icon name="key" size={15} />{t({ ar: 'مفتاح الطبيب', fr: 'Clé du médecin' })} <span className="code">{req.doctorKeys.fpr}</span></p>
      <div className="actions">
        <Button variant="yes" size="lg" icon="unlock" onClick={() => onApprove(picked)} disabled={busy || picked.length === 0}>{t({ ar: 'شارك ما اخترته', fr: 'Partager ma sélection' })}</Button>
        <Button variant="quiet" onClick={onDecline} disabled={busy}>{t({ ar: 'رفض', fr: 'Refuser' })}</Button>
      </div>
      <p className="small muted" style={{ marginTop: '1rem', marginBottom: 0 }}>{t({ ar: 'يمكنك إيقاف المشاركة في أي وقت من هذه الصفحة.', fr: 'Vous pouvez arrêter le partage à tout moment depuis cette page.' })}</p>
    </article>
  );
}
