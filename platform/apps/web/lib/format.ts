/** Tunisian format: three decimals, e.g. 60.000 TND. */
export const tnd = (millimes: number) => `${Math.floor(millimes / 1000)}.${String(millimes % 1000).padStart(3, '0')} TND`;

const TZ = 'Africa/Tunis';
export const when = (iso: string, lang: 'en' | 'fr' = 'en') =>
  new Intl.DateTimeFormat(lang === 'fr' ? 'fr-TN' : 'en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const day = (iso: string, lang: 'en' | 'fr' = 'en') =>
  new Intl.DateTimeFormat(lang === 'fr' ? 'fr-TN' : 'en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
