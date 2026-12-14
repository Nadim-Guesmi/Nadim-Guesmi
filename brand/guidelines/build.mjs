// Builds brand/guidelines/index.html (single self-contained file) from tokens + logo SVGs.
// Usage: node brand/guidelines/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build as buildTokens, contrast } from '../tokens/build.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
buildTokens(root + 'tokens/');
const tokens = JSON.parse(readFileSync(root + 'tokens/tokens.json', 'utf8'));
const css = readFileSync(root + 'tokens/tokens.css', 'utf8');
const logo = (f) => readFileSync(root + 'logo/' + f, 'utf8').replace(/<title>.*?<\/title>/, '');
// Recolour a light-ground logo for dark grounds: wordmark and bubble to off-white, keyhole and ring to teal 900.
const onDark = (svg) => svg
  .replace(/<text([^>]*)fill="#0B3B3A">/g, '<text$1fill="#FBF7F2">').replace('fill="#1F8A82"', 'fill="#D7EEEB"')
  .replace('<g data-part="mark"><g fill="#0E5E5A">', '<g data-part="mark"><g fill="#FBF7F2">')
  .replace('<g fill="#FBF7F2"><circle cx="31"', '<g fill="#0B3B3A"><circle cx="31"')
  .replace('stroke="#FBF7F2"', 'stroke="#0B3B3A"');
