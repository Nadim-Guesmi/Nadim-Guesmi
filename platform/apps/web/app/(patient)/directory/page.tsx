'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { tnd, when } from '@/lib/format';
import { useLang, useT } from '@/lib/i18n';
import { ErrorLine, Loading } from '@/components/ui';
import { SPECIALTIES, type DirectoryEntry } from '@/lib/directory';

export default function Directory() {
  const t = useT();
  const { lang } = useLang();
  const [sector, setSector] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [list, setList] = useState<DirectoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams({ ...(sector && { sector }), ...(specialty && { specialty }) });
    api<DirectoryEntry[]>(`/directory?${q}`).then(setList, () => setError(t({ en: 'The directory is not reachable right now. Try again in a moment.', fr: 'L’annuaire est injoignable pour le moment. Réessayez dans un instant.' })));
  }, [sector, specialty]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main>
      <h1>{t({ en: 'Find a doctor', fr: 'Trouver un médecin' })}</h1>
      <p className="muted">{t({ en: 'Public hospitals and private practices, in one list.', fr: 'Hôpitaux publics et cabinets privés, dans une seule liste.' })}</p>
      <div style={{ display: 'grid', gap: 'var(--ed-space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))' }}>
        <label className="field">{t({ en: 'Sector', fr: 'Secteur' })}
          <select value={sector} onChange={(e) => setSector(e.target.value)} name="sector">
            <option value="">{t({ en: 'Public and private', fr: 'Public et privé' })}</option>
            <option value="public">{t({ en: 'Public', fr: 'Public' })}</option>
            <option value="private">{t({ en: 'Private', fr: 'Privé' })}</option>
          </select>
        </label>
        <label className="field">{t({ en: 'Specialty', fr: 'Spécialité' })}
          <select value={specialty} onChange={(e) => setSpecialty(e.target.value)} name="specialty">
            <option value="">{t({ en: 'All specialties', fr: 'Toutes les spécialités' })}</option>
            {Object.entries(SPECIALTIES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
          </select>
        </label>
      </div>
      <ErrorLine error={error} />
      {!list ? !error && <Loading /> : list.length === 0 ? (
        <p>{t({ en: 'No doctor matches these filters. Try another specialty or both sectors.', fr: 'Aucun médecin ne correspond. Essayez une autre spécialité ou les deux secteurs.' })}</p>
      ) : (
        <ul className="rows" data-testid="directory">
          {list.map((d) => (
            <li key={d.practitionerId} data-testid={`doc-${d.practitionerId}`}>
              <div>
                <h3 style={{ marginBottom: 4 }}>{d.displayName}</h3>
                <div>{d.specialties.map((s) => SPECIALTIES[s] ? t(SPECIALTIES[s]) : s).join(', ')}</div>
                <div className="muted small">{d.orgName}, {d.governorate} <span className="tag">{d.sector === 'public' ? t({ en: 'Public', fr: 'Public' }) : t({ en: 'Private', fr: 'Privé' })}</span></div>
              </div>
              <div className="aside">
                <div className="status">{d.feeMillimes ? tnd(d.feeMillimes) : t({ en: 'No fee', fr: 'Sans frais' })}</div>
                {d.nextSlot ? (
                  <>
                    <div className="muted small">{t({ en: 'Next', fr: 'Prochain' })}: {when(d.nextSlot.startsAt, lang)}</div>
                    <Link className="btn btn-primary" style={{ marginTop: 8 }} href={`/book/${d.nextSlot.slotId}?p=${d.practitionerId}`}>{t({ en: 'Book', fr: 'Réserver' })}</Link>
                  </>
                ) : <div className="muted small">{t({ en: 'No free slot in the next 14 days', fr: 'Aucun créneau libre sous 14 jours' })}</div>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="small muted">{t({ en: 'Sample data: these doctors and prices are fictional.', fr: 'Données fictives : ces médecins et tarifs sont inventés.' })}</p>
    </main>
  );
}
