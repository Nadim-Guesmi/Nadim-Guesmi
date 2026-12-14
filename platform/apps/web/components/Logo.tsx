'use client';
import Link from 'next/link';
import { useLang } from '@/lib/i18n';

/** The mark: a speech bubble with a keyhole (the conversation holds the key) and the coral "yes" dot. */
export function Mark({ size = 32, tone = 'brand' }: { size?: number; tone?: 'brand' | 'onDark' }) {
  const bubble = tone === 'onDark' ? '#D7EEEB' : '#0E5E5A';
  const hole = tone === 'onDark' ? '#0B3B3A' : '#FBF7F2';
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" focusable="false">
      <g fill={bubble}><rect x="4" y="6" width="54" height="42" rx="14" /><path d="M14 40 L9 59 L31 46 Z" /></g>
      <g fill={hole}><circle cx="31" cy="22" r="7" /><path d="M28 25 H34 L36.5 38 H25.5 Z" /></g>
      <circle cx="54" cy="10" r="7.5" fill="#FF6B57" stroke={hole} strokeWidth="3" />
    </svg>
  );
}

export function Logo({ href = '/', tone = 'onDark' }: { href?: string; tone?: 'brand' | 'onDark' }) {
  const { lang } = useLang();
  return (
    <Link href={href} className="logo" aria-label={lang === 'ar' ? 'إي-دكتور، الصفحة الرئيسية' : 'E-Doctour, accueil'}>
      <Mark tone={tone} />
      <span className="logo-word">{lang === 'ar' ? 'إي-دكتور' : 'E-Doctour'}</span>
    </Link>
  );
}

/** The logo's keyhole drawn large: the one graphic device, used cropped and teal on teal. */
export function Keyhole({ className = '' }: { className?: string }) {
  return (
    <svg className={`keyhole ${className}`} viewBox="0 0 200 260" aria-hidden="true" focusable="false">
      <circle cx="100" cy="78" r="70" fill="currentColor" />
      <path d="M62 112 H138 L168 256 H32 Z" fill="currentColor" />
    </svg>
  );
}
