'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { generateIdentity, ready } from '@edoctour/crypto';
import { api, ApiError } from '@/lib/api';
import { loadIdentity, saveIdentity } from '@/lib/keystore';
import { setSession, homeFor, type Role } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { ErrorLine, SimBadge } from '@/components/ui';
import { CodeStep, PhoneField, requestCode, usePhoneCode } from '@/components/PhoneCode';
import { AuthFrame } from '@/components/AuthFrame';
import { Icon } from '@/components/Icon';

type Me = { userId: string; role: Role; displayName: string; patientId?: string; practitionerId?: string; signPublic: string };

function Login() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const st = usePhoneCode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null); setBusy(true);
    try { await requestCode(st); } catch { setError(t({ ar: 'تحقّق من الرقم: 8 أرقام، أو 216+ ثم 8 أرقام.', fr: 'Vérifiez le numéro : 8 chiffres, ou +216 puis 8 chiffres.' })); } finally { setBusy(false); }
  }

  async function signIn() {
    setError(null); setBusy(true);
    try {
      await ready();
      const { token } = await api<{ token: string }>('/auth/login', { body: { phone: st.normalized, code: st.code } });
      let me = await api<Me>('/me', { token });
      let keys = await loadIdentity(me.userId);
      if (!keys && me.role !== 'patient') {
        // First sign-in of a sample doctor on this device: register this device's keys (identity checks are simulated).
        const fresh = generateIdentity();
        try {
          await api('/me/keys', { token, body: { signPublic: fresh.signPublic, boxPublic: fresh.boxPublic } });
          await saveIdentity(me.userId, fresh);
          keys = fresh;
          me = await api<Me>('/me', { token });
        } catch (e) { if (!(e instanceof ApiError && e.code === 'keys_already_registered')) throw e; }
      }
      if (!keys) {
        setError(me.role !== 'patient'
          ? t({ ar: 'مفاتيح التوقيع الخاصة بك موجودة على جهاز آخر. ادخل من ذلك الجهاز، أو أنشئ حساب طبيب جديدًا لهذا العرض.', fr: 'Vos clés de signature sont sur un autre appareil. Connectez-vous depuis celui-ci, ou créez un nouveau compte médecin pour cette démo.' })
          : t({ ar: 'هذا الجهاز لا يحمل مفاتيحك، لذلك لا يمكن فتح ملفك هنا. استعمل الجهاز الذي أنشأت عليه ملفك.', fr: 'Cet appareil ne contient pas vos clés : votre dossier ne peut pas être ouvert ici. Utilisez l’appareil où vous l’avez créé.' }));
        return;
      }
      setSession({ token, userId: me.userId, role: me.role, name: me.displayName, patientId: me.patientId, practitionerId: me.practitionerId });
      const next = params.get('next');
      router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : homeFor(me.role));
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'not_registered'
        ? t({ ar: 'لا يوجد حساب بهذا الرقم. أنشئ ملفك أولًا.', fr: 'Aucun compte pour ce numéro. Créez d’abord votre dossier.' })
        : t({ ar: 'الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا.', fr: 'Ce code est incorrect ou expiré. Demandez-en un nouveau.' }));
    } finally { setBusy(false); }
  }

  const doctor = params.get('as') === 'practitioner';
  return (
    <AuthFrame promise={doctor ? { ar: 'جدولك واستشاراتك ووصفاتك، في مكان واحد.', fr: 'Votre agenda, vos consultations et vos ordonnances, au même endroit.' } : undefined}>
      <div>
        <h1>{doctor ? t({ ar: 'دخول الأطباء', fr: 'Connexion médecin' }) : t({ ar: 'الدخول إلى ملفك', fr: 'Accéder à votre dossier' })}</h1>
        <p className="keynote"><Icon name="key" size={18} />{t({ ar: 'يُفتح ملفك بالمفاتيح المحفوظة على هذا الجهاز. لا كلمة سر لتتذكرها.', fr: 'Votre dossier s’ouvre avec les clés gardées sur cet appareil. Aucun mot de passe à retenir.' })}</p>
        <PhoneField st={st} />
        <CodeStep st={st} busy={busy} onSend={send} onSubmit={signIn} submitLabel={t({ ar: 'دخول', fr: 'Se connecter' })} />
        <ErrorLine error={error} />
        {doctor && (
          <details className="demo-accounts">
            <summary>{t({ ar: 'أطباء العرض التجريبي', fr: 'Médecins de démonstration' })}</summary>
            <p className="small muted"><SimBadge /> {t({ ar: 'أرقامهم من 21650000001+ إلى 21650000006+. أول من يدخل بحساب منها يحتفظ به حتى إعادة ضبط العرض: الأفضل أن تسجّل حساب طبيب خاصًا بك.', fr: 'Numéros +21650000001 à +21650000006. Le premier qui se connecte à l’un d’eux le garde jusqu’à la remise à zéro : mieux vaut créer votre propre compte médecin.' })}</p>
          </details>
        )}
      </div>
      <p className="auth-switch">{t({ ar: 'ليس لديك حساب؟', fr: 'Pas encore de compte ?' })} <Link href={doctor ? '/signup?role=practitioner' : '/signup'}>{t({ ar: 'أنشئ حسابًا', fr: 'Créer un compte' })}</Link></p>
    </AuthFrame>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
