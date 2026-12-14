'use client';
import { useCallback, useEffect, useState } from 'react';
import { buildGrant, signGrant, signRevocation, fingerprint, wrapCategoryKeyFor, SENSITIVE, type Category, type Permission, type Purpose } from '@edoctour/crypto';
import { api } from '@/lib/api';
import { myKeys, patientCategoryKeys, keyRef } from '@/lib/clinical';
import { day } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useLang, useT } from '@/lib/i18n';
import { ConsentCard, type ConsentRequest } from '@/components/ConsentCard';
import { Avatar, Button, Empty, ErrorLine, Loading, Notice, PageHead, Pill } from '@/components/ui';
import { Icon } from '@/components/Icon';

type Grant = { grantId: string; granteeName: string; categories: Category[]; expiresAt: string; status: 'active' | 'revoked' | 'expired' };

export default function Consent() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const [reqs, setReqs] = useState<ConsentRequest[] | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!s) return;
    setReqs(await api('/consent/requests?mine=1', { token: s.token }));
    setGrants(await api('/consent/grants', { token: s.token }));
  }, [s]);
  useEffect(() => { load(); }, [load]);

  /** Signs the grant with the patient's key and wraps each chosen category key to the doctor's key, in this browser. */
  async function approve(r: ConsentRequest, cats: Category[]) {
    setBusy(true); setError(null);
    try {
      const me = await myKeys(s!);
      const cks = await patientCategoryKeys(s!, me);
      if (!r.doctorKeys.fpr || r.doctorKeys.fpr !== fingerprint(r.doctorKeys.signPublic)) throw new Error('doctor key');
      const grant = signGrant(buildGrant({
        patient: { id: s!.patientId!, pikFpr: fingerprint(me.signPublic) },
        grantee: { kind: 'practitioner', id: r.practitionerId, dikFpr: r.doctorKeys.fpr },
        categories: cats, permissions: r.permissions as Permission[], purpose: r.purpose as Purpose, now: new Date(),
        sensitiveOptIn: cats.filter((c) => SENSITIVE.includes(c)), appointmentId: r.appointmentId,
      }), me);
      const envelopes = grant.scope.categories.map((c) => ({ keyRef: keyRef(s!.patientId!, c), recipientId: r.practitionerId, recipientKeyFpr: r.doctorKeys.fpr!, wrappedKey: wrapCategoryKeyFor(cks[c]!, r.doctorKeys.boxPublic) }));
      await api('/consent/grants', { token: s!.token, body: { grant, envelopes, requestId: r.requestId } });
      setDone(t({ ar: `يمكن لـ${r.practitionerName} الآن الاطلاع على: ${cats.map((c) => t(CATEGORY_NAMES[c])).join('، ')}.`, fr: `${r.practitionerName} peut maintenant voir : ${cats.map((c) => t(CATEGORY_NAMES[c])).join(', ')}.` }));
      await load();
    } catch { setError(t({ ar: 'لم تتمّ المشاركة، ولم يُشارَك أي شيء. حاول مرة أخرى.', fr: 'Le partage n’a pas abouti. Rien n’a été partagé. Réessayez.' })); }
    finally { setBusy(false); }
  }

  async function decline(r: ConsentRequest) {
    setBusy(true);
    try { await api(`/consent/requests/${r.requestId}/decline`, { token: s!.token, body: {} }); await load(); } finally { setBusy(false); }
  }

  async function revoke(g: Grant) {
    setBusy(true); setError(null);
    try {
      const me = await myKeys(s!);
      const rev = signRevocation(g.grantId, new Date(), me);
      await api(`/consent/grants/${g.grantId}/revoke`, { token: s!.token, body: { revocation: rev.doc, sig: rev.sig } });
      setDone(t({ ar: `لم يعد بإمكان ${g.granteeName} فتح ملفك.`, fr: `${g.granteeName} ne peut plus ouvrir votre dossier.` }));
      await load();
    } catch { setError(t({ ar: 'تعذّر إيقاف المشاركة. حاول مرة أخرى.', fr: 'L’arrêt du partage n’a pas abouti. Réessayez.' })); }
    finally { setBusy(false); }
  }

  if (!s || !reqs) return <main className="page"><Loading /></main>;
  const active = grants.filter((g) => g.status === 'active');
  return (
    <main className="page">
      <PageHead title={t({ ar: 'المشاركة', fr: 'Partage' })} lede={t({ ar: 'من يطلب الاطلاع على ملفك، ومن يستطيع رؤيته الآن.', fr: 'Qui demande à voir votre dossier, et qui peut le voir maintenant.' })} />
      {done && <div data-testid="consent-done"><Notice tone="ok" icon="check">{done}</Notice></div>}
      <ErrorLine error={error} />
      {reqs.length === 0
        ? <Empty icon="key" title={t({ ar: 'لا طبيب ينتظر ردّك.', fr: 'Aucun médecin n’attend votre réponse.' })}>{t({ ar: 'عندما يطلب طبيب الاطلاع على ملفك قبل استشارة، يظهر طلبه هنا.', fr: 'Quand un médecin demande l’accès avant une consultation, sa demande apparaît ici.' })}</Empty>
        : reqs.map((r) => <ConsentCard key={r.requestId} req={r} busy={busy} onApprove={(c) => approve(r, c)} onDecline={() => decline(r)} />)}
      <h2 className="section-title"><Icon name="eye" />{t({ ar: 'من يستطيع رؤية ملفك', fr: 'Qui peut voir votre dossier' })}</h2>
      {active.length === 0 ? <p className="muted">{t({ ar: 'لا أحد غيرك.', fr: 'Personne d’autre que vous.' })}</p> : (
        <div>
          {active.map((g) => (
            <div key={g.grantId} className="grant">
              <Avatar name={g.granteeName} size="sm" />
              <div className="row-main">
                <p className="row-title"><bdi>{g.granteeName}</bdi></p>
                <div className="grant-cats">{g.categories.map((c) => <Pill key={c} tone="yes"><Icon name="unlock" size={13} />{t(CATEGORY_NAMES[c])}</Pill>)}</div>
                <p className="row-meta"><Icon name="clock" size={14} />{t({ ar: 'حتى', fr: 'Jusqu’au' })} {day(g.expiresAt, lang)}</p>
              </div>
              <Button variant="danger" size="sm" onClick={() => revoke(g)} disabled={busy}>{t({ ar: 'أوقف المشاركة', fr: 'Arrêter le partage' })}</Button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
