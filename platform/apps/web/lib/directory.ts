export type DirectoryEntry = {
  practitionerId: string; displayName: string; specialties: string[]; orgName: string; sector: 'public' | 'private'; governorate: string;
  feeMillimes: number; teleconsult: boolean; nextSlot: { slotId: string; startsAt: string } | null;
};
export const SPECIALTIES: Record<string, { en: string; fr: string }> = {
  cardiology: { en: 'Cardiology', fr: 'Cardiologie' }, general_medicine: { en: 'General medicine', fr: 'Médecine générale' },
  dermatology: { en: 'Dermatology', fr: 'Dermatologie' }, endocrinology: { en: 'Endocrinology', fr: 'Endocrinologie' },
  paediatrics: { en: 'Paediatrics', fr: 'Pédiatrie' },
};
