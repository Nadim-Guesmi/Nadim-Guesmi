'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { dayLabel, time, tnd } from '@/lib/format';
import { useLang, useT } from '@/lib/i18n';
import { Avatar, Empty, ErrorLine, Loading, PageHead, Pill } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { GOVERNORATES, SECTORS, SPECIALTIES, type DirectoryEntry } from '@/lib/directory';

export default function Directory() {
  const t = useT();
  const { lang } = useLang();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [sector, setSector] = useState<'' | 'public' | 'private'>('');
  const [specialty, setSpecialty] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [list, setList] = useState<DirectoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { const h = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(h); }, [q]);
  useEffect(() => {
    const p = new URLSearchParams({ ...(sector && { sector }), ...(specialty && { specialty }), ...(governorate && { governorate }), ...(debounced && { q: debounced }) });
    setError(null);
    api<DirectoryEntry[]>(`/directory?${p}`).then(setList, () => setError(t({ ar: 'تعذّر الوصول إلى الدليل الآن. حاول بعد لحظة.', fr: 'L’annuaire est injoignable pour le moment. Réessayez dans un instant.' })));
  }, [sector, specialty, governorate, debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="page wide">
      <PageHead title={t({ ar: 'ابحث عن طبيب', fr: 'Trouver un médecin' })}
        lede={t({ ar: 'المستشفيات العمومية والعيادات الخاصة في قائمة واحدة. الاستشارة في القطاع العمومي مجانية.', fr: 'Hôpitaux publics et cabinets privés dans une seule liste. La consultation est gratuite dans le public.' })} />
      <div className="search-capsule" role="search">
        <label>
          <span className="sr-only">{t({ ar: 'ابحث بالاسم أو العيادة', fr: 'Rechercher par nom ou cabinet' })}</span>
          <Icon name="search" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} name="q" placeholder={t({ ar: 'اسم الطبيب أو العيادة', fr: 'Nom du médecin ou du cabinet' })} />
        </label>
        <select aria-label={t({ ar: 'الاختصاص', fr: 'Spécialité' })} value={specialty} onChange={(e) => setSpecialty(e.target.value)} name="specialty">
          <option value="">{t({ ar: 'كل الاختصاصات', fr: 'Toutes les spécialités' })}</option>
          {Object.entries(SPECIALTIES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
        </select>
        <select aria-label={t({ ar: 'الولاية', fr: 'Gouvernorat' })} value={governorate} onChange={(e) => setGovernorate(e.target.value)} name="governorate">
          <option value="">{t({ ar: 'كل الولايات', fr: 'Tous les gouvernorats' })}</option>
          {Object.entries(GOVERNORATES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
        </select>
      </div>
      <div className="seg" role="group" aria-label={t({ ar: 'القطاع', fr: 'Secteur' })}>
        <button type="button" aria-pressed={sector === ''} onClick={() => setSector('')}>{t({ ar: 'الكل', fr: 'Tous' })}</button>
        <button type="button" aria-pressed={sector === 'public'} onClick={() => setSector('public')}>{t(SECTORS.public)}</button>
        <button type="button" aria-pressed={sector === 'private'} onClick={() => setSector('private')}>{t(SECTORS.private)}</button>
      </div>
      <ErrorLine error={error} />
      {!list ? !error && <Loading /> : list.length === 0 ? (
        <div style={{ marginTop: '1.5rem' }}>
          <Empty icon="search" title={t({ ar: 'لا يوجد طبيب يطابق هذا البحث.', fr: 'Aucun médecin ne correspond à cette recherche.' })}>
            {t({ ar: 'جرّب اختصاصًا آخر أو ولاية أخرى، أو ابحث في القطاعين.', fr: 'Essayez une autre spécialité, un autre gouvernorat, ou les deux secteurs.' })}
          </Empty>
        </div>
      ) : (
        <>
          <p className="result-count">{t({ ar: `${list.length} ${list.length === 1 ? 'طبيب' : list.length === 2 ? 'طبيبان' : list.length <= 10 ? 'أطباء' : 'طبيبًا'}`, fr: `${list.length} médecin${list.length > 1 ? 's' : ''}` })}</p>
          <ul className="doc-grid" data-testid="directory">
            {list.map((d) => (
              <li key={d.practitionerId} data-testid={`doc-${d.practitionerId}`} className="doc-card">
                <div className="doc-card-top">
                  <Avatar name={d.displayName} />
                  <div className="row-main">
                    <p className="doc-name"><Link href={`/doctors/${d.practitionerId}`}><bdi>{d.displayName}</bdi></Link></p>
                    <p className="row-meta">
                      <span>{d.specialties.map((x) => (SPECIALTIES[x] ? t(SPECIALTIES[x]) : x)).join(lang === 'ar' ? '، ' : ', ')}</span>
                      <span><Icon name="stethoscope" size={15} /> <bdi>{d.orgName}</bdi>{lang === 'ar' ? '، ' : ', '}{GOVERNORATES[d.governorate] ? t(GOVERNORATES[d.governorate]) : d.governorate}</span>
                    </p>
                    <Pill tone={d.sector === 'public' ? 'ok' : 'neutral'}>{t(SECTORS[d.sector])}</Pill>
                  </div>
                </div>
                <div className="doc-card-foot">
                  <div>
                    <span className="fee">{d.feeMillimes ? tnd(d.feeMillimes, lang) : t({ ar: 'مجانًا', fr: 'Gratuit' })}</span>
                    <br /><Link className="more" href={`/doctors/${d.practitionerId}`}>{t({ ar: 'كل المواعيد', fr: 'Tous les créneaux' })}</Link>
                  </div>
                  {d.nextSlot ? (
                    <Link className="slot-chip" href={`/doctors/${d.practitionerId}?slot=${d.nextSlot.slotId}`} aria-label={t({ ar: `احجز أقرب موعد: ${dayLabel(d.nextSlot.startsAt, lang)} ${time(d.nextSlot.startsAt, lang)}`, fr: `Réserver le prochain créneau : ${dayLabel(d.nextSlot.startsAt, lang)} ${time(d.nextSlot.startsAt, lang)}` })}>
                      <small>{dayLabel(d.nextSlot.startsAt, lang)}</small><b>{time(d.nextSlot.startsAt, lang)}</b>
                    </Link>
                  ) : <span className="small muted">{t({ ar: 'لا مواعيد شاغرة', fr: 'Aucun créneau libre' })}</span>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="small muted" style={{ marginTop: '1.5rem' }}>{t({ ar: 'بيانات تجريبية: الأطباء الستة الأوائل وأسعارهم وهمية.', fr: 'Données de démonstration : les six premiers médecins et leurs tarifs sont fictifs.' })}</p>
    </main>
  );
}
