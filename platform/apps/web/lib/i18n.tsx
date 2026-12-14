'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'fr';
export type Copy = { en: string; fr: string };
type Ctx = { lang: Lang; setLang: (l: Lang) => void };
const LangCtx = createContext<Ctx>({ lang: 'en', setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    const saved = localStorage.getItem('edoctour.lang');
    if (saved === 'fr' || saved === 'en') setLangState(saved);
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { localStorage.setItem('edoctour.lang', l); setLangState(l); };
  return <LangCtx.Provider value={{ lang, setLang }}>{children}</LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);
/** `const t = useT(); t({ en: '...', fr: '...' })` keeps each string's languages side by side. */
export function useT() {
  const { lang } = useLang();
  return (c: Copy) => c[lang];
}

export const CATEGORY_NAMES: Record<string, Copy> = {
  GEN: { en: 'Allergies & conditions', fr: 'Allergies et antécédents' },
  MED: { en: 'Prescriptions & medicines', fr: 'Ordonnances et traitements' },
  LAB: { en: 'Lab results', fr: "Résultats d'analyses" },
  NOTE: { en: 'Consultation notes', fr: 'Notes de consultation' },
  MH: { en: 'Mental health', fr: 'Santé mentale' },
  SRH: { en: 'Sexual & reproductive health', fr: 'Santé sexuelle et reproductive' },
  SENSITIVE: { en: 'Sensitive (private)', fr: 'Sensible (privé)' },
};
export const PURPOSES: Record<string, Copy> = {
  treatment: { en: 'treatment', fr: 'soins' }, referral: { en: 'referral', fr: 'orientation' }, second_opinion: { en: 'second opinion', fr: 'second avis' },
};
