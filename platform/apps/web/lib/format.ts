import type { Lang } from './i18n';

const TZ = 'Africa/Tunis';
const loc = (l: Lang) => (l === 'ar' ? 'ar-TN' : 'fr-TN');
const fmt = (l: Lang, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc(l), { timeZone: TZ, hourCycle: 'h23', numberingSystem: 'latn', ...o });

/** Tunisian money: three decimals. `60.000 دينار` in Arabic, `60.000 TND` in French. */
export const tnd = (millimes: number, l: Lang = 'ar') =>
  `${Math.floor(millimes / 1000)}.${String(millimes % 1000).padStart(3, '0')} ${l === 'ar' ? 'دينار' : 'TND'}`;

export const when = (iso: string, l: Lang = 'ar') => fmt(l, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const day = (iso: string, l: Lang = 'ar') => fmt(l, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
export const time = (iso: string, l: Lang = 'ar') => fmt(l, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const weekday = (iso: string, l: Lang = 'ar') => fmt(l, { weekday: 'short' }).format(new Date(iso));
export const dayNum = (iso: string, l: Lang = 'ar') => fmt(l, { day: 'numeric', month: 'short' }).format(new Date(iso));
/** Local calendar date (YYYY-MM-DD) in Tunis, for grouping. */
export const localDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));

/** "Today", "Tomorrow" or the weekday and date. */
export function dayLabel(iso: string, l: Lang = 'ar', now = new Date()) {
  const d = localDate(iso), today = localDate(now.toISOString()), tomorrow = localDate(new Date(now.getTime() + 86_400_000).toISOString());
  if (d === today) return l === 'ar' ? 'اليوم' : "Aujourd'hui";
  if (d === tomorrow) return l === 'ar' ? 'غدًا' : 'Demain';
  return fmt(l, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso));
}

export const initials = (name: string) =>
  name.replace(/^(Dr|Pr|د\.)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
