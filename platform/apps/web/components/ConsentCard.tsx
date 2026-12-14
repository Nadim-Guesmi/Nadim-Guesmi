'use client';
import { useState } from 'react';
import { SENSITIVE, type Category } from '@edoctour/crypto';
import { CATEGORY_NAMES, PURPOSES, useT } from '@/lib/i18n';
import { Button } from './ui';

export type ConsentRequest = {
  requestId: string; practitionerId: string; practitionerName: string; categories: Category[]; permissions: string[]; purpose: string;
  appointmentId?: string; doctorKeys: { signPublic: string; boxPublic: string; fpr: string | null };
};
const DAYS: Record<string, number> = { treatment: 90, referral: 90, second_opinion: 30 };

/** Who, what, how long, in one sentence. The patient picks the categories; sensitive ones start unticked. */
export function ConsentCard({ req, onApprove, onDecline, busy }: { req: ConsentRequest; onApprove: (cats: Category[]) => void; onDecline: () => void; busy: boolean }) {
  const t = useT();
  const [picked, setPicked] = useState<Category[]>(req.categories.filter((c) => !SENSITIVE.includes(c)));
  const toggle = (c: Category) => setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]));
  const days = DAYS[req.purpose] ?? 90;
  const extra = [req.permissions.includes('append') && t({ en: 'add notes', fr: 'ajouter des notes' }), req.permissions.includes('prescribe') && t({ en: 'write prescriptions', fr: 'rédiger des ordonnances' })].filter(Boolean);
  return (
    <article className="consent" data-testid="consent-request">
      <p className="consent-sentence">
        {t({ en: `${req.practitionerName} asks to see parts of your record for ${days} days, for your ${t(PURPOSES[req.purpose] ?? PURPOSES.treatment)}.`, fr: `${req.practitionerName} demande à consulter une partie de votre dossier pendant ${days} jours, pour vos ${t(PURPOSES[req.purpose] ?? PURPOSES.treatment)}.` })}
      </p>
      <p>{t({ en: 'You choose what is shared:', fr: 'C’est vous qui choisissez ce qui est partagé :' })}</p>
      <div className="consent-cats" role="group" aria-label={t({ en: 'Shared parts of your record', fr: 'Parties partagées de votre dossier' })}>
        {req.categories.map((c) => (
          <label key={c} className="cat-toggle">
            <input type="checkbox" checked={picked.includes(c)} onChange={() => toggle(c)} name={`cat-${c}`} />
            {t(CATEGORY_NAMES[c])}
          </label>
        ))}
      </div>
      {extra.length > 0 && <p className="small">{t({ en: `They will also be able to ${extra.join(' and ')} in the parts you share.`, fr: `Ce médecin pourra aussi ${extra.join(' et ')} dans les parties partagées.` })}</p>}
      <p className="small muted">{t({ en: 'You can stop sharing at any time.', fr: 'Vous pouvez arrêter le partage à tout moment.' })}</p>
      <p className="small muted">{t({ en: 'Doctor key', fr: 'Clé du médecin' })} <span className="code" style={{ display: 'inline-block' }}>{req.doctorKeys.fpr}</span></p>
      <div className="row-actions">
        <Button onClick={() => onApprove(picked)} disabled={busy || picked.length === 0}>{t({ en: 'Share these', fr: 'Partager' })}</Button>
        <Button variant="secondary" onClick={onDecline} disabled={busy}>{t({ en: 'Decline', fr: 'Refuser' })}</Button>
      </div>
    </article>
  );
}
