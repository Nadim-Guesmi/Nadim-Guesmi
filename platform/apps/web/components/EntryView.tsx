'use client';
import type { OpenEntry } from '@/lib/clinical';
import { day } from '@/lib/format';
import { CATEGORY_NAMES, useLang, useT } from '@/lib/i18n';
import { Icon, type IconName } from './Icon';
import { QrCode } from './QrCode';

const CAT_ICON: Record<string, IconName> = { GEN: 'alert', MED: 'pill', LAB: 'file', NOTE: 'stethoscope', MH: 'lock', SRH: 'lock', SENSITIVE: 'lock' };

/** One decrypted record entry on the timeline. Its content is plaintext only inside this browser. */
export function EntryView({ e }: { e: OpenEntry }) {
  const t = useT();
  const { lang } = useLang();
  const p = e.payload;
  const catKey = e.trueCategory ?? e.category;
  const cat = CATEGORY_NAMES[catKey];
  const days = (n: number) => t({ ar: `${n} ${n === 1 ? 'يوم' : n === 2 ? 'يومان' : n <= 10 ? 'أيام' : 'يومًا'}`, fr: `${n} jour${n > 1 ? 's' : ''}` });
  let body: React.ReactNode;
  if (e.locked === 'tampered') body = <p className="alert alert-error" style={{ margin: 0 }}><Icon name="alert" size={18} />{t({ ar: 'فشل التحقق من توقيع هذا العنصر، لذلك لا يُعرض.', fr: 'Cette entrée a échoué au contrôle de signature et n’est pas affichée.' })}</p>;
  else if (e.locked === 'sealed_for_patient') body = <p className="muted">{t({ ar: 'مختوم للمريض. وحده يستطيع فتحه.', fr: 'Scellé pour le patient. Lui seul peut l’ouvrir.' })}</p>;
  else if (!p) body = <p className="muted"><Icon name="lock" size={16} /> {t({ ar: 'لا يوجد مفتاح لهذا الجزء من الملف على هذا الجهاز.', fr: 'Aucune clé pour cette partie du dossier sur cet appareil.' })}</p>;
  else if (p.kind === 'allergy') body = <p>{t({ ar: 'حساسية من', fr: 'Allergie à' })} <strong>{p.substance}</strong>{p.text ? <span className="muted">. {p.text}</span> : ''}</p>;
  else if (p.kind === 'soap') body = (
    <dl className="soap">
      {(['S', 'O', 'A', 'P'] as const).map((k) => p[k] ? (
        <div key={k}><dt>{{ S: t({ ar: 'الشكوى', fr: 'Motif' }), O: t({ ar: 'الفحص', fr: 'Examen' }), A: t({ ar: 'التشخيص', fr: 'Diagnostic' }), P: t({ ar: 'الخطة', fr: 'Conduite à tenir' }) }[k]}</dt><dd>{p[k]}</dd></div>
      ) : null)}
    </dl>
  );
  else if (p.rx) body = (
    <>
      <ul className="rx-lines">{p.rx.lines.map((l: any, i: number) => <li key={i}><span><strong dir="ltr">{l.dci} {l.strength}</strong> · {l.dosage} · {days(l.durationDays)}</span></li>)}</ul>
      <p className="small muted" style={{ marginTop: '.5rem' }}>{t({ ar: 'صالحة حتى', fr: 'Valable jusqu’au' })} {day(p.rx.validUntil, lang)}</p>
      {typeof p.qr === 'string' && (
        <details style={{ marginTop: '.5rem' }}>
          <summary>{t({ ar: 'أظهر الرمز للصيدلية', fr: 'Montrer le code à la pharmacie' })}</summary>
          <div className="qr-box">
            <QrCode text={p.qr} label={t({ ar: 'رمز QR للوصفة', fr: 'QR code de l’ordonnance' })} />
            <div style={{ flex: 1, minWidth: '12rem' }}>
              <p className="small">{t({ ar: 'تقرأ الصيدلية الأدوية فقط، ولا ترى بقية ملفك. لا يمكن صرف الوصفة مرتين.', fr: 'La pharmacie ne lit que les médicaments, jamais le reste de votre dossier. L’ordonnance ne peut pas être délivrée deux fois.' })}</p>
              <textarea readOnly value={p.qr} rows={3} data-testid="rx-code" className="code" aria-label={t({ ar: 'نص الرمز', fr: 'Texte du code' })} onFocus={(ev) => ev.target.select()} />
            </div>
          </div>
        </details>
      )}
    </>
  );
  else body = <p style={{ whiteSpace: 'pre-wrap' }}>{p.text ?? JSON.stringify(p)}</p>;
  return (
    <li className="entry" data-testid="entry" data-cat={catKey}>
      <span className="entry-dot"><Icon name={CAT_ICON[catKey] ?? 'record'} size={18} /></span>
      <div className="entry-card">
        <div className="entry-meta">
          <strong style={{ color: 'var(--ed-color-ink)' }}>{cat ? t(cat) : e.category}</strong>
          <span>{day(e.recordedAt, lang)}</span>
          <span>{e.authorKind === 'patient' ? t({ ar: 'أضفتَه بنفسك', fr: 'Ajouté par le patient' }) : <bdi>{e.authorName}</bdi>}</span>
          {e.signatureOk && <span className="signed" title={t({ ar: 'موقَّع من صاحبه ولم يتغيّر منذ ذلك.', fr: 'Signé par son auteur et inchangé depuis.' })}><Icon name="shield" size={15} />{t({ ar: 'موقَّع', fr: 'Signé' })}</span>}
        </div>
        <div className="entry-body">{body}</div>
      </div>
    </li>
  );
}
