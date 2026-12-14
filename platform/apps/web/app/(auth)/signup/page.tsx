'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { generateIdentity, ready } from '@edoctour/crypto';
import { api, ApiError } from '@/lib/api';
import { saveIdentity, storageKind } from '@/lib/keystore';
import { setSession, homeFor, type Role } from '@/lib/session';
import { patientCategoryKeys } from '@/lib/clinical';
import { useT, type Copy } from '@/lib/i18n';
import { GOVERNORATES, SECTORS, SPECIALTIES } from '@/lib/directory';
import { ErrorLine, Notice, SimBadge } from '@/components/ui';
import { CodeStep, PhoneField, requestCode, usePhoneCode } from '@/components/PhoneCode';
import { AuthFrame } from '@/components/AuthFrame';
import { Icon, type IconName } from '@/components/Icon';

const ROLES: { role: Role; icon: IconName; label: Copy }[] = [
  { role: 'patient', icon: 'user', label: { ar: 'مريض', fr: 'Patient' } },
  { role: 'practitioner', icon: 'stethoscope', label: { ar: 'طبيب', fr: 'Médecin' } },
  { role: 'pharmacist', icon: 'pill', label: { ar: 'صيدلي', fr: 'Pharmacien' } },
];
const ERRORS: Record<string, Copy> = {
  invalid_code: { ar: 'الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا.', fr: 'Ce code est incorrect ou expiré. Demandez-en un nouveau.' },
  phone_registered: { ar: 'هذا الرقم لديه حساب بالفعل. ادخل بدلًا من ذلك.', fr: 'Ce numéro a déjà un compte. Connectez-vous plutôt.' },
  invalid_cnom: { ar: 'رقم التسجيل في عمادة الأطباء: من 4 إلى 8 أرقام.', fr: 'Numéro d’inscription au CNOM : 4 à 8 chiffres.' },
  invalid_fee: { ar: 'السعر بالدينار، دون كسور، وأقل من 500 دينار.', fr: 'Tarif en dinars entiers, inférieur à 500 TND.' },
  invalid_org: { ar: 'اكتب اسم العيادة أو المصلحة.', fr: 'Indiquez le nom du cabinet ou du service.' },
};

