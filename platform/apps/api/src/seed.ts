import type { Db } from './db';

/** Fictional sample organizations, doctors and slots. Every name here is sample data. */
const ORGS = [
  { id: 'org_chu_sahloul', name: 'CHU Sahloul', type: 'hopital_universitaire', sector: 'public', gov: 'Sousse' },
  { id: 'org_csb_kasserine', name: 'CSB Kasserine Centre', type: 'csb', sector: 'public', gov: 'Kasserine' },
  { id: 'org_clinique_oliviers', name: 'Clinique Les Oliviers', type: 'clinique', sector: 'private', gov: 'Tunis' },
  { id: 'org_cabinet_sfax', name: 'Cabinet Médical Ennasr', type: 'cabinet', sector: 'private', gov: 'Sfax' },
  { id: 'org_cabinet_bizerte', name: 'Cabinet Médical Corniche', type: 'cabinet', sector: 'private', gov: 'Bizerte' },
] as const;

export const SEED_DOCTORS = [
  { id: 'prc_benSalah', name: 'Dr Leila Ben Salah', phone: '+21650000001', specialties: ['cardiology'], org: 'org_clinique_oliviers', fee: 60000 },
  { id: 'prc_trabelsi', name: 'Dr Karim Trabelsi', phone: '+21650000002', specialties: ['general_medicine'], org: 'org_csb_kasserine', fee: 0 },
  { id: 'prc_gharbi', name: 'Dr Sonia Gharbi', phone: '+21650000003', specialties: ['dermatology'], org: 'org_cabinet_sfax', fee: 50000 },
  { id: 'prc_mansour', name: 'Dr Hichem Mansour', phone: '+21650000004', specialties: ['endocrinology'], org: 'org_chu_sahloul', fee: 0 },
  { id: 'prc_jaziri', name: 'Dr Ines Jaziri', phone: '+21650000005', specialties: ['paediatrics'], org: 'org_cabinet_bizerte', fee: 40000 },
  { id: 'prc_haddad', name: 'Dr Mehdi Haddad', phone: '+21650000006', specialties: ['cardiology', 'general_medicine'], org: 'org_chu_sahloul', fee: 0 },
];
export const SEED_PHARMACY = { id: 'phy_central_tunis', name: 'Pharmacie Centrale (sample)', gov: 'Tunis' };

const TUNIS_OFFSET_H = 1; // Africa/Tunis is UTC+1 all year (no DST)

export async function seed(db: Db, now: Date): Promise<void> {
  const already = (await db.query('SELECT 1 FROM organization LIMIT 1')).rows.length;
  if (already) return;
  await db.tx(async (t) => {
    for (const o of ORGS) await t.query('INSERT INTO organization VALUES ($1,$2,$3,$4,$5)', [o.id, o.name, o.type, o.sector, o.gov]);
    await t.query('INSERT INTO pharmacy VALUES ($1,$2,$3)', [SEED_PHARMACY.id, SEED_PHARMACY.name, SEED_PHARMACY.gov]);
    const day0 = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    for (const d of SEED_DOCTORS) {
      const userId = `usr_${d.id}`;
      // Device keys are registered on the doctor's first login (POST /me/keys).
      await t.query("INSERT INTO app_user (user_id, phone, role, display_name, sign_public, box_public) VALUES ($1,$2,'practitioner',$3,'','')", [userId, d.phone, d.name]);
      await t.query('INSERT INTO practitioner (practitioner_id, user_id, display_name, cnom_number, specialties) VALUES ($1,$2,$3,$4,$5)',
        [d.id, userId, d.name, `CNOM-${d.id.slice(4, 8).toUpperCase()}-SAMPLE`, d.specialties]);
      const roleId = `rol_${d.id}`;
      await t.query('INSERT INTO practitioner_role (role_id, practitioner_id, org_id, fee_millimes) VALUES ($1,$2,$3,$4)', [roleId, d.id, d.org, d.fee]);
      const values: unknown[] = [];
      const rows: string[] = [];
      for (let day = 0; day < 14; day++) {
        for (let half = 0; half < 8; half++) {
          const start = new Date(day0 + day * 86_400_000 + ((9 - TUNIS_OFFSET_H) * 60 + half * 30) * 60_000);
          values.push(`slt_${d.id.slice(4)}_${day}_${half}`, roleId, start);
          rows.push(`($${values.length - 2},$${values.length - 1},$${values.length},30)`);
        }
      }
      await t.query(`INSERT INTO slot (slot_id, role_id, starts_at, minutes) VALUES ${rows.join(',')}`, values);
    }
  });
}
