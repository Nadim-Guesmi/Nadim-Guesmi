'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';

export default function Home() {
  const t = useT();
  return (
    <main>
      <section className="hero">
        <h1>{t({ en: 'Your health record, in your hands.', fr: 'Votre dossier médical, entre vos mains.' })}</h1>
        <p>{t({
          en: 'Book a doctor in the public or private sector. Pay with D17 or Flouci. Choose which doctor sees which part of your record, and for how long.',
          fr: 'Prenez rendez-vous dans le public ou le privé. Payez avec D17 ou Flouci. Choisissez quel médecin voit quelle partie de votre dossier, et pour combien de temps.',
        })}</p>
        <p className="muted">{t({
          en: 'Your record is encrypted on your phone. E-Doctour stores it but cannot read it.',
          fr: 'Votre dossier est chiffré sur votre téléphone. E-Doctour le conserve mais ne peut pas le lire.',
        })}</p>
        <div className="row-actions">
          <Link className="btn btn-primary" href="/signup">{t({ en: 'Create my record', fr: 'Créer mon dossier' })}</Link>
          <Link className="btn btn-secondary" href="/directory">{t({ en: 'Find a doctor', fr: 'Trouver un médecin' })}</Link>
        </div>
      </section>
      <ul className="rows" style={{ marginTop: 'var(--ed-space-12)' }}>
        <li>
          <div><h3>{t({ en: 'For doctors', fr: 'Pour les médecins' })}</h3>
            <p className="muted">{t({ en: 'See the patients who shared their record with you, write notes and sign prescriptions.', fr: 'Consultez les dossiers partagés avec vous, rédigez vos notes et signez vos ordonnances.' })}</p></div>
          <Link className="btn btn-secondary" href="/login?as=practitioner">{t({ en: 'Doctor sign-in', fr: 'Connexion médecin' })}</Link>
        </li>
        <li>
          <div><h3>{t({ en: 'For pharmacies', fr: 'Pour les pharmacies' })}</h3>
            <p className="muted">{t({ en: 'Check a prescription code and record the dispensing.', fr: 'Vérifiez un code d’ordonnance et enregistrez la délivrance.' })}</p></div>
          <Link className="btn btn-secondary" href="/signup?role=pharmacist">{t({ en: 'Register a pharmacist', fr: 'Inscrire un pharmacien' })}</Link>
        </li>
      </ul>
    </main>
  );
}
