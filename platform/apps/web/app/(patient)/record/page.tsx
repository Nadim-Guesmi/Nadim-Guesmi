'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Category } from '@edoctour/crypto';
import { api } from '@/lib/api';
import { myKeys, openEntry, patientCategoryKeys, writeEntry, type OpenEntry, type ServerEntry } from '@/lib/clinical';
import { useRequire } from '@/lib/guard';
import { useT } from '@/lib/i18n';
import { EntryView } from '@/components/EntryView';
import { Button, ErrorLine, Loading } from '@/components/ui';

type Kind = 'note' | 'allergy' | 'mh';
const KIND_CAT: Record<Kind, Category> = { note: 'NOTE', allergy: 'GEN', mh: 'MH' };

export default function Record() {
  const s = useRequire('patient');
  const t = useT();
  const [entries, setEntries] = useState<OpenEntry[] | null>(null);
  const [kind, setKind] = useState<Kind>('note');
  const [text, setText] = useState('');
  const [substance, setSubstance] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!s) return;
    try {
      const me = await myKeys(s);
      const cks = await patientCategoryKeys(s, me);
      const { entries } = await api<{ entries: ServerEntry[] }>(`/patients/${s.patientId}/entries`, { token: s.token });
      setEntries(entries.map((e) => openEntry(e, s.patientId!, cks, me)));
    } catch { setError(t({ en: 'Your record could not be opened on this device.', fr: 'Votre dossier n’a pas pu être ouvert sur cet appareil.' })); }
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function add() {
    setBusy(true); setError(null);
    try {
      const me = await myKeys(s!);
      const cks = await patientCategoryKeys(s!, me);
      const c = KIND_CAT[kind];
      const payload = kind === 'allergy' ? { kind: 'allergy', substance: substance.trim(), text: text.trim() } : { kind: 'patient_note', text: text.trim() };
      await writeEntry(s!, me, s!.patientId!, c, cks[c]!, kind === 'allergy' ? 'AllergyIntolerance' : 'Observation', payload);
      setText(''); setSubstance('');
      await load();
    } catch { setError(t({ en: 'The entry was not saved. Try again.', fr: 'L’entrée n’a pas été enregistrée. Réessayez.' })); }
    finally { setBusy(false); }
  }

  if (!s) return <main><Loading /></main>;
  return (
    <main>
      <h1>{t({ en: 'My record', fr: 'Mon dossier' })}</h1>
      <p className="muted">{t({ en: 'Encrypted on this device. Only you, and the doctors you choose, can read it.', fr: 'Chiffré sur cet appareil. Seuls vous et les médecins que vous choisissez pouvez le lire.' })}</p>
      <ErrorLine error={error} />
      {!entries ? !error && <Loading /> : entries.length === 0 ? <p>{t({ en: 'Your record is empty. Add what your doctors should know, such as an allergy.', fr: 'Votre dossier est vide. Ajoutez ce que vos médecins doivent savoir, comme une allergie.' })}</p> : (
        <ul className="rows" data-testid="timeline">{entries.map((e) => <EntryView key={e.entryId} e={e} />)}</ul>
      )}
      <section className="panel">
        <h2>{t({ en: 'Add to my record', fr: 'Ajouter à mon dossier' })}</h2>
        <label className="field">{t({ en: 'What is it?', fr: 'De quoi s’agit-il ?' })}
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} name="kind">
            <option value="note">{t({ en: 'A note for my doctors', fr: 'Une note pour mes médecins' })}</option>
            <option value="allergy">{t({ en: 'An allergy', fr: 'Une allergie' })}</option>
            <option value="mh">{t({ en: 'A private mental health note', fr: 'Une note privée de santé mentale' })}</option>
          </select>
        </label>
        {kind === 'allergy' && <label className="field">{t({ en: 'Substance', fr: 'Substance' })}<input value={substance} onChange={(e) => setSubstance(e.target.value)} name="substance" placeholder="Amoxicilline" /></label>}
        <label className="field">{kind === 'allergy' ? t({ en: 'Details', fr: 'Détails' }) : t({ en: 'Note', fr: 'Note' })} <span className="hint">{kind === 'mh' && t({ en: 'Kept private unless you share it explicitly.', fr: 'Reste privée sauf si vous la partagez explicitement.' })}</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} name="text" />
        </label>
        <Button onClick={add} disabled={busy || (kind === 'allergy' ? !substance.trim() : !text.trim())}>{t({ en: 'Add to my record', fr: 'Ajouter à mon dossier' })}</Button>
      </section>
    </main>
  );
}
