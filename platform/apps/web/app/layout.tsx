import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { IBM_Plex_Sans, IBM_Plex_Sans_Arabic } from 'next/font/google';
import './globals.css';
import { LangProvider } from '@/lib/i18n';
import { LANG_COOKIE, dirOf, type Lang } from '@/lib/lang';
import { Shell } from '@/components/Shell';

const plex = IBM_Plex_Sans({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700'], variable: '--font-plex', display: 'swap' });
const plexAr = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600', '700'], variable: '--font-plex-ar', display: 'swap' });

/** Arabic unless the visitor chose French, or their browser asks for French first. */
async function currentLang(): Promise<Lang> {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (c === 'ar' || c === 'fr') return c;
  const accept = (await headers()).get('accept-language') ?? '';
  return /^\s*fr\b/i.test(accept) ? 'fr' : 'ar';
}

export async function generateMetadata(): Promise<Metadata> {
  const ar = (await currentLang()) === 'ar';
  return {
    title: { default: ar ? 'إي-دكتور: ملفك الطبي بين يديك' : 'E-Doctour : votre dossier médical, entre vos mains', template: ar ? '%s · إي-دكتور' : '%s · E-Doctour' },
    description: ar
      ? 'احجز طبيبًا في القطاع العمومي أو الخاص، واستشره عن بعد، وشارك ملفك الطبي بشروطك. ملفك مشفّر على هاتفك.'
      : 'Prenez rendez-vous dans le public ou le privé, consultez à distance et partagez votre dossier à vos conditions. Chiffré sur votre téléphone.',
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0B3B3A' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await currentLang();
  return (
    <html lang={lang} dir={dirOf(lang)} className={`${plex.variable} ${plexAr.variable}`}>
      <body>
        <LangProvider initial={lang}><Shell>{children}</Shell></LangProvider>
      </body>
    </html>
  );
}
