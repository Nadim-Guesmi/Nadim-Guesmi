'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { generateIdentity, ready } from '@edoctour/crypto';
import { api, ApiError } from '@/lib/api';
import { saveIdentity, storageKind } from '@/lib/keystore';
import { setSession, homeFor, type Role } from '@/lib/session';
import { patientCategoryKeys } from '@/lib/clinical';
import { useT } from '@/lib/i18n';
import { Button, ErrorLine, SimBadge } from '@/components/ui';

function Signup() {
  const t = useT();
  const router = useRouter();
  const role: Role = useSearchParams().get('role') === 'pharmacist' ? 'pharmacist' : 'patient';
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setError(null); setBusy(true);
    try { setDevCode((await api<{ devCode: string }>('/auth/otp', { body: { phone } })).devCode); }
    catch { setError(t({ en: 'Check the phone number: 8 digits, or +216 then 8 digits.', fr: 'Vérifiez le numéro : 8 chiffres, ou +216 puis 8 chiffres.' })); }
    finally { setBusy(false); }
  }

  async function create() {
    setError(null); setBusy(true);
    try {
      await ready();
      const keys = generateIdentity(); // created here, in this browser; the private halves never leave it
      const r = await api<{ token: string; userId: string; patientId?: string }>('/auth/register', {
        body: { phone, code, role, displayName: name, signPublic: keys.signPublic, boxPublic: keys.boxPublic },
      });
      await saveIdentity(r.userId, keys);
      const session = { token: r.token, userId: r.userId, role, name, patientId: r.patientId };
      if (role === 'patient') await patientCategoryKeys(session, keys);
      setSession(session);
      router.push(role === 'patient' ? '/directory' : homeFor(role));
    } catch (e) {
      const c = e instanceof ApiError ? e.code : '';
      setError(c === 'invalid_code' ? t({ en: 'That code does not match. Ask for a new one.', fr: 'Ce code ne correspond pas. Demandez-en un nouveau.' })
        : c === 'phone_registered' ? t({ en: 'This number already has a record. Sign in instead.', fr: 'Ce numéro a déjà un dossier. Connectez-vous.' })
        : t({ en: 'The record could not be created. Try again.', fr: 'Le dossier n’a pas pu être créé. Réessayez.' }));
    } finally { setBusy(false); }
  }

  return (
    <main>
      <h1>{role === 'patient' ? t({ en: 'Create your record', fr: 'Créer votre dossier' }) : t({ en: 'Register a pharmacist', fr: 'Inscrire un pharmacien' })}</h1>
      <p className="muted">{t({ en: 'Your keys are created on this device and stay on it.', fr: 'Vos clés sont créées sur cet appareil et y restent.' })}
        {storageKind() === 'memory' && ' ' + t({ en: 'This browser cannot store them: they will be lost when you close the tab.', fr: 'Ce navigateur ne peut pas les conserver : elles seront perdues à la fermeture de l’onglet.' })}</p>
      <label className="field">{t({ en: 'Full name', fr: 'Nom complet' })}
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" name="name" />
      </label>
      <label className="field">{t({ en: 'Mobile number', fr: 'Numéro de mobile' })}
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" name="phone" placeholder="+21620000000" />
      </label>
      {!devCode ? (
        <Button onClick={sendCode} disabled={busy || !phone || !name.trim()}>{t({ en: 'Send me a code', fr: 'Recevoir un code' })}</Button>
      ) : (
        <>
          <p className="notice" data-testid="sim-sms"><SimBadge what="SMS" /> {t({ en: 'Your code is', fr: 'Votre code est' })} <strong data-testid="dev-code">{devCode}</strong></p>
          <label className="field">{t({ en: 'Code from the SMS', fr: 'Code reçu par SMS' })}
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" name="code" />
          </label>
          <Button onClick={create} disabled={busy || code.length !== 6}>{t({ en: 'Create my record', fr: 'Créer mon dossier' })}</Button>
        </>
      )}
      <ErrorLine error={error} />
    </main>
  );
}

export default function Page() { return <Suspense><Signup /></Suspense>; }