// Theme-aware mark for UI chrome: light-ground mark, swapped for the on-dark mark in dark theme.
const themedMark = () => `<span class="mk">${logo('mark.svg')}${logo('mark-on-dark.svg')}</span>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const swatches = [
  ['Teal 900', '#0B3B3A', 'Ink, dark grounds'], ['Teal 700', '#0E5E5A', 'Primary'], ['Teal 500', '#1F8A82', 'Support, charts'],
  ['Teal 100', '#D7EEEB', 'Soft fills, dark-mode primary'], ['Off-white', '#FBF7F2', 'Canvas'], ['Coral 500', '#FF6B57', 'Logo dot, dark-mode accent'],
  ['Coral 700', '#D9442F', 'Light-mode accent'], ['Neutral 600', '#5B6B6A', 'Muted text'],
];
const swatchHtml = swatches.map(([n, h, use]) => {
  const onLight = contrast(h, '#FBF7F2'), onInk = contrast(h, '#0B3B3A');
  return `<li><span class="chip" style="background:${h}"></span><b>${n}</b><code>${h}</code><small>${use}</small>
  <small data-contrast>${onLight.toFixed(1)}:1 on off-white · ${onInk.toFixed(1)}:1 on teal 900</small></li>`;
}).join('');

const voiceRows = [
  ['Onboarding', 'ملفك الطبي بين يديك.', 'Votre dossier médical, entre vos mains.', 'Your health record, in your hands.'],
  ['Consent request', 'تطلب الدكتورة ليلى بن صالح (أمراض القلب) الاطلاع على تحاليلك ووصفاتك الطبية لمدة 90 يومًا. أنت من يختار ما تتم مشاركته.', 'Dr Leila Ben Salah (cardiologie) demande à consulter vos analyses et vos ordonnances pendant 90 jours. C\'est vous qui choisissez ce qui est partagé.', 'Dr Leila Ben Salah (cardiology) asks to see your lab results and prescriptions for 90 days. You choose what is shared.'],
  ['Payment confirmed', 'تم استلام الدفع: 60.000 دينار عبر D17. تم تأكيد استشارتك عن بعد يوم الثلاثاء على الساعة 10:30.', 'Paiement reçu : 60,000 TND via D17. Votre téléconsultation est confirmée mardi à 10 h 30.', 'Payment received: 60.000 TND via D17. Your video consultation is confirmed for Tuesday at 10:30.'],
  ['Connection lost', 'انقطع الاتصال. نعيد ربطك الآن، واستشارتك ما زالت مفتوحة. إذا بقيت جودة الفيديو ضعيفة، سننتقل إلى مكالمة صوتية.', 'Connexion perdue. Nous vous reconnectons : votre consultation reste ouverte. Si la vidéo reste instable, nous passerons en audio.', 'Connection lost. We\'re reconnecting you, and your consultation is still open. If the video stays poor, we\'ll switch to audio.'],
].map(([m, ar, fr, en]) => `<tr><td>${m}</td><td dir="rtl" lang="ar">${esc(ar)}</td><td lang="fr">${esc(fr)}</td><td>${esc(en)}</td></tr>`).join('');

const traits = [['Trustworthy', 'Precise, transparent, plain about data', 'Legalistic, vague'], ['Calm', 'Steady, reassuring through clarity', 'Cold or falsely cheerful'], ['Close', 'Direct and warm, in your language', 'Slangy or salesy']]
  .map(([t, is, not]) => `<li><b>${t}</b><span>Is: ${is}</span><span>Is not: ${not}</span></li>`).join('');

const rules = ['Say what happens, then why.', 'The patient decides: "you choose", never "we\'ve shared".', 'Plain words: "your record", not "DMP". "Encrypted on your phone", not "E2EE".', 'No fear, no hype. Never "revolutionary" or "AI-powered".', 'Short sentences, numbers in figures.', 'Arabic is written first, not translated last.', 'Money in Tunisian format: 60.000 TND · 60.000 دينار.']
  .map((r) => `<li>${esc(r)}</li>`).join('');

const donts = [
  ['Recolour the bubble coral', 'fill="#0E5E5A"', 'fill="#FF6B57"'],
  ['Remove the keyhole', '<g fill="#FBF7F2"><circle', '<g fill="#0E5E5A"><circle'],
  ['Stretch or squash', '<svg ', '<svg style="transform:scaleX(1.5)" '],
].map(([label, a, b]) => `<li><div class="dont">${logo('mark.svg').replace(a, b)}</div><span>${label}</span></li>`).join('');

const scale = Object.entries(tokens.size).reverse().map(([k, v]) => `<li style="font-size:${v}"><code>${k} · ${v}</code> Votre dossier · ملفك</li>`).join('');

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>E-Doctour brand guidelines</title>
<meta name="claude:search" content="Brand guidelines for a Tunisian telemedicine service: logo rules, colour palette with measured contrast, bilingual Arabic and Latin typography, tone of voice with sample copy in Arabic, French and English, and example app cards. A brand book or style guide page in teal and coral.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap">
<style>
${css}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:64px}
body{margin:0;background:var(--ed-color-bg);color:var(--ed-color-ink);font:16.5px/1.6 var(--ed-font-sans);overflow-x:clip}
[lang=ar],[dir=rtl]{font-family:var(--ed-font-arabic)}
h1,h2,h3{font-weight:600;line-height:1.1;margin:0}
.wrap{max-width:1240px;margin:0 auto;padding:0 20px}
.hero{background:#0B3B3A;color:#FBF7F2;padding:56px 0 48px}
.hero .lock{width:min(420px,100%)}
.hero h1{font-size:clamp(32px,5vw,52px);line-height:1.05;margin:28px 0 14px;max-width:18ch}
.hero p{max-width:60ch;color:#D7EEEB;margin:0}
.tags{display:flex;flex-wrap:wrap;gap:10px 28px;margin-top:28px;font-size:20px}
.tags span{border-top:3px solid #FF6B57;padding-top:6px}
nav{background:var(--ed-color-primary);display:flex;overflow-x:auto;padding:6px 12px;gap:4px}
nav a{flex:none;color:var(--ed-color-primaryInk);text-decoration:none;padding:10px 12px;border-radius:8px}
nav a:hover,nav a:focus-visible{background:var(--ed-color-primaryInk);color:var(--ed-color-primary);text-decoration:underline 3px var(--ed-color-accent);text-underline-offset:6px;outline:none}
@media(min-width:900px){nav{position:sticky;top:0;z-index:2}}
main section{padding:56px 0;border-bottom:1px solid var(--ed-color-border)}
main h2{font-size:clamp(28px,3.4vw,38px);margin-bottom:8px}
.lead{color:var(--ed-color-inkMuted);max-width:68ch;margin:0 0 28px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:16px;list-style:none;padding:0;margin:0}
.tile{border-radius:16px;padding:24px;display:grid;place-items:center;min-height:170px}
.tile svg{max-width:100%;height:auto}
.cap{font-size:14px;color:var(--ed-color-inkMuted);margin-top:8px}
.rules{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:24px;margin-top:32px}
.rules h3{font-size:19px;margin-bottom:8px}
.dont{background:#FBF7F2;border:2px solid var(--ed-color-error);border-radius:12px;padding:16px;display:grid;place-items:center;height:110px;overflow:hidden}
.dont svg{width:64px;height:64px}
.grid li>span{display:block;font-size:14px;margin-top:6px}
.sw li{background:var(--ed-color-surface);border:1px solid var(--ed-color-border);border-radius:14px;overflow:hidden;display:grid;gap:2px;padding-bottom:12px}
.sw li>*:not(.chip){padding:0 14px}
.chip{height:96px;display:block;margin-bottom:10px}
.sw small{color:var(--ed-color-inkMuted);font-size:13.5px}
.type{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:24px}
.spec{background:var(--ed-color-surface);border:1px solid var(--ed-color-border);border-radius:16px;padding:24px}
.spec .big{font-size:clamp(34px,5vw,52px);font-weight:600;line-height:1.15;margin:8px 0}
.scale{list-style:none;padding:0;margin:24px 0 0;display:grid;gap:6px}
.scale code{display:inline-block;width:9em;font-size:13px;color:var(--ed-color-inkMuted)}
.traits{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:16px;list-style:none;padding:0;margin:0 0 28px}
.traits li{background:var(--ed-color-primarySoft);border-radius:14px;padding:18px;display:grid;gap:4px}
.traits b{font-size:20px}.traits span{font-size:15px}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{border-bottom:1px solid var(--ed-color-border);padding:10px;text-align:start;vertical-align:top}
th{background:var(--ed-color-surfaceAlt)}
td[dir=rtl]{text-align:right}
.use{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:28px;align-items:start}
.phone{background:var(--ed-color-surface);border:1px solid var(--ed-color-border);border-radius:28px;padding:22px;max-width:380px;box-shadow:0 10px 30px #0b3b3a1f}
.phone header{display:flex;align-items:center;gap:10px;font-weight:600;margin-bottom:18px}
.phone header svg{width:30px;height:30px}
.mk{display:inline-flex}.mk>svg:last-child{display:none}
[data-theme=dark] .mk>svg:first-child{display:none}[data-theme=dark] .mk>svg:last-child{display:block}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .mk>svg:first-child{display:none}:root:not([data-theme=light]) .mk>svg:last-child{display:block}}
.who{display:flex;gap:12px;align-items:center;margin-bottom:12px}
.av{width:44px;height:44px;border-radius:50%;background:var(--ed-color-primarySoft);display:grid;place-items:center;font-weight:600;color:var(--ed-color-primary)}
.who small,.phone small{color:var(--ed-color-inkMuted);font-size:13.5px}
.opt{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid var(--ed-color-border)}
.opt i{width:40px;height:24px;border-radius:99px;background:var(--ed-color-primary);position:relative}
.opt i::after{content:"";position:absolute;inset-block:3px;inset-inline-end:3px;width:18px;border-radius:50%;background:var(--ed-color-primaryInk)}
.opt i.off{background:var(--ed-color-border)}.opt i.off::after{inset-inline-end:auto;inset-inline-start:3px}
.btns{display:flex;gap:10px;margin-top:18px}
.btn{flex:1;min-height:46px;border-radius:12px;border:0;font:600 16px var(--ed-font-sans);background:var(--ed-color-primary);color:var(--ed-color-primaryInk)}
.btn.ghost{background:transparent;color:var(--ed-color-ink);border:1.5px solid var(--ed-color-border)}
.rx{display:grid;grid-template-columns:minmax(0,1fr) 84px;gap:14px;align-items:start}
.qr{width:84px;height:84px;background:repeating-conic-gradient(var(--ed-color-ink) 0 25%,var(--ed-color-surface) 0 50%) 0 0/14px 14px;border-radius:6px}
.line{padding:10px 0;border-top:1px solid var(--ed-color-border)}
.ok{display:inline-block;background:var(--ed-color-primarySoft);color:var(--ed-color-primary);border-radius:99px;padding:2px 10px;font-size:13.5px;font-weight:600}
.note{font-size:13.5px;color:var(--ed-color-inkMuted);margin-top:12px}
ol.open li{margin:6px 0}
footer{padding:32px 0 56px;color:var(--ed-color-inkMuted);font-size:14px}
@media (prefers-reduced-motion:no-preference){nav a{transition:background .15s}}
</style></head>
<body>
<header class="hero"><div class="wrap">
<div class="lock">${onDark(logo('lockup-ltr.svg'))}</div>
<h1>The conversation holds the key.</h1>
<p>Every consultation on E-Doctour is opened by the patient's own key. The mark is a speech bubble with a keyhole. The palette pairs a calm teal for care with one coral signal for the patient's "yes". The type treats Arabic and Latin as equals.</p>
<div class="tags"><span lang="ar" dir="rtl">ملفك. مفاتيحك.</span><span lang="fr">Votre dossier. Vos clés.</span><span>Your record. Your keys.</span></div>
</div></header>
<nav aria-label="Sections"><a href="#logo">Logo</a><a href="#colour">Colour</a><a href="#type">Typography</a><a href="#voice">Voice</a><a href="#use">In use</a><a href="#open">Open items</a></nav>
<main class="wrap">
<section id="logo"><h2>Logo</h2>
<p class="lead">A speech bubble for the consultation, a keyhole for a record only the patient can open, and a coral dot for "online now". The keyhole must stay visible at every size. Below 24 px, use the favicon form. On dark grounds, use the on-dark mark (off-white bubble).</p>
<ul class="grid">
<li><div class="tile" style="background:#FBF7F2;border:1px solid #C9DAD7">${logo('lockup-ltr.svg')}</div><div class="cap">Primary lockup, left to right</div></li>
<li><div class="tile" style="background:#FBF7F2;border:1px solid #C9DAD7">${logo('lockup-rtl.svg')}</div><div class="cap">Arabic lockup: the mark sits on the right and is never mirrored</div></li>
<li><div class="tile" style="background:#0B3B3A;border:1px solid #2A6662">${onDark(logo('lockup-ltr.svg'))}</div><div class="cap">On teal 900: off-white bubble, teal keyhole</div></li>
<li><div class="tile" style="background:#D7EEEB"><div style="width:140px">${logo('app-icon.svg')}</div></div><div class="cap">App icon</div></li>
<li><div class="tile" style="background:#FBF7F2;border:1px solid #C9DAD7;color:#0B3B3A"><div style="width:96px">${logo('mark-mono.svg')}</div></div><div class="cap">One colour (currentColor) for stamps, fax and print</div></li>
<li><div class="tile" style="background:#FBF7F2;border:1px solid #C9DAD7;gap:12px;grid-auto-flow:column"><div style="width:48px">${logo('favicon.svg')}</div><div style="width:32px">${logo('favicon.svg')}</div><div style="width:16px">${logo('favicon.svg')}</div></div><div class="cap">Favicon at 48, 32 and 16 px</div></li>
</ul>
<div class="rules">
<div><h3>Clear space &amp; size</h3><p>Keep clear space equal to the keyhole's height on every side. Minimum size: 24 px for the mark, 96 px wide for the lockup.</p></div>
<div><h3>Don't</h3><ul class="grid">${donts}</ul></div>
</div></section>

<section id="colour"><h2>Colour</h2>
<p class="lead">Teal carries the care, off-white the calm, and one coral signal marks what needs the patient. Coral is never used for body text. Contrast ratios below are measured with the WCAG 2 formula.</p>
<ul class="grid sw">${swatchHtml}</ul>
<p class="note">Interface tokens (light and dark) live in <code>brand/tokens/tokens.json</code>. Every text pairing passes AA (4.5:1) in both themes.</p>
</section>

<section id="type"><h2>Typography</h2>
<p class="lead">IBM Plex Sans and IBM Plex Sans Arabic were designed together, so a Darija–French sentence keeps one rhythm. Both are under the SIL Open Font License. Use weights 400, 500 and 600.</p>
<div class="type">
<div class="spec" dir="rtl" lang="ar"><small>IBM Plex Sans Arabic · 600 / 400</small><p class="big">ملفك الطبي بين يديك</p><p>طبيب من القطاع العام أو الخاص، ملفك يتبعك أينما ذهبت، ولا يُفتح إلا بإذنك.</p></div>
<div class="spec"><small>IBM Plex Sans · 600 / 400</small><p class="big">Votre dossier, vos clés</p><p>Public hospital or private practice, your history follows you, and it opens only with your permission.</p></div>
</div>
<ul class="scale">${scale}</ul>
</section>

<section id="voice"><h2>Voice</h2>
<p class="lead">Calm, plain and respectful. Say what happens, then why. The patient decides.</p>
<ul class="traits">${traits}</ul>
<ul>${rules}</ul>
<h3 style="margin:28px 0 12px">Sample copy</h3>
<div class="scroll"><table><thead><tr><th>Moment</th><th>العربية</th><th>Français</th><th>English</th></tr></thead><tbody>${voiceRows}</tbody></table></div>
<p class="note">The doctor's name is sample copy. French and Arabic need a native editor's review before launch.</p>
</section>

<section id="use"><h2>In use</h2>
<p class="lead">Two moments from the app, in the brand: a consent request and a signed e-prescription.</p>
<div class="use">
<div class="phone"><header>${themedMark()} E-Doctour</header>
<div class="who"><span class="av">LB</span><div><b>Dr Leila Ben Salah</b><br><small>Cardiology · Clinique Les Oliviers · private</small></div></div>
<p>Asks to see your record for <b>90 days</b>. You choose what is shared.</p>
<div class="opt"><span>Lab results</span><i></i></div>
<div class="opt"><span>Prescriptions</span><i></i></div>
<div class="opt"><span>Clinical notes</span><i></i></div>
<div class="opt"><span>Mental health</span><i class="off"></i></div>
<div class="btns"><button class="btn ghost" type="button">Decline</button><button class="btn" type="button">Approve</button></div>
<p class="note">Encrypted on your phone. You can withdraw access at any time.</p></div>
<div class="phone"><header>${themedMark()} E-Prescription</header>
<div class="rx"><div><b>Dr Leila Ben Salah</b><br><small>CNOM 12345 · 14 Dec 2026</small><br><span class="ok">Signed · TunTrust</span></div><div class="qr" role="img" aria-label="Verification QR code (illustration)"></div></div>
<div class="line"><b>Bisoprolol 5 mg</b><br><small>1 tablet each morning · 30 days</small></div>
<div class="line"><b>Atorvastatin 20 mg</b><br><small>1 tablet each evening · 30 days</small></div>
<p class="note">The pharmacist scans the code to check it is genuine and not yet dispensed.</p></div>
</div>
<p class="note">Names, numbers and medicines on these cards are sample content.</p>
</section>

<section id="open"><h2>Open items</h2>
<ol class="open"><li>Confirm the Arabic spelling of the name: <span lang="ar">إي-دكتور</span>.</li><li>Trademark search at INNORPI and in classes 9, 42 and 44. No availability is claimed.</li><li>Native-speaker review of the Darija voice prompts and the French and Arabic copy.</li></ol>
</section>
</main>
<footer class="wrap">Source files: <code>brand/</code> (BRAND.md, logo/, tokens/). Generated by <code>brand/guidelines/build.mjs</code>.</footer>
</body></html>
`;
writeFileSync(root + 'guidelines/index.html', html);
