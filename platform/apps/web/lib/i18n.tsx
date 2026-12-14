'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';

/** E-Doctour speaks Arabic (default, right-to-left) and French. Arabic copy is written first, never translated last. */
import { LANG_COOKIE, dirOf, type Copy, type Lang } from './lang';
export { LANG_COOKIE, dirOf, type Copy, type Lang };

type Ctx = { lang: Lang; setLang: (l: Lang) => void };
const LangCtx = createContext<Ctx>({ lang: 'ar', setLang: () => {} });

export function LangProvider({ initial, children }: { initial: Lang; children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initial);
  const setLang = (l: Lang) => {
    document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = l;
    document.documentElement.dir = dirOf(l);
    setLangState(l);
  };
  return <LangCtx.Provider value={{ lang, setLang }}>{children}</LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);
/** `const t = useT(); t({ ar: '…', fr: '…' })` keeps both languages of a string side by side. */
export function useT() {
  const { lang } = useLang();
  return (c: Copy) => c[lang];
}

export const CATEGORY_NAMES: Record<string, Copy> = {
  GEN: { ar: 'الحساسية والسوابق', fr: 'Allergies et antécédents' },
  MED: { ar: 'الوصفات والأدوية', fr: 'Ordonnances et traitements' },
  LAB: { ar: 'نتائج التحاليل', fr: "Résultats d'analyses" },
  NOTE: { ar: 'ملاحظات الاستشارة', fr: 'Notes de consultation' },
  MH: { ar: 'الصحة النفسية', fr: 'Santé mentale' },
  SRH: { ar: 'الصحة الجنسية والإنجابية', fr: 'Santé sexuelle et reproductive' },
  SENSITIVE: { ar: 'معطيات حسّاسة (خاصة)', fr: 'Données sensibles (privées)' },
};
export const PURPOSES: Record<string, Copy> = {
  treatment: { ar: 'العلاج', fr: 'vos soins' }, referral: { ar: 'التوجيه إلى طبيب آخر', fr: 'une orientation' }, second_opinion: { ar: 'رأي ثانٍ', fr: 'un second avis' },
};
