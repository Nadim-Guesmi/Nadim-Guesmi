'use client';
import { useCallback, useEffect, useState } from 'react';
import { buildGrant, signGrant, signRevocation, fingerprint, wrapCategoryKeyFor, SENSITIVE, type Category, type Permission, type Purpose } from '@edoctour/crypto';
import { api } from '@/lib/api';
import { myKeys, patientCategoryKeys, keyRef } from '@/lib/clinical';
import { day } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useLang, useT } from '@/lib/i18n';
import { ConsentCard, type ConsentRequest } from '@/components/ConsentCard';
import { Button, ErrorLine, Loading } from '@/components/ui';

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
      setDone(t({ en: `${r.practitionerName} can now see: ${cats.map((c) => t(CATEGORY_NAMES[c])).join(', ')}.`, fr: `${r.practitionerName} peut maintenant voir : ${cats.map((c) => t(CATEGORY_NAMES[c])).join(', ')}.` }));
      await load();
    } catch { setError(t({ en: 'Sharing did not go through. Nothing was shared. Try again.', fr: 'Le partage n’a pas abouti. Rien n’a été partagé. Réessayez.' })); }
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
      setDone(t({ en: `${g.granteeName} can no longer open your record.`, fr: `${g.granteeName} ne peut plus ouvrir votre dossier.` }));
      await load();
    } catch { setError(t({ en: 'Stopping the share did not go through. Try again.', fr: 'L’arrêt du partage n’a pas abouti. Réessayez.' })); }
    finally { setBusy(false); }
  }

  if (!s || !reqs) return <main><Loading /></main>;
  const active = grants.filter((g) => g.status === 'active');
  return (
    <main>
      <h1>{t({ en: 'Sharing', fr: 'Partage' })}</h1>
      {done && <p className="notice" role="status" data-testid="consent-done">{done}</p>}
      <ErrorLine error={error} />
      {reqs.length === 0 && <p className="muted">{t({ en: 'No doctor is waiting for your answer.', fr: 'Aucun médecin n’attend votre réponse.' })}</p>}
      {reqs.map((r) => <ConsentCard key={r.requestId} req={r} busy={busy} onApprove={(c) => approve(r, c)} onDecline={() => decline(r)} />)}
      <h2>{t({ en: 'Who can see your record', fr: 'Qui peut voir votre dossier' })}</h2>
      {active.length === 0 ? <p className="muted">{t({ en: 'Nobody but you.', fr: 'Personne d’autre que vous.' })}</p> : (
        <ul className="rows">
          {active.map((g) => (
            <li key={g.grantId}>
              <div><strong>{g.granteeName}</strong>
                <div className="small">{g.categories.map((c) => t(CATEGORY_NAMES[c])).join(', ')}</div>
                <div className="muted small">{t({ en: 'Until', fr: 'Jusqu’au' })} {day(g.expiresAt, lang)}</div></div>
              <Button variant="danger" onClick={() => revoke(g)} disabled={busy}>{t({ en: 'Stop sharing', fr: 'Arrêter le partage' })}</Button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
