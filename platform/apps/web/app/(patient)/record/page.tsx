'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Category } from '@edoctour/crypto';
import { api } from '@/lib/api';
import { myKeys, openEntry, patientCategoryKeys, writeEntry, type OpenEntry, type ServerEntry } from '@/lib/clinical';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useT, type Copy } from '@/lib/i18n';
import { EntryView } from '@/components/EntryView';
import { Button, Empty, ErrorLine, LinkButton, Loading, Notice, PageHead } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { Keyhole } from '@/components/Logo';

type Kind = 'allergy' | 'lab' | 'note' | 'mh';
const KINDS: { kind: Kind; cat: Category; label: Copy; type: string }[] = [
  { kind: 'allergy', cat: 'GEN', label: { ar: 'حساسية', fr: 'Une allergie' }, type: 'AllergyIntolerance' },
  { kind: 'lab', cat: 'LAB', label: { ar: 'نتيجة تحليل', fr: 'Un résultat d’analyse' }, type: 'Observation' },
  { kind: 'note', cat: 'NOTE', label: { ar: 'ملاحظة لأطبائي', fr: 'Une note pour mes médecins' }, type: 'Observation' },
  { kind: 'mh', cat: 'MH', label: { ar: 'ملاحظة خاصة (صحة نفسية)', fr: 'Une note privée (santé mentale)' }, type: 'Observation' },
];
const FILTERS = ['ALL', 'GEN', 'MED', 'LAB', 'NOTE', 'SENSITIVE'] as const;

