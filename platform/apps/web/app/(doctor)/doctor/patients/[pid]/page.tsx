'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { IdentityKeys } from '@edoctour/crypto';
import { api, ApiError } from '@/lib/api';
import { doctorCategoryKeys, myKeys, openEntry, writeEntry, type CategoryKeys, type OpenEntry, type ServerEntry } from '@/lib/clinical';
import { useRequire } from '@/lib/guard';
import { useT } from '@/lib/i18n';
import { EntryView } from '@/components/EntryView';
import { PrescriptionComposer } from '@/components/PrescriptionComposer';
import { Button, ErrorLine, Loading } from '@/components/ui';

export default function DoctorPatient() {
  const s = useRequire('practitioner');
  const t = useT();
  const { pid } = useParams<{ pid: string }>();
  const [me, setMe] = useState<IdentityKeys | null>(null);
  const [cks, setCks] = useState<CategoryKeys>({});
  const [entries, setEntries] = useState<OpenEntry[] | null>(null);
  const [soap, setSoap] = useState({ S: '', O: '', A: '', P: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!s) return;
    try {
      const k = await myKeys(s);
      const c = await doctorCategoryKeys(s, k, pid);
      const { entries } = await api<{ entries: ServerEntry[] }>(`/patients/${pid}/entries`, { token: s.token });
      setMe(k); setCks(c); setEntries(entries.map((e) => openEntry(e, pid, c)));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 403 ? t({ en: 'This patient has not shared their record with you, or stopped sharing it.', fr: 'Ce patient ne vous a pas partagé son dossier, ou a arrêté le partage.' }) : t({ en: 'The record could not be opened.', fr: 'Le dossier n’a pas pu être ouvert.' }));
    }
  }, [s, pid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function saveNote() {
    setBusy(true); setError(null);
    try { await writeEntry(s!, me!, pid, 'NOTE', cks.NOTE!, 'Composition', { kind: 'soap', ...soap }); setSoap({ S: '', O: '', A: '', P: '' }); await load(); }
    catch { setError(t({ en: 'The note was not saved.', fr: 'La note n’a pas été enregistrée.' })); }
    finally { setBusy(false); }
  }

  if (!s) return <main className="wide"><Loading /></main>;
  const allergies = cks.GEN ? (entries ?? []).filter((e) => e.payload?.kind === 'allergy').map((e) => e.payload!.substance as string) : null;
  return (
    <main className="wide">
      <h1>{t({ en: 'Patient record', fr: 'Dossier patient' })}</h1>
      <p className="muted small">{t({ en: 'Decrypted in this browser with the keys the patient shared with you. Every opening is logged for the patient.', fr: 'Déchiffré dans ce navigateur avec les clés partagées par le patient. Chaque ouverture est journalisée pour le patient.' })}</p>
      <ErrorLine error={error} />
      <div className="split">
        <section>
          <h2>{t({ en: 'Timeline', fr: 'Chronologie' })}</h2>
          {!entries ? !error && <Loading /> : entries.length === 0 ? <p className="muted">{t({ en: 'Nothing in the shared parts yet.', fr: 'Rien dans les parties partagées pour l’instant.' })}</p>
            : <ul className="rows">{entries.map((e) => <EntryView key={`${e.entryId}:${e.version}`} e={e} />)}</ul>}
        </section>
        <section>
          {me && entries && (
            <>
              <section className="panel">
                <h2>{t({ en: 'Consultation note', fr: 'Note de consultation' })}</h2>
                {!cks.NOTE ? <p className="muted">{t({ en: 'The patient did not share consultation notes with you.', fr: 'Le patient ne vous a pas partagé ses notes de consultation.' })}</p> : (
                  <>
                    {(['S', 'O', 'A', 'P'] as const).map((k) => (
                      <label key={k} className="field">{{ S: t({ en: 'Subjective', fr: 'Subjectif' }), O: t({ en: 'Objective', fr: 'Objectif' }), A: t({ en: 'Assessment', fr: 'Évaluation' }), P: t({ en: 'Plan', fr: 'Plan' }) }[k]}
                        <textarea name={`soap-${k}`} rows={2} value={soap[k]} onChange={(e) => setSoap({ ...soap, [k]: e.target.value })} />
                      </label>
                    ))}
                    <Button onClick={saveNote} disabled={busy || !Object.values(soap).some((v) => v.trim())}>{t({ en: 'Save note', fr: 'Enregistrer la note' })}</Button>
                  </>
                )}
              </section>
              <PrescriptionComposer s={s} me={me} pid={pid} cks={cks} allergies={allergies} onIssued={load} />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
