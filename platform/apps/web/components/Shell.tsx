'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { Icon, type IconName } from './Icon';
import { useLang, useT, type Copy } from '@/lib/i18n';
import { setSession, useSession, homeFor, type Role } from '@/lib/session';

const DEMO: Copy = {
  ar: 'نسخة تجريبية عامة ببيانات وهمية تُمسح دون إشعار. لا تُدخل معطيات صحية حقيقية ولا رقم هاتفك الحقيقي.',
  fr: 'Démo publique avec des données fictives, effacées sans préavis. N’entrez ni données de santé réelles ni votre vrai numéro.',
};
type NavItem = { href: string; label: Copy; icon: IconName };
const NAV: Record<Role, NavItem[]> = {
  patient: [
    { href: '/record', label: { ar: 'ملفي', fr: 'Mon dossier' }, icon: 'record' },
    { href: '/directory', label: { ar: 'الأطباء', fr: 'Médecins' }, icon: 'search' },
    { href: '/appointments', label: { ar: 'مواعيدي', fr: 'Rendez-vous' }, icon: 'calendar' },
    { href: '/consent', label: { ar: 'المشاركة', fr: 'Partage' }, icon: 'key' },
    { href: '/access-log', label: { ar: 'من اطّلع', fr: 'Accès' }, icon: 'eye' },
  ],
  practitioner: [
    { href: '/doctor', label: { ar: 'جدول المواعيد', fr: 'Agenda' }, icon: 'calendar' },
    { href: '/directory', label: { ar: 'دليل الأطباء', fr: 'Annuaire' }, icon: 'search' },
  ],
  pharmacist: [{ href: '/pharmacy', label: { ar: 'التحقق من وصفة', fr: 'Vérifier une ordonnance' }, icon: 'qr' }],
};

/** Language switch: always names the other language in that language. */
export function LangSwitch({ className = '' }: { className?: string }) {
  const { lang, setLang } = useLang();
  const other = lang === 'ar' ? 'fr' : 'ar';
  return (
    <button type="button" className={`lang-switch ${className}`} onClick={() => setLang(other)} lang={other}>
      <Icon name="globe" size={18} />{other === 'fr' ? 'Français' : 'العربية'}
    </button>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const s = useSession();
  const path = usePathname();
  const router = useRouter();
  const t = useT();
  const immersive = path.startsWith('/consult/');
  if (immersive) return <>{children}</>;
  const nav = s ? NAV[s.role] : [];
  const active = (href: string) => path === href || (href !== '/' && path.startsWith(href + '/'));
  return (
    <div className={`app${s ? ' signed-in' : ''}${s && s.role === 'patient' ? ' has-tabbar' : ''}${path === '/login' || path === '/signup' ? ' auth-route' : ''}${path.startsWith('/doctors/') ? ' has-book-bar' : ''}`}>
      <a className="skip" href="#main">{t({ ar: 'انتقل إلى المحتوى', fr: 'Aller au contenu' })}</a>
      <header className="topbar">
        <div className="topbar-inner">
          <Logo href={s ? homeFor(s.role) : '/'} />
          <a className="demo-tag" href="#demo-note" title={t(DEMO)}><Icon name="alert" size={14} /><span>{t({ ar: 'نسخة تجريبية', fr: 'Démo' })}</span></a>
          {nav.length > 0 && (
            <nav className="topnav" aria-label={t({ ar: 'القائمة الرئيسية', fr: 'Navigation principale' })}>
              {nav.map((n) => (
                <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined}><Icon name={n.icon} size={18} />{t(n.label)}</Link>
              ))}
            </nav>
          )}
          <div className="topbar-end">
            <LangSwitch />
            {s ? (
              <>
                <span className="who" title={s.name}><bdi>{s.name}</bdi></span>
                <button type="button" className="icon-btn" onClick={() => { setSession(null); router.push('/'); }} aria-label={t({ ar: 'تسجيل الخروج', fr: 'Se déconnecter' })} title={t({ ar: 'تسجيل الخروج', fr: 'Se déconnecter' })}>
                  <Icon name="logout" />
                </button>
              </>
            ) : s === null && (
              <>
                <Link className="topbar-link" href="/login">{t({ ar: 'الدخول', fr: 'Se connecter' })}</Link>
                <Link className="btn btn-yes btn-sm" href="/signup">{t({ ar: 'أنشئ ملفك', fr: 'Créer mon dossier' })}</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <div id="main" className="app-main">{children}</div>
      {s && s.role === 'patient' && (
        <nav className="tabbar" aria-label={t({ ar: 'القائمة الرئيسية', fr: 'Navigation principale' })}>
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined}><Icon name={n.icon} size={22} /><span>{t(n.label)}</span></Link>
          ))}
        </nav>
      )}
      <footer className="footer">
        <div className="footer-inner">
          <p className="emergency"><Icon name="phone" size={18} />{t({ ar: 'حالة طارئة؟ اتصل الآن بالإسعاف على الرقم 190.', fr: 'Une urgence ? Appelez le SAMU au 190 maintenant.' })}</p>
          <p className="demo-note" id="demo-note">{t(DEMO)}</p>
          <p>{t({
            ar: 'الأطباء والمصحات والأسعار والصيدليات في هذا العرض وهمية. رموز الرسائل القصيرة، والدفع عبر D17 أو Flouci، وتوقيعات TunTrust ومراقبة الهيئة الوطنية للأطباء كلها محاكاة: لا مال ولا هوية حقيقية.',
            fr: 'Médecins, cliniques, tarifs et pharmacies sont fictifs dans cette démo. Codes SMS, D17, Flouci, signatures TunTrust et contrôle CNOM sont simulés : ni argent ni identité réels.',
          })}</p>
        </div>
      </footer>
    </div>
  );
}