export default function Record() {
  const s = useRequire('patient');
  const t = useT();
  const [entries, setEntries] = useState<OpenEntry[] | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ALL');
  const [kind, setKind] = useState<Kind>('allergy');
  const [text, setText] = useState('');
  const [substance, setSubstance] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setWelcome(new URLSearchParams(location.search).has('welcome')); }, []);
  const load = useCallback(async () => {
    if (!s) return;
    try {
      const me = await myKeys(s);
      const cks = await patientCategoryKeys(s, me);
      const { entries } = await api<{ entries: ServerEntry[] }>(`/patients/${s.patientId}/entries`, { token: s.token });
      setEntries(entries.map((e) => openEntry(e, s.patientId!, cks, me)).reverse());
    } catch { setError(t({ ar: 'تعذّر فتح ملفك على هذا الجهاز.', fr: 'Votre dossier n’a pas pu être ouvert sur cet appareil.' })); }
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function add() {
    setBusy(true); setError(null); setSaved(false);
    try {
      const me = await myKeys(s!);
      const cks = await patientCategoryKeys(s!, me);
      const k = KINDS.find((x) => x.kind === kind)!;
      const payload = kind === 'allergy' ? { kind: 'allergy', substance: substance.trim(), text: text.trim() } : { kind: kind === 'lab' ? 'lab_result' : 'patient_note', text: text.trim() };
      await writeEntry(s!, me, s!.patientId!, k.cat, cks[k.cat]!, k.type, payload);
      setText(''); setSubstance(''); setSaved(true);
      await load();
    } catch { setError(t({ ar: 'لم يُحفظ العنصر. حاول مرة أخرى.', fr: 'L’entrée n’a pas été enregistrée. Réessayez.' })); }
    finally { setBusy(false); }
  }

  if (!s) return <main className="page"><Loading /></main>;
  const cat = (e: OpenEntry) => (e.category === 'SENSITIVE' ? 'SENSITIVE' : e.trueCategory ?? e.category);
  const shown = (entries ?? []).filter((e) => filter === 'ALL' || cat(e) === filter);
  const count = (f: string) => (entries ?? []).filter((e) => f === 'ALL' || cat(e) === f).length;
  return (
    <main className="page wide">
      <PageHead title={t({ ar: 'ملفي الطبي', fr: 'Mon dossier médical' })}
        lede={t({ ar: 'مشفّر على هذا الجهاز. لا يقرؤه إلا أنت والأطباء الذين تختارهم.', fr: 'Chiffré sur cet appareil. Seuls vous et les médecins que vous choisissez pouvez le lire.' })}
        action={<LinkButton href="/consent" variant="secondary" icon="key">{t({ ar: 'من يستطيع رؤيته', fr: 'Qui peut le voir' })}</LinkButton>} />
      {(welcome || entries?.length === 0) && (
        <section className="first-steps" aria-label={t({ ar: 'أولى الخطوات', fr: 'Premiers pas' })}>
          <Keyhole />
          <h2>{welcome ? t({ ar: 'ملفك جاهز، ومفاتيحه على هذا الجهاز.', fr: 'Votre dossier est prêt, ses clés sont sur cet appareil.' }) : t({ ar: 'ابدأ ملفك', fr: 'Commencez votre dossier' })}</h2>
          <ol>
            <li>{t({ ar: 'أضف ما يجب أن يعرفه كل طبيب: حساسية، مرض مزمن.', fr: 'Ajoutez ce que tout médecin doit savoir : une allergie, une maladie chronique.' })}</li>
            <li><a href="/directory">{t({ ar: 'احجز استشارة مع طبيب', fr: 'Prenez rendez-vous avec un médecin' })}</a></li>
            <li>{t({ ar: 'حين يطلب الاطلاع، اختر ما تشاركه ولأيّ مدة.', fr: 'Quand il demande l’accès, choisissez quoi partager et combien de temps.' })}</li>
          </ol>
        </section>
      )}
      <ErrorLine error={error} />
      <div className="split">
        <section aria-label={t({ ar: 'السجل', fr: 'Chronologie' })}>
          <div className="cat-tabs" role="group" aria-label={t({ ar: 'تصفية حسب الجزء', fr: 'Filtrer par partie' })}>
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'ALL' ? t({ ar: 'الكل', fr: 'Tout' }) : t(CATEGORY_NAMES[f])}<span className="count">{count(f)}</span>
              </button>
            ))}
          </div>
          {!entries ? !error && <Loading /> : shown.length === 0 ? (
            <Empty icon="record" title={entries.length === 0 ? t({ ar: 'ملفك فارغ.', fr: 'Votre dossier est vide.' }) : t({ ar: 'لا شيء في هذا الجزء بعد.', fr: 'Rien dans cette partie pour l’instant.' })}>
              {entries.length === 0 && t({ ar: 'أضف ما يجب أن يعرفه أطباؤك، كحساسية من دواء. ستظهر هنا أيضًا وصفاتك وملاحظات الأطباء بعد كل استشارة.', fr: 'Ajoutez ce que vos médecins doivent savoir, comme une allergie à un médicament. Vos ordonnances et les notes des médecins apparaîtront aussi ici.' })}
            </Empty>
          ) : <ul className="timeline" data-testid="timeline">{shown.map((e) => <EntryView key={`${e.entryId}:${e.version}`} e={e} />)}</ul>}
        </section>
        <aside className="sticky">
          <div className="sheet">
            <h2 className="panel-title"><Icon name="plus" /> {t({ ar: 'أضف إلى ملفي', fr: 'Ajouter à mon dossier' })}</h2>
            <label className="field">{t({ ar: 'ما نوعه؟', fr: 'De quoi s’agit-il ?' })}
              <select value={kind} onChange={(e) => { setKind(e.target.value as Kind); setSaved(false); }} name="kind">
                {KINDS.map((k) => <option key={k.kind} value={k.kind}>{t(k.label)}</option>)}
              </select>
            </label>
            {kind === 'allergy' && (
              <label className="field">{t({ ar: 'المادة أو الدواء', fr: 'Substance ou médicament' })}
                <input value={substance} onChange={(e) => setSubstance(e.target.value)} name="substance" placeholder={t({ ar: 'مثال: البنسلين', fr: 'Ex. : pénicilline' })} />
              </label>
            )}
            <label className="field">{kind === 'allergy' ? t({ ar: 'التفاصيل (اختياري)', fr: 'Détails (facultatif)' }) : kind === 'lab' ? t({ ar: 'النتيجة', fr: 'Résultat' }) : t({ ar: 'الملاحظة', fr: 'Note' })}
              <textarea value={text} onChange={(e) => setText(e.target.value)} name="text" placeholder={kind === 'lab' ? t({ ar: 'مثال: السكر في الدم صائمًا 1.05 غ/ل، 12 ديسمبر', fr: 'Ex. : glycémie à jeun 1,05 g/L, 12 décembre' }) : ''} />
              {kind === 'mh' && <span className="field-hint"><Icon name="lock" size={14} /> {t({ ar: 'تبقى خاصة: لا تُشارك أبدًا إلا إذا اخترتها صراحة.', fr: 'Reste privée : jamais partagée sauf si vous la cochez explicitement.' })}</span>}
            </label>
            <Button onClick={add} className="full" disabled={busy || (kind === 'allergy' ? !substance.trim() : !text.trim())}>{t({ ar: 'أضف إلى ملفي', fr: 'Ajouter à mon dossier' })}</Button>
            {saved && <p className="small" style={{ color: '#1F5E23', marginTop: '.75rem' }} role="status"><Icon name="check" size={16} /> {t({ ar: 'أُضيف ووُقّع بمفتاحك.', fr: 'Ajouté et signé avec votre clé.' })}</p>}
          </div>
        </aside>
      </div>
    </main>
  );
}
