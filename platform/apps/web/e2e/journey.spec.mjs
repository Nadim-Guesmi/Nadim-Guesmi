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
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  servers?.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 500));
});

async function otp(page) {
  await page.click('button:has-text("Send me a code")');
  const code = (await page.textContent('[data-testid=dev-code]')).trim();
  await page.fill('input[name=code]', code);
}

test('patient books and pays, shares with a doctor, gets a prescription a pharmacy can dispense once', { timeout: 180_000 }, async () => {
  // 1. Patient signs up (keys generated in the browser) and writes a patient-reported note.
  const patient = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await patient.goto(`${WEB}/signup`);
  await patient.fill('input[name=name]', 'Amira Sample');
  await patient.fill('input[name=phone]', '+21620007001');
  await otp(patient);
  await patient.click('button:has-text("Create my record")');
  await patient.waitForURL('**/directory');
  await patient.goto(`${WEB}/record`);
  await patient.fill('textarea[name=text]', 'Chest tightness when climbing stairs since November.');
  await patient.click('button:has-text("Add to my record")');
  await patient.waitForSelector('[data-testid=entry]');
  assert.equal(await patient.evaluate(() => document.documentElement.scrollWidth), 390, 'record page must not scroll sideways at 390 px');

  // 2. Books a private cardiologist with Flouci and approves on the simulated checkout.
  await patient.goto(`${WEB}/directory`);
  await patient.selectOption('select[name=sector]', 'private');
  await patient.selectOption('select[name=specialty]', 'cardiology');
  await patient.click('[data-testid=doc-prc_benSalah] >> text=Book');
  await patient.click('text=Hold this slot');
  await patient.click('text=Pay with Flouci');
  await patient.waitForURL('**/pay/sim/FLOUCI/**');
  await patient.click('text=Approve payment');
  await patient.waitForSelector('[data-testid=booking-status] >> text=Confirmed');

  // 3. The doctor signs in (second context) and asks for LAB + MED + NOTE.
  const doctor = await (await browser.newContext()).newPage();
  await doctor.goto(`${WEB}/login?as=practitioner`);
  await doctor.fill('input[name=phone]', '+21650000001');
  await otp(doctor);
  await doctor.click('button:has-text("Sign in")');
  await doctor.waitForURL('**/doctor');
  const row = doctor.locator('[data-testid=patient-row]', { hasText: 'Amira Sample' });
  await row.locator('text=Request access').click();
  await row.locator('text=Waiting for the patient').waitFor();

  // 4. The patient approves.
  await patient.goto(`${WEB}/consent`);
  await patient.waitForSelector('[data-testid=consent-request]');
  assert.match(await patient.textContent('[data-testid=consent-request]'), /Dr Leila Ben Salah asks to see/);
  await shot(patient, 'consent');
  await patient.click('button:has-text("Share these")');
  await patient.waitForSelector('[data-testid=consent-done]');

  // 5. The doctor opens the record (decrypted in the browser) and issues a prescription.
  await doctor.reload();
  await row.locator('text=Open record').click();
  await doctor.waitForSelector('text=Chest tightness when climbing stairs since November.');
  await doctor.selectOption('select[name=dci]', 'Bisoprolol');
  await doctor.fill('input[name=dosage]', '1 tablet each morning');
  await doctor.click('button:has-text("Sign prescription")');
  const qrText = (await doctor.inputValue('[data-testid=qr-text]')).trim();
  assert.match(qrText, /^edrx:1:rx_/);
  await shot(doctor, 'doctor-patient');

  // 6. The pharmacist checks the code in two tabs, dispenses in one: the other sees "Already dispensed".
  const pctx = await browser.newContext();
  const pharm = await pctx.newPage();
  await pharm.goto(`${WEB}/signup?role=pharmacist`);
  await pharm.fill('input[name=name]', 'Ph. Sample');
  await pharm.fill('input[name=phone]', '+21620007099');
  await otp(pharm);
  await pharm.click('button:has-text("Create my record")');
  await pharm.waitForURL('**/pharmacy');
  const pharm2 = await pctx.newPage();
  await pharm2.goto(`${WEB}/pharmacy`);
  for (const p of [pharm, pharm2]) {
    await p.fill('textarea[name=qr]', qrText);
    await p.click('button:has-text("Check")');
    await p.waitForSelector('[data-testid=rx-status] >> text=Valid');
    assert.match(await p.textContent('[data-testid=rx-lines]'), /Bisoprolol/);
  }
  await pharm.click('button:has-text("Dispense")');
  await pharm.waitForSelector('[data-testid=rx-status] >> text=Dispensed');
  await pharm2.click('button:has-text("Dispense")');
  await pharm2.waitForSelector('[data-testid=rx-status] >> text=Already dispensed');
  await shot(pharm2, 'pharmacy');

  // The patient holds the prescription code in their own (encrypted) record, so it can be dispensed after the visit.
  await patient.goto(`${WEB}/record`);
  await patient.click('text=Show the code for the pharmacy');
  await patient.waitForSelector('[data-testid=rx-code]');
  assert.equal((await patient.inputValue('[data-testid=rx-code]')).trim(), qrText);

  // 7. The patient's access log shows the doctor's read.
  await patient.goto(`${WEB}/access-log`);
  await patient.waitForSelector('[data-testid=access-row] >> text=Dr Leila Ben Salah opened');
  await shot(patient, 'access-log');
});
