import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans } from 'next/font/google';
import './globals.css';
import { LangProvider } from '@/lib/i18n';
import { Shell } from '@/components/Shell';

const plex = IBM_Plex_Sans({ subsets: ['latin', 'latin-ext'], weight: ['400', '600'], variable: '--font-plex', display: 'swap' });

export const metadata: Metadata = {
  title: 'E-Doctour',
  description: 'Your health record, in your hands. Book a doctor, share your record on your terms, get prescriptions a pharmacy can verify.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0E5E5A' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={plex.variable}>
      <body>
        <LangProvider><Shell>{children}</Shell></LangProvider>
      </body>
    </html>
  );
}
