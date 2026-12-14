'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { generateIdentity, ready } from '@edoctour/crypto';
import { api } from '@/lib/api';
import { loadIdentity, saveIdentity } from '@/lib/keystore';
import { setSession, homeFor, type Role } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { Button, ErrorLine, SimBadge } from '@/components/ui';

type Me = { userId: string; role: Role; displayName: string; patientId?: string; practitionerId?: string; signPublic: string };

function Login() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [phone, setPhone] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setError(null); setBusy(true);
    try { setDevCode((await api<{ devCode: string }>('/auth/otp', { body: { phone } })).devCode); }
    catch { setError(t({ en: 'Check the phone number.', fr: 'Vérifiez le numéro.' })); }
    finally { setBusy(false); }
  }

  async function signIn() {
    setError(null); setBusy(true);
    try {
      await ready();
      const { token } = await api<{ token: string }>('/auth/login', { body: { phone, code } });
      let me = await api<Me>('/me', { token });
      let keys = await loadIdentity(me.userId);
      if (!keys && me.role !== 'patient') {
        // First sign-in on this device (simulated verification: doctors are seeded as verified). Register this device's keys.
        keys = generateIdentity();
        await api('/me/keys', { token, body: { signPublic: keys.signPublic, boxPublic: keys.boxPublic } });
        await saveIdentity(me.userId, keys);
        me = await api<Me>('/me', { token });
      }
      if (!keys) {
        setError(t({ en: 'This device does not hold your keys, so your record cannot be opened here. Use the device where you created it. (Recovery is coming.)', fr: 'Cet appareil ne contient pas vos clés : votre dossier ne peut pas être ouvert ici. Utilisez l’appareil où vous l’avez créé.' }));
        return;
      }
      setSession({ token, userId: me.userId, role: me.role, name: me.displayName, patientId: me.patientId, practitionerId: me.practitionerId });
      const next = params.get('next');
      router.push(next && next.startsWith('/') ? next : homeFor(me.role));
    } catch {
      setError(t({ en: 'That code does not match, or this number has no account.', fr: 'Ce code ne correspond pas, ou ce numéro n’a pas de compte.' }));
    } finally { setBusy(false); }
  }

  return (
    <main>
      <h1>{params.get('as') === 'practitioner' ? t({ en: 'Doctor sign-in', fr: 'Connexion médecin' }) : t({ en: 'Sign in', fr: 'Se connecter' })}</h1>
      {params.get('as') === 'practitioner' && <p className="muted"><SimBadge /> {t({ en: 'Sample doctors are already verified. Their numbers are +21650000001 to +21650000006.', fr: 'Les médecins fictifs sont déjà vérifiés. Leurs numéros vont de +21650000001 à +21650000006.' })}</p>}
      <label className="field">{t({ en: 'Mobile number', fr: 'Numéro de mobile' })}
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" name="phone" />
      </label>
      {!devCode ? <Button onClick={sendCode} disabled={busy || !phone}>{t({ en: 'Send me a code', fr: 'Recevoir un code' })}</Button> : (
        <>
          <p className="notice"><SimBadge what="SMS" /> {t({ en: 'Your code is', fr: 'Votre code est' })} <strong data-testid="dev-code">{devCode}</strong></p>
          <label className="field">{t({ en: 'Code from the SMS', fr: 'Code reçu par SMS' })}
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" name="code" />
          </label>
          <Button onClick={signIn} disabled={busy || code.length !== 6}>{t({ en: 'Sign in', fr: 'Se connecter' })}</Button>
        </>
      )}
      <ErrorLine error={error} />
    </main>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
