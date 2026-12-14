'use client';
import { useState } from 'react';
import { parseQr, ready, type Prescription, type PrescriptionToken } from '@edoctour/crypto';
import { checkPrescription } from '@/lib/pharmacy';
import { api, ApiError } from '@/lib/api';
import { day } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { useLang, useT, type Copy } from '@/lib/i18n';
import { Button, ErrorLine, Loading, PageHead, Panel, SimBadge } from '@/components/ui';
import { Icon, type IconName } from '@/components/Icon';

type Verify = { status: 'valid' | 'dispensed' | 'expired' | 'cancelled'; viewCiphertext: string; viewNonce: string; signed: { token: PrescriptionToken; sig: string }; prescriberSignPublic: string; prescriberName: string };
type Shown = { rx?: Prescription; sigOk: boolean; status: string; code: { rxId: string; verifySecret: string } };
const STATUS: Record<string, { c: Copy; tone: 'ok' | 'bad' | 'warn'; icon: IconName; hint: Copy }> = {
  valid: { c: { ar: 'وصفة صالحة', fr: 'Ordonnance valide' }, tone: 'ok', icon: 'check', hint: { ar: 'التوقيع مطابق ولم تُصرف بعد.', fr: 'Signature conforme, pas encore délivrée.' } },
  justDispensed: { c: { ar: 'صُرفت', fr: 'Délivrée' }, tone: 'ok', icon: 'check', hint: { ar: 'سُجّل الصرف. لا يمكن صرفها مرة ثانية.', fr: 'Délivrance enregistrée. Elle ne peut plus être délivrée.' } },
  dispensed: { c: { ar: 'صُرفت سابقًا', fr: 'Déjà délivrée' }, tone: 'bad', icon: 'x', hint: { ar: 'لا تصرفها مرة أخرى.', fr: 'Ne la délivrez pas une seconde fois.' } },
  expired: { c: { ar: 'منتهية الصلاحية', fr: 'Expirée' }, tone: 'warn', icon: 'clock', hint: { ar: 'اطلب من المريض وصفة جديدة.', fr: 'Demandez une nouvelle ordonnance au patient.' } },
  cancelled: { c: { ar: 'ألغاها الطبيب', fr: 'Annulée par le médecin' }, tone: 'bad', icon: 'x', hint: { ar: 'لا تصرفها.', fr: 'Ne la délivrez pas.' } },
};

export default function Pharmacy() {
  const s = useRequire('pharmacist');
  const t = useT();
  const { lang } = useLang();
  const [qr, setQr] = useState('');
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Opens the view with the key from the code and re-checks the doctor's signature here, not on trust from the server. */
  async function check() {
    setBusy(true); setError(null); setShown(null);
    try {
      await ready();
      const code = parseQr(qr);
      const v = await api<Verify>('/pharmacy/verify', { token: s!.token, body: { rxId: code.rxId, verifySecret: code.verifySecret } });
      setShown({ ...checkPrescription(code, v), status: v.status, code });
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404
        ? t({ ar: 'لا توجد وصفة تطابق هذا الرمز. اطلب من المريض عرضه مرة أخرى.', fr: 'Aucune ordonnance ne correspond à ce code. Demandez au patient de le présenter à nouveau.' })
        : t({ ar: 'هذا ليس رمز وصفة إي-دكتور مقروءًا.', fr: 'Ce n’est pas un code d’ordonnance E-Doctour lisible.' }));
    } finally { setBusy(false); }
  }

  async function dispense() {
    setBusy(true); setError(null);
    try { await api('/pharmacy/dispense', { token: s!.token, body: shown!.code }); setShown({ ...shown!, status: 'justDispensed' }); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) setShown({ ...shown!, status: e.code === 'already_dispensed' ? 'dispensed' : e.code });
      else setError(t({ ar: 'لم يُسجَّل الصرف. حاول مرة أخرى.', fr: 'La délivrance n’a pas été enregistrée. Réessayez.' }));
    } finally { setBusy(false); }
  }

  if (!s) return <main className="page"><Loading /></main>;
  const st = shown ? (shown.sigOk && shown.rx ? STATUS[shown.status] : null) : null;
  return (
    <main className="page">
      <PageHead title={t({ ar: 'التحقق من وصفة', fr: 'Vérifier une ordonnance' })}
        lede={t({ ar: 'يُفتح محتوى الوصفة بالمفتاح الموجود داخل الرمز فقط، ويُعاد التحقق من توقيع الطبيب على هذا الجهاز.', fr: 'Le contenu s’ouvre uniquement avec la clé contenue dans le code ; la signature du médecin est revérifiée sur cet appareil.' })} />
      <Panel>
        <label className="field">{t({ ar: 'امسح رمز QR أو الصق نصّه', fr: 'Scannez le QR code ou collez son texte' })}
          <textarea name="qr" rows={3} dir="ltr" value={qr} onChange={(e) => setQr(e.target.value)} placeholder="edrx:1:…" />
        </label>
        <Button icon="qr" onClick={check} disabled={busy || !qr.trim()}>{t({ ar: 'تحقّق', fr: 'Vérifier' })}</Button>
      </Panel>
      <ErrorLine error={error} />
      {shown && (
        <section aria-live="polite">
          {st ? (
            <div className={`verdict verdict-${st.tone}`} data-testid="rx-status">
              <Icon name={st.icon} size={32} />
              <div><strong>{t(st.c)}</strong><span>{t(st.hint)}</span></div>
            </div>
          ) : (
            <div className="verdict verdict-bad" data-testid="rx-status">
              <Icon name="alert" size={32} />
              <div><strong>{t({ ar: 'التوقيع لا يطابق', fr: 'Signature non conforme' })}</strong><span>{t({ ar: 'لا تصرف هذه الوصفة.', fr: 'Ne délivrez pas cette ordonnance.' })}</span></div>
            </div>
          )}
          {shown.sigOk && shown.rx && (
            <Panel>
              <p className="row-meta" style={{ marginTop: 0 }}>
                <span><Icon name="stethoscope" size={15} /> <bdi>{shown.rx.prescriberName}</bdi></span>
                <span>{t({ ar: 'صدرت في', fr: 'Émise le' })} {day(shown.rx.issuedAt, lang)}</span>
                <span>{t({ ar: 'صالحة حتى', fr: 'Valable jusqu’au' })} {day(shown.rx.validUntil, lang)}</span>
              </p>
              <ul className="rx-lines" data-testid="rx-lines" style={{ margin: '1rem 0' }}>
                {shown.rx.lines.map((l, i) => <li key={i}><div><strong dir="ltr">{l.dci} {l.strength}</strong><div dir="auto">{l.dosage} · {l.durationDays} {t({ ar: 'يومًا', fr: 'jours' })}</div></div></li>)}
              </ul>
              <p className="small muted"><SimBadge what="TunTrust" /> {t({ ar: 'موقّعة بمفتاح الطبيب في إي-دكتور؛ التوقيع القانوني قيد الانتظار.', fr: 'Signée avec la clé E-Doctour du médecin ; signature légale en attente.' })}</p>
              {shown.status === 'valid' && <Button variant="yes" icon="check" onClick={dispense} disabled={busy}>{t({ ar: 'سجّل الصرف', fr: 'Enregistrer la délivrance' })}</Button>}
            </Panel>
          )}
        </section>
      )}
    </main>
  );
}
