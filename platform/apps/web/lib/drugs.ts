/** Small sample formulary (DCI names as used in Tunisia). Sample data: not a clinical reference. */
export const SAMPLE_DRUGS = [
  { dci: 'Amoxicilline', strengths: ['500 mg', '1 g'], family: ['amoxicilline', 'pénicilline', 'penicillin', 'أموكسيسيلين', 'بنسلين', 'البنسلين'] },
  { dci: 'Bisoprolol', strengths: ['2.5 mg', '5 mg', '10 mg'], family: ['bisoprolol', 'bêtabloquant', 'beta blocker', 'بيسوبرولول', 'حاصرات بيتا'] },
  { dci: 'Metformine', strengths: ['500 mg', '850 mg', '1000 mg'], family: ['metformine', 'metformin', 'ميتفورمين'] },
  { dci: 'Atorvastatine', strengths: ['10 mg', '20 mg', '40 mg'], family: ['atorvastatine', 'statine', 'statin', 'أتورفاستاتين', 'ستاتين'] },
  { dci: 'Paracétamol', strengths: ['500 mg', '1 g'], family: ['paracétamol', 'paracetamol', 'باراسيتامول'] },
  { dci: 'Ibuprofène', strengths: ['200 mg', '400 mg'], family: ['ibuprofène', 'ibuprofen', 'ains', 'nsaid', 'إيبوبروفين', 'مضادات الالتهاب'] },
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
/** True when a recorded allergy names the drug or its family. */
export function allergyMatches(dci: string, substance: string): boolean {
  const d = SAMPLE_DRUGS.find((x) => x.dci === dci);
  const s = norm(substance);
  if (!s) return false;
  return [dci, ...(d?.family ?? [])].some((n) => norm(n).includes(s) || s.includes(norm(n)));
}
