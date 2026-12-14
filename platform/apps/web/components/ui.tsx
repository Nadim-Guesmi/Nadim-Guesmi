'use client';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useT } from '@/lib/i18n';

export function Button({ variant = 'primary', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'quiet' }) {
  return <button type="button" {...p} className={`btn btn-${variant} ${p.className ?? ''}`} />;
}

export function Panel({ children, title }: { children: ReactNode; title?: ReactNode }) {
  return <section className="panel">{title && <h2>{title}</h2>}{children}</section>;
}

/** Marks every simulated part of the MVP (OTP, D17, Flouci, TunTrust, identity checks). */
export function SimBadge({ what }: { what?: string }) {
  const t = useT();
  return <span className="sim" title={t({ en: 'Simulated in this demo: nothing real is sent or charged.', fr: 'Simulé dans cette démo : rien de réel n’est envoyé ni débité.' })}>{t({ en: 'Simulated', fr: 'Simulé' })}{what ? ` ${what}` : ''}</span>;
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? <p className="error" role="alert">{error}</p> : null;
}

export function Loading() {
  const t = useT();
  return <p className="muted" aria-live="polite">{t({ en: 'Loading…', fr: 'Chargement…' })}</p>;
}
