'use client';
import { HeroConsent } from '@/components/HeroConsent';
import { Icon } from '@/components/Icon';
import { Keyhole } from '@/components/Logo';
import { LinkButton } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { useSession, homeFor } from '@/lib/session';

export default function Home() {
  const t = useT();
  const s = useSession();
  return (
    <main>
      <section className="hero">
        <Keyhole />
        <div className="hero-inner">
          <div>
            <h1>{t({ ar: 'ملفك الطبي بين يديك.', fr: 'Votre dossier médical, entre vos mains.' })}</h1>
            <p className="hero-lede">{t({
              ar: 'احجز طبيبًا في القطاع العمومي أو الخاص، واستشره بالفيديو من بيتك، وادفع عبر D17 أو Flouci. وأنت من يختار أيّ طبيب يرى أيّ جزء من ملفك، ولأيّ مدة.',
              fr: 'Prenez rendez-vous dans le public ou le privé, consultez en vidéo depuis chez vous, payez avec D17 ou Flouci. Et c’est vous qui choisissez quel médecin voit quelle partie de votre dossier, et pour combien de temps.',
            })}</p>
            <div className="actions">
              {s ? <LinkButton href={homeFor(s.role)} variant="yes" size="lg">{t({ ar: 'افتح حسابي', fr: 'Ouvrir mon espace' })}</LinkButton> : (
                <>
                  <LinkButton href="/signup" variant="yes" size="lg">{t({ ar: 'أنشئ ملفك مجانًا', fr: 'Créer mon dossier gratuitement' })}</LinkButton>
                  <LinkButton href="/directory" variant="secondary" size="lg" icon="search">{t({ ar: 'ابحث عن طبيب', fr: 'Trouver un médecin' })}</LinkButton>
                </>
              )}
            </div>
            <p className="hero-foot"><Icon name="lock" size={18} />{t({ ar: 'ملفك مشفّر على هاتفك. إي-دكتور يحفظه لكنه لا يستطيع قراءته.', fr: 'Votre dossier est chiffré sur votre téléphone. E-Doctour le conserve mais ne peut pas le lire.' })}</p>
          </div>
          <HeroConsent />
        </div>
      </section>

      <section className="band" aria-labelledby="how">
        <div className="band-head">
          <h2 id="how">{t({ ar: 'من الحجز إلى الصيدلية', fr: 'Du rendez-vous à la pharmacie' })}</h2>
          <p className="muted">{t({ ar: 'استشارة كاملة في أربع خطوات، دون أن تعيد سرد تاريخك الطبي.', fr: 'Une consultation complète en quatre étapes, sans raconter à nouveau votre histoire médicale.' })}</p>
        </div>
        <ol className="journey">
          <li>
            <h3><Icon name="calendar" />{t({ ar: 'احجز', fr: 'Réservez' })}</h3>
            <p>{t({ ar: 'أطباء المستشفيات والمراكز الصحية والعيادات الخاصة في دليل واحد. الموعد محجوز لك 10 دقائق ريثما تدفع.', fr: 'Hôpitaux, CSB et cabinets privés dans un seul annuaire. Le créneau vous est réservé 10 minutes le temps de payer.' })}</p>
          </li>
          <li>
            <h3><Icon name="share" />{t({ ar: 'شارك ما تختاره', fr: 'Partagez ce que vous choisissez' })}</h3>
            <p>{t({ ar: 'يطلب الطبيب الاطلاع، وأنت تختار الأجزاء والمدة. يمكنك إيقاف المشاركة في أي وقت.', fr: 'Le médecin demande l’accès ; vous choisissez les parties et la durée. Vous pouvez arrêter à tout moment.' })}</p>
          </li>
          <li>
            <h3><Icon name="video" />{t({ ar: 'استشر بالفيديو', fr: 'Consultez en vidéo' })}</h3>
            <p>{t({ ar: 'الصورة والصوت يمرّان مباشرة بين جهازك وجهاز الطبيب، والمحادثة مشفّرة.', fr: 'L’image et le son passent directement entre votre appareil et celui du médecin ; la messagerie est chiffrée.' })}</p>
          </li>
          <li>
            <h3><Icon name="qr" />{t({ ar: 'خذ وصفتك', fr: 'Retirez votre ordonnance' })}</h3>
            <p>{t({ ar: 'وصفة موقّعة برمز QR تتحقق منه الصيدلية، ولا يمكن صرفها مرتين.', fr: 'Une ordonnance signée avec un QR code que la pharmacie vérifie, et qui ne peut pas être délivrée deux fois.' })}</p>
          </li>
        </ol>
      </section>

      <section className="band" aria-labelledby="who">
        <div className="band-head"><h2 id="who">{t({ ar: 'لكل من يعتني بصحتك', fr: 'Pour tous ceux qui prennent soin de vous' })}</h2></div>
        <div className="audiences">
          <div className="audience">
            <Icon name="user" size={30} className="icon-lg" />
            <h3>{t({ ar: 'للمرضى', fr: 'Patients' })}</h3>
            <p>{t({ ar: 'ملف واحد يرافقك عند كل طبيب، وسجلّ يُظهر لك من اطّلع على ماذا ومتى.', fr: 'Un dossier qui vous suit chez chaque médecin, et un journal qui montre qui a consulté quoi, et quand.' })}</p>
            <LinkButton href="/signup" variant="secondary">{t({ ar: 'أنشئ ملفك', fr: 'Créer mon dossier' })}</LinkButton>
          </div>
          <div className="audience">
            <Icon name="stethoscope" size={30} className="icon-lg" />
            <h3>{t({ ar: 'للأطباء', fr: 'Médecins' })}</h3>
            <p>{t({ ar: 'جدول مواعيد، استشارات بالفيديو، ملاحظات ووصفات موقّعة. القطاع العمومي مجاني للمرضى.', fr: 'Agenda, téléconsultation, notes et ordonnances signées. Le secteur public reste gratuit pour les patients.' })}</p>
            <LinkButton href="/signup?role=practitioner" variant="secondary">{t({ ar: 'سجّل كطبيب', fr: 'S’inscrire comme médecin' })}</LinkButton>
          </div>
          <div className="audience">
            <Icon name="pill" size={30} className="icon-lg" />
            <h3>{t({ ar: 'للصيدليات', fr: 'Pharmacies' })}</h3>
            <p>{t({ ar: 'امسح رمز الوصفة، تحقّق من توقيع الطبيب، وسجّل الصرف. لا ترى إلا الأدوية الموصوفة.', fr: 'Scannez l’ordonnance, vérifiez la signature du médecin, enregistrez la délivrance. Vous ne voyez que les médicaments prescrits.' })}</p>
            <LinkButton href="/signup?role=pharmacist" variant="secondary">{t({ ar: 'سجّل صيدلية', fr: 'Inscrire une pharmacie' })}</LinkButton>
          </div>
        </div>
        <div className="facts">
          <div className="fact"><Icon name="key" /><p><strong>{t({ ar: 'مفاتيحك على جهازك', fr: 'Vos clés restent sur votre appareil' })}</strong>{t({ ar: 'تُنشأ عند التسجيل ولا تغادره أبدًا.', fr: 'Créées à l’inscription, elles ne le quittent jamais.' })}</p></div>
          <div className="fact"><Icon name="eye" /><p><strong>{t({ ar: 'كل اطّلاع مسجّل', fr: 'Chaque accès est journalisé' })}</strong>{t({ ar: 'سجلّ لا يمكن تعديله، حتى من إي-دكتور.', fr: 'Un journal que même E-Doctour ne peut pas modifier.' })}</p></div>
          <div className="fact"><Icon name="wallet" /><p><strong>{t({ ar: 'استرجاع كامل', fr: 'Remboursement intégral' })}</strong>{t({ ar: 'إذا ألغيت قبل 24 ساعة من الموعد.', fr: 'Si vous annulez 24 h avant le rendez-vous.' })}</p></div>
        </div>
      </section>
    </main>
  );
}
