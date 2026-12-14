// End-to-end journey: patient, doctor and pharmacist in three browser contexts against the real API and web app.
// Run with `npm run e2e` from platform/ (builds the web app, then starts both servers through scripts/dev-e2e.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const platform = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const WEB = 'http://localhost:3100';
const API = `${WEB}/api`; // the API runs inside the web app, as on Vercel
let servers, browser;
// Set E2E_SHOTS=<dir> to save a screenshot of each key screen for review.
const shot = (page, name) => (process.env.E2E_SHOTS ? page.screenshot({ path: join(process.env.E2E_SHOTS, `${name}.png`), fullPage: true }) : null);

async function waitFor(url, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timeout waiting for ${url}`);
}

before(async () => {
  for (const url of [WEB, `${API}/directory`]) {
    if (await fetch(url).then(() => true, () => false)) throw new Error(`${url} is already in use: stop the other server first`);
  }
  servers = spawn('node', ['scripts/dev-e2e.mjs'], { cwd: platform, stdio: 'ignore' });
  await Promise.all([waitFor(`${API}/directory`), waitFor(WEB)]);
  browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
});
after(async () => {
  await browser?.close();
  servers?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
});

const FR = [{ name: 'edoctour_lang', value: 'fr', url: WEB }];
async function context(opts = {}, lang) {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'], ...opts });
  if (lang === 'fr') await ctx.addCookies(FR);
  return ctx;
}
/** Requests the simulated SMS code and types it, in either language. */
async function otp(page) {
  await page.click('button:has-text("أرسل لي رمزًا"), button:has-text("Recevoir un code")');
  const code = (await page.textContent('[data-testid=dev-code]')).trim();
  await page.fill('input[name=code]', code);
}
const noSideScroll = async (page, w, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= w, `${what} must not scroll sideways at ${w} px`);

test('doctor signs up; patient books, pays, consults by video, shares; pharmacy dispenses once', { timeout: 240_000 }, async () => {
  // 1. A doctor registers their own practice (French UI); their calendar opens for 14 days.
  const doctor = await (await context({}, 'fr')).newPage();
  await doctor.goto(`${WEB}/signup?role=practitioner`);
  assert.equal(await doctor.getAttribute('html', 'dir'), 'ltr');
  await doctor.fill('input[name=name]', 'Dr Sami Testeur');
  await doctor.selectOption('select[name=specialty]', 'cardiology');
  await doctor.selectOption('select[name=governorate]', 'Sfax');
  await doctor.fill('input[name=orgName]', 'Cabinet Testeur');
  await doctor.fill('input[name=cnom]', '123456');
  await doctor.fill('input[name=fee]', '60');
  await doctor.fill('input[name=phone]', '+21650007001');
  await otp(doctor);
  await doctor.click('button:has-text("Créer mon compte")');
  await doctor.waitForURL('**/doctor');

  // 2. A patient signs up in Arabic (the default) on a phone, and adds a note to their record.
  const patient = await (await context({ viewport: { width: 390, height: 844 } })).newPage();
  await patient.goto(`${WEB}/signup`);
  assert.equal(await patient.getAttribute('html', 'dir'), 'rtl');
  assert.equal(await patient.getAttribute('html', 'lang'), 'ar');
  await patient.fill('input[name=name]', 'Amira Sample');
  await patient.fill('input[name=phone]', '+21620007001');
  await otp(patient);
  await patient.click('button:has-text("أنشئ ملفي")');
  await patient.waitForURL('**/record?welcome=1');
  await patient.selectOption('select[name=kind]', 'note');
  await patient.fill('textarea[name=text]', 'ضيق في الصدر عند صعود الدرج منذ نوفمبر.');
  await patient.click('button:has-text("أضف إلى ملفي")');
  await patient.waitForSelector('[data-testid=entry]');
  await noSideScroll(patient, 390, 'record page');
  await shot(patient, 'record-ar');

  // 3. Finds the new doctor in the directory, picks a time and pays with Flouci on the simulated checkout.
  await patient.goto(`${WEB}/directory`);
  await patient.selectOption('select[name=specialty]', 'cardiology');
  await patient.fill('input[name=q]', 'Testeur');
  await patient.click('[data-testid=directory] >> text=Dr Sami Testeur');
  await patient.waitForURL('**/doctors/**');
  await noSideScroll(patient, 390, 'doctor page');
  await patient.click('[data-testid=times] button >> nth=0');
  await patient.click('[data-testid=hold]');
  await patient.click('button.pay-option:has-text("Flouci")');
  await patient.waitForURL('**/pay/sim/FLOUCI/**');
  await patient.click('button:has-text("أوافق على الدفع")');
  await patient.waitForSelector('[data-testid=booking-status] >> text=تم تأكيد الموعد');

  // 4. The doctor sees the booking and asks to see the record.
  await doctor.reload();
  const row = doctor.locator('[data-testid=patient-row]', { hasText: 'Amira Sample' });
  await row.locator('text=Demander l’accès').click();
  await row.locator('text=En attente du patient').waitFor();

  // 5. The patient approves (the coral "yes").
  await patient.goto(`${WEB}/consent`);
  await patient.waitForSelector('[data-testid=consent-request]');
  assert.match(await patient.textContent('[data-testid=consent-request]'), /Dr Sami Testeur/);
  await shot(patient, 'consent-ar');
  await patient.click('button:has-text("شارك ما اخترته")');
  await patient.waitForSelector('[data-testid=consent-done]');

  // 6. Video consultation: the patient waits in the room, the doctor starts it; they connect and chat (sealed).
  await patient.goto(`${WEB}/appointments`);
  await patient.click('[data-testid=appointment] >> a[href^="/consult/"]');
  await patient.waitForSelector('[data-testid=room]');
  await doctor.reload();
  await row.locator('a[href^="/consult/"]').click();
  await doctor.waitForSelector('[data-testid=room][data-conn=connected]', { timeout: 30_000 });
  await patient.waitForSelector('[data-testid=room][data-conn=connected]', { timeout: 30_000 });
  await patient.fill('input[name=chat]', 'مرحبا دكتور');
  await patient.press('input[name=chat]', 'Enter');
  await doctor.waitForSelector('[data-testid=msg] >> text=مرحبا دكتور');
  await shot(doctor, 'consult-fr');
  doctor.once('dialog', (d) => d.accept());
  await doctor.click('[data-testid=hang-up]');
  await doctor.waitForURL('**/doctor/patients/**');
  await patient.waitForSelector('[data-testid=room][data-conn=ended]');

  // 7. The doctor reads the shared record (decrypted in the browser) and signs a prescription.
  await doctor.waitForSelector('text=ضيق في الصدر عند صعود الدرج منذ نوفمبر.');
  await doctor.selectOption('select[name=dci]', 'Bisoprolol');
  await doctor.fill('input[name=dosage]', '1 comprimé le matin');
  await doctor.click('button:has-text("Signer l’ordonnance")');
  const qrText = (await doctor.inputValue('[data-testid=qr-text]')).trim();
  assert.match(qrText, /^edrx:1:rx_/);
  await shot(doctor, 'doctor-patient-fr');

  // 8. A pharmacist checks the code in two tabs and dispenses in one: the other is refused.
  const pctx = await context({}, 'fr');
  const pharm = await pctx.newPage();
  await pharm.goto(`${WEB}/signup?role=pharmacist`);
  await pharm.fill('input[name=name]', 'Ph. Sample');
  await pharm.fill('input[name=phone]', '+21620007099');
  await otp(pharm);
  await pharm.click('button:has-text("Créer mon compte")');
  await pharm.waitForURL('**/pharmacy');
  const pharm2 = await pctx.newPage();
  await pharm2.goto(`${WEB}/pharmacy`);
  for (const p of [pharm, pharm2]) {
    await p.fill('textarea[name=qr]', qrText);
    await p.click('button:has-text("Vérifier")');
    await p.waitForSelector('[data-testid=rx-status] >> text=Ordonnance valide');
    assert.match(await p.textContent('[data-testid=rx-lines]'), /Bisoprolol/);
  }
  await pharm.click('button:has-text("Enregistrer la délivrance")');
  await pharm.waitForSelector('[data-testid=rx-status] >> text=Délivrée');
  await pharm2.click('button:has-text("Enregistrer la délivrance")');
  await pharm2.waitForSelector('[data-testid=rx-status] >> text=Déjà délivrée');
  await shot(pharm2, 'pharmacy-fr');

  // 9. The patient holds the code in their own encrypted record, and sees every access in the log.
  await patient.goto(`${WEB}/record`);
  await patient.click('text=أظهر الرمز للصيدلية');
  await patient.waitForSelector('[data-testid=rx-code]');
  assert.equal((await patient.inputValue('[data-testid=rx-code]')).trim(), qrText);
  await patient.goto(`${WEB}/access-log`);
  await patient.waitForSelector('[data-testid=access-row] >> text=Dr Sami Testeur');
  const log = await patient.textContent('[data-testid=access-log]');
  assert.match(log, /بدأ استشارة بالفيديو معك/);
  assert.match(log, /اطّلع على/);
  await shot(patient, 'access-log-ar');
});
