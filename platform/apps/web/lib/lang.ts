/** Language basics shared by the server layout and client components (no 'use client' here). */
export type Lang = 'ar' | 'fr';
export type Copy = { ar: string; fr: string };
export const LANG_COOKIE = 'edoctour_lang';
export const dirOf = (l: Lang) => (l === 'ar' ? 'rtl' : 'ltr');
