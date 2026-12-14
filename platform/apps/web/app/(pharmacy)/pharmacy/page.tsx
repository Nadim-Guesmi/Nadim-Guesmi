'use client';
import { useState } from 'react';
import { parseQr, openPrescriptionView, verifyPrescription, prescriptionToken, ready, type SignedPrescription, type PrescriptionToken } from '@edoctour/crypto';
import { api, ApiError } from '@/lib/api';
import { day } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { useLang, useT, type Copy } from '@/lib/i18n';
import { Button, ErrorLine, Loading, SimBadge } from '@/components/ui';

type Verify = { status: 'valid' | 'dispensed' | 'expired' | 'cancelled'; viewCiphertext: string; viewNonce: string; signed: { token: PrescriptionToken; sig: string }; prescriberSignPublic: string; prescriberName: string };
type Shown = { rx: SignedPrescription['rx']; sigOk: boolean; status: string; code: { rxId: string; verifySecret: string } };
const STATUS: Record<string, Copy> = {
  valid: { en: 'Valid', fr: 'Valide' }, dispensed: { en: 'Already dispensed', fr: 'Déjà délivrée' }, justDispensed: { en: 'Dispensed', fr: 'Délivrée' },
  expired: { en: 'Expired', fr: 'Expirée' }, cancelled: { en: 'Cancelled by the doctor', fr: 'Annulée par le médecin' },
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
      const opened = openPrescriptionView({ ciphertext: v.viewCiphertext, nonce: v.viewNonce }, code.viewKey, code.rxId);
      const sameAsRegistered = prescriptionToken(opened.rx).contentHash === v.signed.token.contentHash && opened.sig === v.signed.sig;
      setShown({ rx: opened.rx, sigOk: sameAsRegistered && verifyPrescription(opened, v.prescriberSignPublic), status: v.status, code });
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? t({ en: 'No prescription matches this code. Ask the patient to show it again.', fr: 'Aucune ordonnance ne correspond à ce code. Demandez au patient de le présenter à nouveau.' })
        : t({ en: 'This is not a readable E-Doctour prescription code.', fr: 'Ce n’est pas un code d’ordonnance E-Doctour lisible.' }));
    } finally { setBusy(false); }
  }

  async function dispense() {
    setBusy(true); setError(null);
    try { await api('/pharmacy/dispense', { token: s!.token, body: shown!.code }); setShown({ ...shown!, status: 'justDispensed' }); }
    catch (e) {
      if (e instanceof ApiError && e.status === 409) setShown({ ...shown!, status: e.code === 'already_dispensed' ? 'dispensed' : e.code });
      else setError(t({ en: 'Dispensing was not recorded. Try again.', fr: 'La délivrance n’a pas été enregistrée. Réessayez.' }));
    } finally { setBusy(false); }
  }

  if (!s) return <main><Loading /></main>;
  return (
    <main>
      <h1>{t({ en: 'Check a prescription', fr: 'Vérifier une ordonnance' })}</h1>
      <label className="field">{t({ en: 'Scan the QR code or paste its text', fr: 'Scannez le QR code ou collez son texte' })}
        <textarea name="qr" rows={3} value={qr} onChange={(e) => setQr(e.target.value)} placeholder="edrx:1:…" />
      </label>
      <Button onClick={check} disabled={busy || !qr.trim()}>{t({ en: 'Check', fr: 'Vérifier' })}</Button>
      <ErrorLine error={error} />
      {shown && (
        <section className="panel" style={{ marginTop: 'var(--ed-space-6)' }}>
          <p className="status" data-testid="rx-status" aria-live="polite">
            <span className={shown.status === 'valid' || shown.status === 'justDispensed' ? 'ok' : 'error'}>{t(STATUS[shown.status] ?? { en: shown.status, fr: shown.status })}</span>
          </p>
          {!shown.sigOk ? <p className="error">{t({ en: 'The signature does not match this prescription. Do not dispense.', fr: 'La signature ne correspond pas à cette ordonnance. Ne pas délivrer.' })}</p> : (
            <p className="small">{t({ en: 'Signed (E-Doctour key; TunTrust pending)', fr: 'Signée (clé E-Doctour ; TunTrust en attente)' })} <SimBadge what="TunTrust" /></p>
          )}
          <p>{shown.rx.prescriberName}. {t({ en: 'Issued', fr: 'Émise le' })} {day(shown.rx.issuedAt, lang)}, {t({ en: 'valid until', fr: 'valable jusqu’au' })} {day(shown.rx.validUntil, lang)}.</p>
          <ul className="rows" data-testid="rx-lines">
            {shown.rx.lines.map((l, i) => <li key={i}><div><strong>{l.dci} {l.strength}</strong><div>{l.dosage}, {l.durationDays} {t({ en: 'days', fr: 'jours' })}</div></div></li>)}
          </ul>
          {shown.status === 'valid' && shown.sigOk && <Button onClick={dispense} disabled={busy}>{t({ en: 'Dispense', fr: 'Délivrer' })}</Button>}
        </section>
      )}
    </main>
  );
}
