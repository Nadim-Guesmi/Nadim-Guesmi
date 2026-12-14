'use client';
import type { OpenEntry } from '@/lib/clinical';
import { day } from '@/lib/format';
import { CATEGORY_NAMES, useLang, useT } from '@/lib/i18n';
import { QrCode } from './QrCode';

/** Renders one decrypted record entry. Content is only ever plaintext inside this browser. */
export function EntryView({ e }: { e: OpenEntry }) {
  const t = useT();
  const { lang } = useLang();
  const p = e.payload;
  const cat = CATEGORY_NAMES[e.trueCategory ?? e.category];
  let body: React.ReactNode;
  if (e.locked === 'tampered') body = <span className="error">{t({ en: 'This entry failed its signature check and is not shown.', fr: 'Cette entrée a échoué au contrôle de signature et n’est pas affichée.' })}</span>;
  else if (e.locked === 'sealed_for_patient') body = <span className="muted">{t({ en: 'Sealed for the patient. Only they can open it.', fr: 'Scellé pour le patient. Lui seul peut l’ouvrir.' })}</span>;
  else if (!p) body = <span className="muted">{t({ en: 'No key for this part of the record on this device.', fr: 'Aucune clé pour cette partie du dossier sur cet appareil.' })}</span>;
  else if (p.kind === 'allergy') body = <>{t({ en: 'Allergy', fr: 'Allergie' })}: <strong>{p.substance}</strong>{p.text ? `. ${p.text}` : ''}</>;
  else if (p.kind === 'soap') body = <dl style={{ margin: 0 }}>{(['S', 'O', 'A', 'P'] as const).map((k) => p[k] ? <div key={k}><dt style={{ display: 'inline', fontWeight: 600 }}>{k}: </dt><dd style={{ display: 'inline', margin: 0 }}>{p[k]}</dd></div> : null)}</dl>;
  else if (p.rx) body = (
    <>
      {t({ en: 'Prescription', fr: 'Ordonnance' })}: {p.rx.lines.map((l: any) => `${l.dci} ${l.strength}, ${l.dosage}, ${l.durationDays} ${t({ en: 'days', fr: 'jours' })}`).join('; ')}
      {typeof p.qr === 'string' && (
        <details style={{ marginTop: 'var(--ed-space-2)' }}>
          <summary>{t({ en: 'Show the code for the pharmacy', fr: 'Afficher le code pour la pharmacie' })}</summary>
          <QrCode text={p.qr} label={t({ en: 'Prescription QR code', fr: 'QR code de l’ordonnance' })} />
          <textarea readOnly value={p.qr} rows={3} data-testid="rx-code" aria-label={t({ en: 'Code text', fr: 'Texte du code' })} onFocus={(e) => e.target.select()} />
        </details>
      )}
    </>
  );
  else body = <>{p.text ?? JSON.stringify(p)}</>;
  return (
    <li data-testid="entry">
      <div>
        <div className="timeline-date">{day(e.recordedAt, lang)} · {cat ? t(cat) : e.category} · {e.authorKind === 'patient' ? t({ en: 'Patient-reported', fr: 'Déclaré par le patient' }) : e.authorName}</div>
        <div>{body}</div>
      </div>
      {e.signatureOk && <span className="small ok" title={t({ en: 'Signed by its author and unchanged since.', fr: 'Signé par son auteur et inchangé depuis.' })}>{t({ en: 'Signed', fr: 'Signé' })}</span>}
    </li>
  );
}
