'use client';
import { useEffect, useState } from 'react';
import { useT, CATEGORY_NAMES, type Copy } from '@/lib/i18n';
import { Icon } from './Icon';
import { Avatar } from './ui';

const ASKED = ['LAB', 'MED'] as const;
const ALL = ['GEN', 'MED', 'LAB', 'NOTE', 'MH', 'SRH'] as const;
const SHORT: Record<string, Copy> = {
  LAB: { ar: 'تحاليلك', fr: 'vos analyses' },
  MED: { ar: 'وصفاتك الطبية', fr: 'vos ordonnances' },
};
const DAYS = [30, 90] as const;

/**
 * The landing page's live demo: the real consent sentence. Tapping a category inside the sentence takes it out of
 * the request, and the record below shows what would open. Nothing is sent: it is a rehearsal of the real screen.
 */
export function HeroConsent() {
  const t = useT();
  const [on, setOn] = useState<Record<string, boolean>>({ LAB: false, MED: false });
  // The page's one orchestrated moment: the request unlocks itself, chip by chip, once.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setOn({ LAB: true, MED: true }); return; }
    const a = setTimeout(() => setOn((o) => ({ ...o, LAB: true })), 900);
    const b = setTimeout(() => setOn((o) => ({ ...o, MED: true })), 1500);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  const [days, setDays] = useState<(typeof DAYS)[number]>(90);
  const chip = (c: (typeof ASKED)[number]) => (
    <button type="button" className="chip" aria-pressed={on[c]} onClick={() => setOn({ ...on, [c]: !on[c] })}>
      <Icon name={on[c] ? 'unlock' : 'lock'} />{t(SHORT[c])}
    </button>
  );
  const dur = (
    <button type="button" className="chip" aria-pressed="true" onClick={() => setDays(days === 90 ? 30 : 90)}
      aria-label={t({ ar: `المدة ${days} يومًا، اضغط للتغيير`, fr: `Durée ${days} jours, touchez pour changer` })}>
      <Icon name="clock" />{t({ ar: `${days} يومًا`, fr: `${days} jours` })}
    </button>
  );
  const shared = ASKED.filter((c) => on[c]);
  return (
    <figure className="demo-consent" aria-label={t({ ar: 'مثال تفاعلي لطلب اطلاع', fr: 'Exemple interactif de demande d’accès' })}>
      <div className="demo-consent-who">
        <Avatar name="Leila Ben Salah" />
        <div>
          <strong><bdi>Dr Leila Ben Salah</bdi></strong>
          <p className="muted">{t({ ar: 'أمراض القلب · مصحة الزياتين، تونس', fr: 'Cardiologie · Clinique Les Oliviers, Tunis' })}</p>
        </div>
      </div>
      <p className="consent-line">
        {t({ ar: 'تطلب الدكتورة الاطلاع على ', fr: 'Le Dr Ben Salah demande à consulter ' })}
        {chip('LAB')}{t({ ar: ' و', fr: ' et ' })}{chip('MED')}
        {t({ ar: ' لمدة ', fr: ' pendant ' })}{dur}{t({ ar: '.', fr: '.' })}
      </p>
      <ul className="vault" aria-live="polite">
        {ALL.map((c) => {
          const open = (shared as readonly string[]).includes(c);
          return (
            <li key={c} data-open={open}>
              <Icon name={open ? 'unlock' : 'lock'} size={16} />
              <span>{t(CATEGORY_NAMES[c])}</span>
              <span className="sr-only">{open ? t({ ar: 'مفتوح لهذه الطبيبة', fr: 'ouvert à ce médecin' }) : t({ ar: 'مغلق', fr: 'fermé' })}</span>
            </li>
          );
        })}
      </ul>
      <figcaption className="demo-consent-foot">
        <span className="muted">
          {shared.length === 0
            ? t({ ar: 'لن تطّلع على أي شيء. القرار لك.', fr: 'Elle ne verra rien. C’est vous qui décidez.' })
            : t({ ar: `ستطّلع على ${shared.length === 2 ? 'جزأين' : 'جزء واحد'} من ملفك فقط، لمدة ${days} يومًا.`, fr: `Elle verra ${shared.length} partie${shared.length > 1 ? 's' : ''} de votre dossier, pendant ${days} jours.` })}
        </span>
        <span className="small muted">{t({ ar: 'جرّب: اضغط على الكلمات الملوّنة', fr: 'Essayez : touchez les mots en couleur' })}</span>
      </figcaption>
    </figure>
  );
}
