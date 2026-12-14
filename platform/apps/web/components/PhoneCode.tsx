'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { Button, SimBadge } from './ui';

/** Phone number, then a 6-digit code. The SMS is simulated: the code is shown on screen. */
export function usePhoneCode() {
  const [phone, setPhone] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  return { phone, setPhone, devCode, setDevCode, code, setCode, normalized: phone.replace(/[\s.-]/g, '') };
}
export type PhoneCodeState = ReturnType<typeof usePhoneCode>;

export function PhoneField({ st }: { st: PhoneCodeState }) {
  const t = useT();
  return (
    <label className="field">{t({ ar: 'رقم الهاتف الجوال', fr: 'Numéro de mobile' })}
      <input value={st.phone} onChange={(e) => { st.setPhone(e.target.value); st.setDevCode(null); }} type="tel" inputMode="tel" autoComplete="tel" name="phone" placeholder="+216 20 000 000" />
      <span className="field-hint">{t({ ar: '8 أرقام، أو 216+ ثم 8 أرقام. استعمل رقمًا وهميًا في هذا العرض.', fr: '8 chiffres, ou +216 puis 8 chiffres. Utilisez un numéro fictif dans cette démo.' })}</span>
    </label>
  );
}

export function CodeStep({ st, busy, onSend, onSubmit, submitLabel, disabled }: { st: PhoneCodeState; busy: boolean; onSend: () => void; onSubmit: () => void; submitLabel: string; disabled?: boolean }) {
  const t = useT();
  if (!st.devCode) return <Button size="lg" onClick={onSend} disabled={busy || disabled || st.normalized.length < 8} className="full">{t({ ar: 'أرسل لي رمزًا', fr: 'Recevoir un code' })}</Button>;
  return (
    <>
      <div className="sms" data-testid="sim-sms">
        <span><SimBadge what="SMS" /> {t({ ar: 'رمزك هو', fr: 'Votre code est' })}</span>
        <strong data-testid="dev-code">{st.devCode}</strong>
      </div>
      <label className="field">{t({ ar: 'الرمز المكوّن من 6 أرقام', fr: 'Code à 6 chiffres' })}
        <input className="otp" value={st.code} onChange={(e) => st.setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" name="code" autoFocus />
      </label>
      <div className="actions">
        <Button size="lg" onClick={onSubmit} disabled={busy || st.code.length !== 6}>{submitLabel}</Button>
        <Button variant="quiet" onClick={onSend} disabled={busy}>{t({ ar: 'رمز جديد', fr: 'Nouveau code' })}</Button>
      </div>
    </>
  );
}

export async function requestCode(st: PhoneCodeState) {
  const r = await api<{ devCode: string }>('/auth/otp', { body: { phone: st.normalized } });
  st.setDevCode(r.devCode); st.setCode('');
}
