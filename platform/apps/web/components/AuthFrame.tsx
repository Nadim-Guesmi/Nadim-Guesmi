'use client';
import type { ReactNode } from 'react';
import { useT, type Copy } from '@/lib/i18n';
import { Icon, type IconName } from './Icon';
import { Keyhole } from './Logo';

const FACTS: { icon: IconName; title: Copy; text: Copy }[] = [
  { icon: 'key', title: { ar: 'لا كلمة سر', fr: 'Aucun mot de passe' }, text: { ar: 'رمز يصلك على هاتفك، ومفاتيح تبقى على جهازك.', fr: 'Un code sur votre téléphone, des clés qui restent sur votre appareil.' } },
  { icon: 'lock', title: { ar: 'مشفّر قبل أن يغادر جهازك', fr: 'Chiffré avant de quitter l’appareil' }, text: { ar: 'إي-دكتور يحفظ ملفك لكنه لا يستطيع قراءته.', fr: 'E-Doctour conserve votre dossier sans pouvoir le lire.' } },
  { icon: 'eye', title: { ar: 'كل اطّلاع مسجّل', fr: 'Chaque accès est inscrit' }, text: { ar: 'ترى من فتح ملفك، ومتى، ولماذا.', fr: 'Vous voyez qui a ouvert votre dossier, quand et pourquoi.' } },
];

/** Sign-in and sign-up: the brand's promise on one side, the form on the other. */
export function AuthFrame({ promise, children }: { promise?: Copy; children: ReactNode }) {
  const t = useT();
  return (
    <main className="auth-split">
      <aside className="auth-brand">
        <Keyhole />
        <h2>{t(promise ?? { ar: 'ملفك الطبي، بمفتاحك أنت.', fr: 'Votre dossier médical, avec votre propre clé.' })}</h2>
        <p>{t({ ar: 'تحجز، تستشير بالفيديو، وتشارك ما تختاره فقط مع الطبيب الذي تختاره.', fr: 'Réservez, consultez en vidéo, et ne partagez que ce que vous choisissez, avec le médecin que vous choisissez.' })}</p>
        <ul className="auth-facts">
          {FACTS.map((f) => <li key={f.icon}><Icon name={f.icon} size={20} /><span><strong>{t(f.title)}</strong>{t(f.text)}</span></li>)}
        </ul>
      </aside>
      <div className="auth-form">
        <div>
          {children}
          <p className="auth-warn"><Icon name="alert" size={16} />{t({ ar: 'نسخة تجريبية: استعمل رقمًا وهميًا ولا تُدخل معطيات صحية حقيقية.', fr: 'Démo : utilisez un numéro fictif et n’entrez aucune donnée de santé réelle.' })}</p>
        </div>
      </div>
    </main>
  );
}
