'use client';
import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useT } from '@/lib/i18n';
import { initials } from '@/lib/format';
import { Icon, type IconName } from './Icon';

export function Button({ variant = 'primary', size, icon, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'quiet' | 'yes'; size?: 'sm' | 'lg'; icon?: IconName }) {
  return (
    <button type="button" {...p} className={`btn btn-${variant}${size ? ` btn-${size}` : ''} ${p.className ?? ''}`}>
      {icon && <Icon name={icon} size={18} />}{children}
    </button>
  );
}

/** Page heading: one title, one line saying what the page is for. */
export function PageHead({ title, lede, action }: { title: ReactNode; lede?: ReactNode; action?: ReactNode }) {
  return (
    <header className="page-head">
      <div><h1>{title}</h1>{lede && <p className="lede">{lede}</p>}</div>
      {action && <div className="page-head-action">{action}</div>}
    </header>
  );
}

export function Panel({ children, title, tone }: { children: ReactNode; title?: ReactNode; tone?: 'quiet' | 'strong' }) {
  return <section className={`panel${tone ? ` panel-${tone}` : ''}`}>{title && <h2 className="panel-title">{title}</h2>}{children}</section>;
}

/** Marks every simulated part of the demo (SMS, D17, Flouci, TunTrust, CNOM checks). */
export function SimBadge({ what }: { what?: string }) {
  const t = useT();
  return (
    <span className="sim" title={t({ ar: 'محاكاة في هذا العرض: لا يُرسل ولا يُخصم أي شيء حقيقي.', fr: 'Simulé dans cette démo : rien de réel n’est envoyé ni débité.' })}>
      {t({ ar: 'محاكاة', fr: 'Simulé' })}{what ? ` · ${what}` : ''}
    </span>
  );
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="alert alert-error" role="alert"><Icon name="alert" size={18} />{error}</p> : null;
}
export function Notice({ children, tone = 'info', icon }: { children: ReactNode; tone?: 'info' | 'ok' | 'warn'; icon?: IconName }) {
  return <div className={`alert alert-${tone}`} role="status">{icon && <Icon name={icon} size={18} />}<div>{children}</div></div>;
}

export function Loading() {
  const t = useT();
  return <div className="skeleton" role="status" aria-live="polite"><span /><span /><span /><b className="sr-only">{t({ ar: 'جارٍ التحميل…', fr: 'Chargement…' })}</b></div>;
}

export function Empty({ icon, title, children, action }: { icon: IconName; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon"><Icon name={icon} size={26} /></span>
      <div><p className="empty-title">{title}</p>{children && <p className="muted">{children}</p>}{action}</div>
    </div>
  );
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  return <span className={`avatar avatar-${size}`} aria-hidden="true">{initials(name)}</span>;
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'ok' | 'warn' | 'bad' | 'live' | 'yes' }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function LinkButton({ href, children, variant = 'primary', icon, size }: { href: string; children: ReactNode; variant?: 'primary' | 'secondary' | 'quiet' | 'yes'; icon?: IconName; size?: 'sm' | 'lg' }) {
  return <Link className={`btn btn-${variant}${size ? ` btn-${size}` : ''}`} href={href}>{icon && <Icon name={icon} size={18} />}{children}</Link>;
}

/** Bidirectional isolation for Latin names and codes inside Arabic sentences. */
export const B = ({ children }: { children: ReactNode }) => <bdi>{children}</bdi>;
