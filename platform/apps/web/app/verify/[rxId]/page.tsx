'use client';
import { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { day } from '@/lib/format';
import { useLang, useT } from '@/lib/i18n';
import { Loading, SimBadge } from '@/components/ui';

type R = { authentic: boolean; status: string; prescriberName: string; issuedAt: string; validUntil: string };

/** Public authenticity check: shows status and validity only, never the medicines. */
function Verify() {
  const t = useT();
  const { lang } = useLang();
  const { rxId } = useParams<{ rxId: string }>();
  const secret = useSearchParams().get('s') ?? '';
  const [r, setR] = useState<R | null | 'missing'>(null);
  useEffect(() => { api<R>(`/verify/${encodeURIComponent(rxId)}?s=${encodeURIComponent(secret)}`).then(setR, () => setR('missing')); }, [rxId, secret]);
  if (!r) return <main><Loading /></main>;
  if (r === 'missing') return <main><h1>{t({ en: 'Prescription not found', fr: 'Ordonnance introuvable' })}</h1><p>{t({ en: 'This code does not match any E-Doctour prescription.', fr: 'Ce code ne correspond à aucune ordonnance E-Doctour.' })}</p></main>;
  return (
    <main>
      <h1>{r.authentic ? t({ en: 'Authentic prescription', fr: 'Ordonnance authentique' }) : t({ en: 'Signature problem', fr: 'Problème de signature' })}</h1>
      <p>{r.prescriberName}. {t({ en: 'Issued', fr: 'Émise le' })} {day(r.issuedAt, lang)}, {t({ en: 'valid until', fr: 'valable jusqu’au' })} {day(r.validUntil, lang)}.</p>
      <p className="status">{t({ en: 'Status', fr: 'Statut' })}: {r.status}</p>
      <p className="small muted"><SimBadge what="TunTrust" /> {t({ en: 'The medicines are visible only to a pharmacy holding the full code.', fr: 'Les médicaments ne sont visibles que par une pharmacie disposant du code complet.' })}</p>
    </main>
  );
}
export default function Page() { return <Suspense><Verify /></Suspense>; }