function Signup() {
  const t = useT();
  const router = useRouter();
  const q = useSearchParams().get('role');
  const role: Role = q === 'pharmacist' || q === 'practitioner' ? q : 'patient';
  const st = usePhoneCode();
  const [name, setName] = useState('');
  const [practice, setPractice] = useState({ specialty: 'general_medicine', sector: 'private' as 'public' | 'private', governorate: 'Tunis', orgName: '', fee: 50, cnomNumber: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const doctorReady = role !== 'practitioner' || (practice.orgName.trim().length > 1 && /^\d{4,8}$/.test(practice.cnomNumber));

  async function send() {
    setError(null); setBusy(true);
    try { await requestCode(st); } catch { setError(t({ ar: 'تحقّق من الرقم: 8 أرقام، أو 216+ ثم 8 أرقام.', fr: 'Vérifiez le numéro : 8 chiffres, ou +216 puis 8 chiffres.' })); } finally { setBusy(false); }
  }

  async function create() {
    setError(null); setBusy(true);
    try {
      await ready();
      const keys = generateIdentity(); // created here; the private halves never leave this browser
      const body: Record<string, unknown> = { phone: st.normalized, code: st.code, role, displayName: name.trim(), signPublic: keys.signPublic, boxPublic: keys.boxPublic };
      if (role === 'practitioner') body.practice = { specialty: practice.specialty, sector: practice.sector, governorate: practice.governorate, orgName: practice.orgName.trim(), cnomNumber: practice.cnomNumber, feeMillimes: practice.sector === 'public' ? 0 : Math.round(practice.fee) * 1000 };
      const r = await api<{ token: string; userId: string; patientId?: string; practitionerId?: string }>('/auth/register', { body });
      await saveIdentity(r.userId, keys);
      const session = { token: r.token, userId: r.userId, role, name: name.trim(), patientId: r.patientId, practitionerId: r.practitionerId };
      if (role === 'patient') await patientCategoryKeys(session, keys);
      setSession(session);
      router.push(role === 'patient' ? '/record?welcome=1' : homeFor(role));
    } catch (e) {
      const c = e instanceof ApiError ? e.code : '';
      setError(ERRORS[c] ? t(ERRORS[c]) : t({ ar: 'تعذّر إنشاء الحساب. حاول مرة أخرى.', fr: 'Le compte n’a pas pu être créé. Réessayez.' }));
      if (c === 'invalid_code') st.setDevCode(null);
    } finally { setBusy(false); }
  }

  const PROMISE = {
    patient: { ar: 'ملفك الطبي، بمفتاحك أنت.', fr: 'Votre dossier médical, avec votre propre clé.' },
    practitioner: { ar: 'استقبل مرضاك عن بعد، بملف يشاركونه معك.', fr: 'Recevez vos patients à distance, avec le dossier qu’ils vous partagent.' },
    pharmacist: { ar: 'تحقّق من كل وصفة قبل صرفها.', fr: 'Vérifiez chaque ordonnance avant de la délivrer.' },
  };
  const title = { patient: { ar: 'أنشئ ملفك الطبي', fr: 'Créez votre dossier médical' }, practitioner: { ar: 'سجّل كطبيب', fr: 'Inscription médecin' }, pharmacist: { ar: 'سجّل صيدليتك', fr: 'Inscrire votre pharmacie' } }[role];
  return (
    <AuthFrame promise={PROMISE[role]}>
      <div>
        <nav className="role-tabs" aria-label={t({ ar: 'نوع الحساب', fr: 'Type de compte' })}>
          {ROLES.map((r) => (
            <Link key={r.role} href={r.role === 'patient' ? '/signup' : `/signup?role=${r.role}`} aria-current={r.role === role ? 'page' : undefined}>
              <Icon name={r.icon} size={22} />{t(r.label)}
            </Link>
          ))}
        </nav>
        <h1>{t(title)}</h1>
        <p className="keynote"><Icon name="key" size={18} />
          <span>{t({ ar: 'تُنشأ مفاتيحك على هذا الجهاز وتبقى عليه. بها يُشفَّر ملفك وتُوقَّع وصفاتك.', fr: 'Vos clés sont créées sur cet appareil et y restent. Elles chiffrent votre dossier et signent vos ordonnances.' })}
            {storageKind() === 'memory' && ' ' + t({ ar: 'هذا المتصفح لا يستطيع حفظها: ستضيع عند إغلاق النافذة.', fr: 'Ce navigateur ne peut pas les conserver : elles seront perdues à la fermeture de l’onglet.' })}</span>
        </p>
        <label className="field">{role === 'practitioner' ? t({ ar: 'الاسم كما يظهر للمرضى', fr: 'Nom affiché aux patients' }) : t({ ar: 'الاسم واللقب', fr: 'Nom complet' })}
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" name="name" placeholder={role === 'practitioner' ? 'Dr …' : ''} />
        </label>
        {role === 'practitioner' && (
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: '0 0 1rem' }}>
            <legend className="sr-only">{t({ ar: 'معلومات العيادة', fr: 'Votre exercice' })}</legend>
            <div className="field">{t({ ar: 'القطاع', fr: 'Secteur' })}
              <div className="seg" role="group">
                {(['private', 'public'] as const).map((s) => <button key={s} type="button" aria-pressed={practice.sector === s} onClick={() => setPractice({ ...practice, sector: s })}>{t(SECTORS[s])}</button>)}
              </div>
            </div>
            <div className="grid-fields">
              <label className="field">{t({ ar: 'الاختصاص', fr: 'Spécialité' })}
                <select name="specialty" value={practice.specialty} onChange={(e) => setPractice({ ...practice, specialty: e.target.value })}>
                  {Object.entries(SPECIALTIES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
                </select>
              </label>
              <label className="field">{t({ ar: 'الولاية', fr: 'Gouvernorat' })}
                <select name="governorate" value={practice.governorate} onChange={(e) => setPractice({ ...practice, governorate: e.target.value })}>
                  {Object.entries(GOVERNORATES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
                </select>
              </label>
            </div>
            <label className="field">{practice.sector === 'public' ? t({ ar: 'المستشفى أو المصلحة', fr: 'Hôpital ou service' }) : t({ ar: 'اسم العيادة', fr: 'Nom du cabinet' })}
              <input name="orgName" value={practice.orgName} onChange={(e) => setPractice({ ...practice, orgName: e.target.value })} placeholder={practice.sector === 'public' ? 'CHU …' : 'Cabinet …'} />
            </label>
            <div className="grid-fields">
              <label className="field">{t({ ar: 'رقم التسجيل بعمادة الأطباء', fr: 'N° d’inscription CNOM' })}
                <input name="cnom" inputMode="numeric" value={practice.cnomNumber} onChange={(e) => setPractice({ ...practice, cnomNumber: e.target.value.replace(/\D/g, '').slice(0, 8) })} />
                <span className="field-hint"><SimBadge what="CNOM" /> {t({ ar: 'يُتحقق من الشكل فقط في هذا العرض.', fr: 'Seul le format est vérifié dans cette démo.' })}</span>
              </label>
              {practice.sector === 'private' ? (
                <label className="field">{t({ ar: 'سعر الاستشارة (دينار)', fr: 'Tarif de la consultation (TND)' })}
                  <input name="fee" type="number" min={0} max={499} step={1} value={practice.fee} onChange={(e) => setPractice({ ...practice, fee: Math.max(0, Math.min(499, Math.round(Number(e.target.value) || 0))) })} className="ltr" />
                </label>
              ) : <Notice icon="check">{t({ ar: 'استشارات القطاع العمومي مجانية للمرضى.', fr: 'Les consultations du secteur public sont gratuites pour les patients.' })}</Notice>}
            </div>
            <p className="small muted">{t({ ar: `يُفتح جدولك تلقائيًا من الإثنين إلى السبت، 9:00–13:00 و14:00–17:00، لمدة 14 يومًا.`, fr: 'Votre agenda s’ouvre automatiquement du lundi au samedi, 9 h–13 h et 14 h–17 h, sur 14 jours.' })}</p>
          </fieldset>
        )}
        {role === 'pharmacist' && <Notice icon="pill">{t({ ar: 'في هذا العرض، يُربط حسابك بصيدلية تجريبية في تونس.', fr: 'Dans cette démo, votre compte est rattaché à une pharmacie fictive à Tunis.' })}</Notice>}
        <PhoneField st={st} />
        <CodeStep st={st} busy={busy} onSend={send} onSubmit={create} disabled={!name.trim() || !doctorReady}
          submitLabel={role === 'patient' ? t({ ar: 'أنشئ ملفي', fr: 'Créer mon dossier' }) : t({ ar: 'أنشئ حسابي', fr: 'Créer mon compte' })} />
        <ErrorLine error={error} />
      </div>
      <p className="auth-switch">{t({ ar: 'لديك حساب؟', fr: 'Déjà un compte ?' })} <Link href={role === 'practitioner' ? '/login?as=practitioner' : '/login'}>{t({ ar: 'ادخل', fr: 'Se connecter' })}</Link></p>
    </AuthFrame>
  );
}

export default function Page() { return <Suspense><Signup /></Suspense>; }
