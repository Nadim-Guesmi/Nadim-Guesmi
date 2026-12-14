'use client';
import { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { api } from '@/lib/api';
import { day } from '@/lib/format';
import { useLang, useT, type Copy } from '@/lib/i18n';
import { Loading, SimBadge } from '@/components/ui';
import { Icon } from '@/components/Icon';

type R = { authentic: boolean; status: string; prescriberName: string; issuedAt: string; validUntil: string };
const STATUS: Record<string, Copy> = {
  valid: { ar: 'صالحة', fr: 'Valide' }, dispensed: { ar: 'صُرفت', fr: 'Délivrée' },
  expired: { ar: 'منتهية الصلاحية', fr: 'Expirée' }, cancelled: { ar: 'ملغاة', fr: 'Annulée' },
};

/** Public authenticity check: shows status and validity only, never the medicines. */
function Verify() {
  const t = useT();
  const { lang } = useLang();
  const { rxId } = useParams<{ rxId: string }>();
  const secret = useSearchParams().get('s') ?? '';
  const [r, setR] = useState<R | null | 'missing'>(null);
  useEffect(() => { api<R>(`/verify/${encodeURIComponent(rxId)}?s=${encodeURIComponent(secret)}`).then(setR, () => setR('missing')); }, [rxId, secret]);
  if (!r) return <main className="page"><Loading /></main>;
  if (r === 'missing') return (
    <main className="page">
      <div className="verdict verdict-bad"><Icon name="x" size={32} /><div><strong>{t({ ar: 'الوصفة غير موجودة', fr: 'Ordonnance introuvable' })}</strong><span>{t({ ar: 'هذا الرمز لا يطابق أي وصفة في إي-دكتور.', fr: 'Ce code ne correspond à aucune ordonnance E-Doctour.' })}</span></div></div>
    </main>
  );
  const good = r.authentic && r.status === 'valid';
  return (
    <main className="page">
      <div className={`verdict verdict-${good ? 'ok' : r.authentic ? 'warn' : 'bad'}`}>
        <Icon name={r.authentic ? 'shield' : 'alert'} size={32} />
        <div>
          <strong>{r.authentic ? t({ ar: 'وصفة أصلية', fr: 'Ordonnance authentique' }) : t({ ar: 'مشكلة في التوقيع', fr: 'Problème de signature' })}</strong>
          <span>{t({ ar: 'الحالة:', fr: 'Statut :' })} {t(STATUS[r.status] ?? { ar: r.status, fr: r.status })}</span>
        </div>
      </div>
      <p><bdi>{r.prescriberName}</bdi>. {t({ ar: 'صدرت في', fr: 'Émise le' })} {day(r.issuedAt, lang)}{lang === 'ar' ? '،' : ','} {t({ ar: 'صالحة حتى', fr: 'valable jusqu’au' })} {day(r.validUntil, lang)}.</p>
      <p className="small muted"><SimBadge what="TunTrust" /> {t({ ar: 'لا تظهر الأدوية إلا لصيدلية تملك الرمز الكامل.', fr: 'Les médicaments ne sont visibles que par une pharmacie disposant du code complet.' })}</p>
    </main>
  );
}
export default function Page() { return <Suspense><Verify /></Suspense>; }
