'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useLang, useT, type Copy } from '@/lib/i18n';
import { Loading } from '@/components/ui';

type Row = { at: string; who: string; role: string; action: string; what: string | null; decision: 'permit' | 'deny'; grantId: string | null };
const ACTIONS: Record<string, Copy> = {
  'record.read': { en: 'opened', fr: 'a consulté' }, 'record.append': { en: 'added to', fr: 'a ajouté à' }, 'record.prescribe': { en: 'wrote a prescription', fr: 'a rédigé une ordonnance' },
  'consent.grant': { en: 'shared your record with a doctor', fr: 'avez partagé votre dossier avec un médecin' }, 'consent.revoke': { en: 'stopped sharing with a doctor', fr: 'avez arrêté un partage' },
  'rx.verify': { en: 'checked a prescription', fr: 'a vérifié une ordonnance' }, 'rx.dispense': { en: 'dispensed a prescription', fr: 'a délivré une ordonnance' },
};

export default function AccessLog() {
  const s = useRequire('patient');
  const t = useT();
  const { lang } = useLang();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { if (s) api<Row[]>(`/patients/${s.patientId}/access-log`, { token: s.token }).then(setRows); }, [s]);
  if (!s || !rows) return <main><Loading /></main>;
  const what = (w: string | null) => {
    const m = /^label:(.+)$/.exec(w ?? '');
    return m ? m[1].split(',').map((c) => (CATEGORY_NAMES[c] ? t(CATEGORY_NAMES[c]) : c === '*' ? t({ en: 'your whole record', fr: 'tout votre dossier' }) : c)).join(', ') : '';
  };
  return (
    <main>
      <h1>{t({ en: 'Who saw what', fr: 'Qui a consulté quoi' })}</h1>
      <p className="muted">{t({ en: 'Every access to your record, allowed or refused. This list cannot be edited, even by E-Doctour.', fr: 'Chaque accès à votre dossier, autorisé ou refusé. Cette liste ne peut pas être modifiée, même par E-Doctour.' })}</p>
      <ul className="rows" data-testid="access-log">
        {rows.filter((r) => r.who !== 'You' || r.action.startsWith('consent')).map((r, i) => (
          <li key={i} data-testid="access-row">
            <div>
              <strong>{r.who === 'You' ? t({ en: 'You', fr: 'Vous' }) : r.who}</strong> {t(ACTIONS[r.action] ?? { en: r.action, fr: r.action })} {what(r.what)}
              {r.decision === 'deny' && <span className="error"> {r.action.startsWith('rx.')
                ? t({ en: '(refused: already dispensed or expired)', fr: '(refusé : déjà délivrée ou expirée)' })
                : t({ en: '(refused: no permission)', fr: '(refusé : pas d’autorisation)' })}</span>}
              <div className="muted small">{when(r.at, lang)}</div>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
