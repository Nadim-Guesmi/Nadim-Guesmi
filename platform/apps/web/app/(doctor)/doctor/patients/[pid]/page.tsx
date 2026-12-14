'use client';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import type { IdentityKeys } from '@edoctour/crypto';
import { api, ApiError } from '@/lib/api';
import { doctorCategoryKeys, myKeys, openEntry, writeEntry, type CategoryKeys, type OpenEntry, type ServerEntry } from '@/lib/clinical';
import { useRequire } from '@/lib/guard';
import { CATEGORY_NAMES, useLang, useT } from '@/lib/i18n';
import { EntryView } from '@/components/EntryView';
import { PrescriptionComposer } from '@/components/PrescriptionComposer';
import { Avatar, Button, Empty, ErrorLine, LinkButton, Loading, Notice, Panel } from '@/components/ui';
import { Icon } from '@/components/Icon';

const SOAP = {
  S: { ar: 'ما يرويه المريض', fr: 'Subjectif' },
  O: { ar: 'الفحص والملاحظة', fr: 'Objectif' },
  A: { ar: 'التقييم', fr: 'Évaluation' },
  P: { ar: 'الخطة', fr: 'Plan' },
} as const;

function DoctorPatient() {
  const s = useRequire('practitioner');
  const t = useT();
  const { lang } = useLang();
  const { pid } = useParams<{ pid: string }>();
  const after = useSearchParams().get('after');
  const [me, setMe] = useState<IdentityKeys | null>(null);
  const [cks, setCks] = useState<CategoryKeys>({});
  const [entries, setEntries] = useState<OpenEntry[] | null>(null);
  const [name, setName] = useState<string>('');
  const [soap, setSoap] = useState({ S: '', O: '', A: '', P: '' });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!s) return;
    api<{ patientId: string; patientName: string }[]>('/bookings', { token: s.token })
      .then((l) => setName(l.find((a) => a.patientId === pid)?.patientName ?? '')).catch(() => {});
    try {
      const k = await myKeys(s);
      const c = await doctorCategoryKeys(s, k, pid);
      const { entries } = await api<{ entries: ServerEntry[] }>(`/patients/${pid}/entries`, { token: s.token });
      setMe(k); setCks(c); setEntries(entries.map((e) => openEntry(e, pid, c)).reverse());
    } catch (e) {
      setError(e instanceof ApiError && e.status === 403
        ? t({ ar: 'لم يشارك هذا المريض ملفه معك، أو أوقف المشاركة.', fr: 'Ce patient ne vous a pas partagé son dossier, ou a arrêté le partage.' })
        : t({ ar: 'تعذّر فتح الملف.', fr: 'Le dossier n’a pas pu être ouvert.' }));
    }
  }, [s, pid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  async function saveNote() {
    setBusy(true); setError(null); setSaved(false);
    try { await writeEntry(s!, me!, pid, 'NOTE', cks.NOTE!, 'Composition', { kind: 'soap', ...soap }); setSoap({ S: '', O: '', A: '', P: '' }); setSaved(true); await load(); }
    catch { setError(t({ ar: 'لم تُحفظ الملاحظة. حاول مرة أخرى.', fr: 'La note n’a pas été enregistrée. Réessayez.' })); }
    finally { setBusy(false); }
  }

  if (!s) return <main className="page wide"><Loading /></main>;
  const allergies = cks.GEN ? (entries ?? []).filter((e) => e.payload?.kind === 'allergy').map((e) => e.payload!.substance as string) : null;
  const shared = Object.keys(cks);
  return (
    <main className="page wide">
      <div className="page-head">
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          {name && <Avatar name={name} size="lg" />}
          <div>
            <h1>{name ? <bdi>{name}</bdi> : t({ ar: 'ملف المريض', fr: 'Dossier patient' })}</h1>
            <p className="lede">{t({ ar: 'يُفكّ التشفير في هذا المتصفح بالمفاتيح التي شاركها المريض معك. كل فتح للملف يُسجَّل في سجلّه.', fr: 'Déchiffré dans ce navigateur avec les clés partagées par le patient. Chaque ouverture est inscrite dans son journal.' })}</p>
          </div>
        </div>
        <div className="page-head-action"><LinkButton href="/doctor" variant="quiet" icon="back">{t({ ar: 'جدول المواعيد', fr: 'Agenda' })}</LinkButton></div>
      </div>
      {after && <Notice tone="ok" icon="check">{t({ ar: 'انتهت الاستشارة. دوّن ملاحظتك وأصدر الوصفة إن لزم.', fr: 'Consultation terminée. Rédigez votre note et l’ordonnance si besoin.' })}</Notice>}
      {shared.length > 0 && (
        <p className="row-meta" style={{ marginBottom: '1.5rem', flexWrap: 'nowrap', gap: '.5rem' }}>
          <Icon name="unlock" size={16} /><span>{t({ ar: 'مشارَك معك:', fr: 'Partagé avec vous :' })} {shared.map((c) => t(CATEGORY_NAMES[c] ?? { ar: c, fr: c })).join(lang === 'ar' ? '، ' : ', ')}</span>
        </p>
      )}
      <ErrorLine error={error} />
      <div className="split">
        <section>
          <h2 className="section-title">{t({ ar: 'المسار الصحي', fr: 'Chronologie' })}</h2>
          {!entries ? !error && <Loading />
            : entries.length === 0 ? <Empty icon="record" title={t({ ar: 'لا شيء في الأجزاء المشارَكة بعد.', fr: 'Rien dans les parties partagées pour l’instant.' })} />
            : <ul className="timeline" data-testid="timeline">{entries.map((e) => <EntryView key={`${e.entryId}:${e.version}`} e={e} />)}</ul>}
        </section>
        <section className="sticky">
          {me && entries && (
            <>
              <Panel title={t({ ar: 'ملاحظة الاستشارة', fr: 'Note de consultation' })}>
                {!cks.NOTE ? <p className="muted">{t({ ar: 'لم يشارك المريض ملاحظات الاستشارة معك.', fr: 'Le patient ne vous a pas partagé ses notes de consultation.' })}</p> : (
                  <>
                    {(['S', 'O', 'A', 'P'] as const).map((k) => (
                      <label key={k} className="field">{t(SOAP[k])}
                        <textarea name={`soap-${k}`} rows={2} value={soap[k]} onChange={(e) => { setSaved(false); setSoap({ ...soap, [k]: e.target.value }); }} />
                      </label>
                    ))}
                    <Button icon="lock" onClick={saveNote} disabled={busy || !Object.values(soap).some((v) => v.trim())}>{t({ ar: 'احفظ الملاحظة مشفّرة', fr: 'Enregistrer la note chiffrée' })}</Button>
                    {saved && <p className="small muted" role="status" style={{ marginTop: '.75rem' }}><Icon name="check" size={16} /> {t({ ar: 'حُفظت الملاحظة في ملف المريض.', fr: 'Note enregistrée dans le dossier.' })}</p>}
                  </>
                )}
              </Panel>
              <PrescriptionComposer s={s} me={me} pid={pid} cks={cks} allergies={allergies} onIssued={load} />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
export default function Page() { return <Suspense><DoctorPatient /></Suspense>; }
