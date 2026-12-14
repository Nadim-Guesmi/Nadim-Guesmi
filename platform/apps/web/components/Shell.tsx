'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { useLang, useT, type Copy } from '@/lib/i18n';
import { setSession, useSession, type Role } from '@/lib/session';

const NAV: Record<Role, { href: string; label: Copy }[]> = {
  patient: [
    { href: '/record', label: { en: 'My record', fr: 'Mon dossier' } },
    { href: '/directory', label: { en: 'Find a doctor', fr: 'Trouver un médecin' } },
    { href: '/appointments', label: { en: 'Appointments', fr: 'Rendez-vous' } },
    { href: '/consent', label: { en: 'Sharing', fr: 'Partage' } },
    { href: '/access-log', label: { en: 'Who saw what', fr: 'Qui a consulté' } },
  ],
  practitioner: [{ href: '/doctor', label: { en: 'Patients', fr: 'Patients' } }],
  pharmacist: [{ href: '/pharmacy', label: { en: 'Check a prescription', fr: 'Vérifier une ordonnance' } }],
};

export function Shell({ children }: { children: ReactNode }) {
  const s = useSession();
  const path = usePathname();
  const router = useRouter();
  const { lang, setLang } = useLang();
  const t = useT();
  return (
    <>
      <p className="demo-banner" role="note">
        {t({
          en: 'Public demo with sample data. It resets without notice. Do not enter real health information or your real phone number.',
          fr: 'Démo publique avec des données fictives, réinitialisée sans préavis. N’entrez ni données de santé réelles ni votre vrai numéro.',
        })}
      </p>
      <header className="shell-header">
        <div className="shell-bar">
          <Logo />
          <nav className="shell-nav" aria-label={t({ en: 'Main', fr: 'Principale' })}>
            {s && NAV[s.role].map((n) => (
              <Link key={n.href} href={n.href} aria-current={path === n.href ? 'page' : undefined}>{t(n.label)}</Link>
            ))}
            <button type="button" className="btn btn-quiet small" onClick={() => setLang(lang === 'en' ? 'fr' : 'en')} lang={lang === 'en' ? 'fr' : 'en'}>
              {lang === 'en' ? 'Français' : 'English'}
            </button>
            {s ? (
              <button type="button" className="btn btn-quiet small" onClick={() => { setSession(null); router.push('/'); }}>
                {t({ en: 'Sign out', fr: 'Se déconnecter' })}
              </button>
            ) : (
              <Link href="/login">{t({ en: 'Sign in', fr: 'Se connecter' })}</Link>
            )}
          </nav>
        </div>
      </header>
      {children}
      <footer className="footer">
        {t({
          en: 'Demo build. Doctors, clinics, prices and pharmacies are sample data. SMS codes, D17, Flouci and TunTrust signatures are simulated: no real money or identity is involved.',
          fr: 'Version de démonstration. Médecins, cliniques, tarifs et pharmacies sont fictifs. Codes SMS, D17, Flouci et signatures TunTrust sont simulés : aucun argent ni identité réels.',
        })}
      </footer>
    </>
  );
}
