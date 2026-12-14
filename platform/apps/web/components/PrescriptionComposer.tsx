'use client';
import { useState } from 'react';
import {
  signPrescription, prescriptionToken, newViewKey, newVerifySecret, hashVerifySecret, sealPrescriptionView, qrPayload,
  encryptEntry, encryptEntryForPatient, signEntry, type IdentityKeys, type Prescription, type RxLine,
} from '@edoctour/crypto';
import { api } from '@/lib/api';
import { newId, type CategoryKeys } from '@/lib/clinical';
import { SAMPLE_DRUGS, allergyMatches } from '@/lib/drugs';
import type { Session } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { Button, ErrorLine, SimBadge } from './ui';
import { QrCode } from './QrCode';

type Props = { s: Session; me: IdentityKeys; pid: string; cks: CategoryKeys; allergies: string[] | null; onIssued: () => void };

/**
 * Signs the prescription in the browser. The record entry is encrypted (under the shared MED key, or sealed to the
 * patient), and the pharmacist view is encrypted under a key that exists only in the QR code.
 */
export function PrescriptionComposer({ s, me, pid, cks, allergies, onIssued }: Props) {
  const t = useT();
  const [dci, setDci] = useState(SAMPLE_DRUGS[0].dci);
  const drug = SAMPLE_DRUGS.find((d) => d.dci === dci)!;
  const [strength, setStrength] = useState(drug.strengths[0]);
  const [dosage, setDosage] = useState('');
  const [days, setDays] = useState(30);
  const [lines, setLines] = useState<RxLine[]>([]);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clash = allergies?.find((a) => allergyMatches(dci, a));

  const current = (): RxLine | null => (dosage.trim() ? { dci, strength: drug.strengths.includes(strength) ? strength : drug.strengths[0], dosage: dosage.trim(), durationDays: days } : null);

  async function issue() {
    const all = [...lines, ...(current() ? [current()!] : [])];
    if (!all.length) return;
    setBusy(true); setError(null);
    try {
      const now = new Date();
      const rx: Prescription = {
        rxId: newId('rx'), patientId: pid, prescriberId: s.practitionerId!, prescriberName: s.name,
        issuedAt: now.toISOString(), validUntil: new Date(now.getTime() + 30 * 86_400_000).toISOString(), lines: all,
      };
      const signed = signPrescription(rx, me);
      const viewKey = newViewKey(), verifySecret = newVerifySecret();
      const entryId = `ent_${rx.rxId}`;
      const h = { entryId, version: 1, patientId: pid, category: 'MED' as const };
      const qrText = qrPayload(rx.rxId, verifySecret, viewKey);
      // The code travels to the patient inside their encrypted record: the server never sees the view key.
      const payload = { resourceType: 'MedicationRequest', ...signed, qr: qrText };
      let enc: { ciphertext: string; nonce: string; wrappedDek?: string; sealedDek?: string };
      if (cks.MED) enc = encryptEntry(payload, h, cks.MED);
      else {
        const pk = await api<{ boxPublic: string }>(`/patients/${pid}/keys`, { token: s.token });
        enc = encryptEntryForPatient(payload, h, pk.boxPublic);
      }
      const entry = {
        entryId, version: 1, category: 'MED', resourceType: 'MedicationRequest', effectiveDate: now.toISOString().slice(0, 10), keyEpoch: 1, ...enc,
        authorSig: signEntry({ entryId, version: 1, patientId: pid, label: 'MED', ciphertext: enc.ciphertext, nonce: enc.nonce }, me),
      };
      await api('/prescriptions', {
        token: s.token,
        body: { token: prescriptionToken(rx), sig: signed.sig, kid: signed.kid, entry, verifySecretHash: hashVerifySecret(verifySecret), view: sealPrescriptionView(signed, viewKey) },
      });
      setQr(qrText);
      setLines([]); setDosage('');
      onIssued();
    } catch { setError(t({ ar: 'لم تصدر الوصفة. تحقّق من أن المريض شارك معك الوصفات.', fr: 'L’ordonnance n’a pas été émise. Vérifiez que le patient vous a partagé ses ordonnances.' })); }
    finally { setBusy(false); }
  }

  return (
    <section className="panel">
      <h2 className="panel-title">{t({ ar: 'الوصفة الطبية', fr: 'Ordonnance' })}</h2>
      {allergies === null && <p className="alert alert-warn">{t({ ar: 'الحساسيات غير مشارَكة معك، لذا لا يمكن التحقق من الوصفة مقابلها.', fr: 'Les allergies ne vous sont pas partagées : l’ordonnance ne peut pas être vérifiée.' })}</p>}
      {lines.length > 0 && <ul className="rx-lines" style={{ marginBottom: '1rem' }}>{lines.map((l, i) => <li key={i}><div dir="auto">{l.dci} {l.strength}, {l.dosage}, {l.durationDays} {t({ ar: 'يومًا', fr: 'jours' })}</div></li>)}</ul>}
      <div style={{ display: 'grid', gap: 'var(--ed-space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(10rem, 1fr))' }}>
        <label className="field">{t({ ar: 'الدواء (الاسم العلمي)', fr: 'Médicament (DCI)' })}
          <select name="dci" value={dci} onChange={(e) => { setDci(e.target.value); setStrength(SAMPLE_DRUGS.find((d) => d.dci === e.target.value)!.strengths[0]); }}>
            {SAMPLE_DRUGS.map((d) => <option key={d.dci}>{d.dci}</option>)}
          </select>
        </label>
        <label className="field">{t({ ar: 'الجرعة', fr: 'Dosage' })}
          <select name="strength" value={strength} onChange={(e) => setStrength(e.target.value)}>{drug.strengths.map((x) => <option key={x}>{x}</option>)}</select>
        </label>
        <label className="field">{t({ ar: 'المدة بالأيام', fr: 'Jours' })}
          <input name="days" type="number" min={1} max={90} value={days} onChange={(e) => setDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))} />
        </label>
      </div>
      <label className="field">{t({ ar: 'طريقة الاستعمال', fr: 'Posologie' })}
        <input name="dosage" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder={t({ ar: 'قرص واحد كل صباح', fr: '1 comprimé le matin' })} />
      </label>
      {clash && <p className="alert alert-error" role="alert" data-testid="allergy-warning">{t({ ar: `حساسية مسجّلة: ${clash}. تحقّق قبل وصف ${dci}.`, fr: `Allergie enregistrée : ${clash}. Vérifiez avant de prescrire ${dci}.` })}</p>}
      <div className="row-actions" style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
        <Button variant="secondary" disabled={!current()} onClick={() => { setLines([...lines, current()!]); setDosage(''); }}>{t({ ar: 'أضف دواءً آخر', fr: 'Ajouter un médicament' })}</Button>
        <Button icon="pill" onClick={issue} disabled={busy || (!lines.length && !current())}>{t({ ar: 'وقّع الوصفة', fr: 'Signer l’ordonnance' })}</Button>
      </div>
      <ErrorLine error={error} />
      {qr && (
        <div style={{ marginTop: 'var(--ed-space-6)' }}>
          <p className="alert alert-ok">{t({ ar: 'وُقّعت. يجد المريض هذا الرمز في ملفه، ويمكن لأي صيدلية التحقق منه.', fr: 'Signée. Le patient retrouve ce code dans son dossier ; toute pharmacie peut le vérifier.' })}</p>
          <QrCode text={qr} label={t({ ar: 'رمز QR للوصفة', fr: 'QR code de l’ordonnance' })} />
          <label className="field">{t({ ar: 'نص الرمز', fr: 'Texte du code' })}<textarea readOnly value={qr} data-testid="qr-text" rows={3} onFocus={(e) => e.target.select()} /></label>
          <p className="small muted"><SimBadge what="TunTrust" /> {t({ ar: 'موقّعة بمفتاحك في إي-دكتور؛ التوقيع القانوني عبر TunTrust قيد الانتظار.', fr: 'Signée avec votre clé E-Doctour ; la signature légale TunTrust est en attente.' })}</p>
        </div>
      )}
    </section>
  );
}
