import type { Copy } from './i18n';

export type DirectoryEntry = {
  practitionerId: string; displayName: string; specialties: string[]; orgName: string; sector: 'public' | 'private'; governorate: string;
  feeMillimes: number; teleconsult: boolean; nextSlot: { slotId: string; startsAt: string } | null;
};

export const SPECIALTIES: Record<string, Copy> = {
  general_medicine: { ar: 'طب عام', fr: 'Médecine générale' },
  cardiology: { ar: 'أمراض القلب', fr: 'Cardiologie' },
  dermatology: { ar: 'الأمراض الجلدية', fr: 'Dermatologie' },
  endocrinology: { ar: 'الغدد الصماء والسكري', fr: 'Endocrinologie' },
  paediatrics: { ar: 'طب الأطفال', fr: 'Pédiatrie' },
  gynaecology: { ar: 'أمراض النساء والتوليد', fr: 'Gynécologie' },
  psychiatry: { ar: 'الطب النفسي', fr: 'Psychiatrie' },
  ophthalmology: { ar: 'طب العيون', fr: 'Ophtalmologie' },
  ent: { ar: 'الأنف والأذن والحنجرة', fr: 'ORL' },
  pulmonology: { ar: 'أمراض الرئة', fr: 'Pneumologie' },
};

/** The 24 governorates, keyed by the Latin name the API stores. */
export const GOVERNORATES: Record<string, Copy> = {
  Tunis: { ar: 'تونس', fr: 'Tunis' }, Ariana: { ar: 'أريانة', fr: 'Ariana' }, 'Ben Arous': { ar: 'بن عروس', fr: 'Ben Arous' },
  Manouba: { ar: 'منوبة', fr: 'Manouba' }, Nabeul: { ar: 'نابل', fr: 'Nabeul' }, Zaghouan: { ar: 'زغوان', fr: 'Zaghouan' },
  Bizerte: { ar: 'بنزرت', fr: 'Bizerte' }, 'Béja': { ar: 'باجة', fr: 'Béja' }, Jendouba: { ar: 'جندوبة', fr: 'Jendouba' },
  'Le Kef': { ar: 'الكاف', fr: 'Le Kef' }, Siliana: { ar: 'سليانة', fr: 'Siliana' }, Sousse: { ar: 'سوسة', fr: 'Sousse' },
  Monastir: { ar: 'المنستير', fr: 'Monastir' }, Mahdia: { ar: 'المهدية', fr: 'Mahdia' }, Sfax: { ar: 'صفاقس', fr: 'Sfax' },
  Kairouan: { ar: 'القيروان', fr: 'Kairouan' }, Kasserine: { ar: 'القصرين', fr: 'Kasserine' }, 'Sidi Bouzid': { ar: 'سيدي بوزيد', fr: 'Sidi Bouzid' },
  'Gabès': { ar: 'قابس', fr: 'Gabès' }, 'Médenine': { ar: 'مدنين', fr: 'Médenine' }, Tataouine: { ar: 'تطاوين', fr: 'Tataouine' },
  Gafsa: { ar: 'قفصة', fr: 'Gafsa' }, Tozeur: { ar: 'توزر', fr: 'Tozeur' }, 'Kébili': { ar: 'قبلي', fr: 'Kébili' },
};

export const SECTORS: Record<'public' | 'private', Copy> = { public: { ar: 'القطاع العمومي', fr: 'Secteur public' }, private: { ar: 'القطاع الخاص', fr: 'Secteur privé' } };
