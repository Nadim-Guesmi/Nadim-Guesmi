import type { Db } from '../db';
import { registerModule } from '../server';
import { requireUser } from '../auth';
import { HttpError, id, type Clock } from '../util';
import { confirmBooking, getAppointment, releaseExpiredHolds } from '../booking';
import { postJournal } from '../ledger';
import type { ProviderId } from './provider';
import { SimulatedD17Provider, SimulatedFlouciProvider, type SimulatedProvider } from './simulated';

declare module 'fastify' {
  interface FastifyInstance { payProviders: Record<ProviderId, SimulatedProvider> }
}

type Intent = { intent_id: string; appointment_id: string; provider: ProviderId; provider_ref: string; amount_millimes: number; status: string; patient_id: string };

async function loadIntent(db: Db, where: string, v: string) {
  return (await db.query<Intent>(
    `SELECT i.*, a.patient_id FROM payment_intent i JOIN appointment a ON a.appointment_id=i.appointment_id WHERE ${where}=$1`, [v])).rows[0];
}

registerModule((app, db, clock: Clock) => {
  const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3100';
  const providers = { D17: new SimulatedD17Provider(webOrigin), FLOUCI: new SimulatedFlouciProvider(webOrigin) };
  app.decorate('payProviders', providers);

  /** Idempotent: records the money, then confirms the booking or refunds if the hold was lost. */
  async function onSuccess(intent: Intent): Promise<string> {
    if (intent.status === 'succeeded' || intent.status === 'refunded') return intent.status;
    const now = clock();
    await postJournal(db, { ref: `pay:${intent.intent_id}`, lines: [
      { account: `provider_clearing:${intent.provider}`, debit: intent.amount_millimes },
      { account: `patient_prepaid:${intent.patient_id}`, credit: intent.amount_millimes },
    ] });
    await releaseExpiredHolds(db, now);
    if (await confirmBooking(db, intent.appointment_id, now)) {
      await db.query("UPDATE payment_intent SET status='succeeded' WHERE intent_id=$1", [intent.intent_id]);
      return 'succeeded';
    }
    await providers[intent.provider].refund(intent.provider_ref, intent.amount_millimes);
    await postJournal(db, { ref: `refund:${intent.intent_id}`, lines: [
      { account: `patient_prepaid:${intent.patient_id}`, debit: intent.amount_millimes },
      { account: `refunds_payable:${intent.patient_id}`, credit: intent.amount_millimes },
    ] });
    await db.query("UPDATE payment_intent SET status='refunded' WHERE intent_id=$1", [intent.intent_id]);
    return 'refunded';
  }

  app.post<{ Body: { appointmentId: string; provider: ProviderId } }>('/payments/intents', async (req) => {
    const u = requireUser(req, 'patient');
    const provider = providers[req.body?.provider];
    if (!provider) throw new HttpError(400, 'unknown_provider');
    await releaseExpiredHolds(db, clock());
    const a = await getAppointment(db, req.body.appointmentId);
    if (!a || a.patientId !== u.patientId) throw new HttpError(404, 'not_found');
    if (a.status !== 'held' || a.feeMillimes <= 0) throw new HttpError(409, 'not_payable');
    const intentId = id('pi');
    // Description carries no clinical information (spec §8.3).
    const p = await provider.createPayment({ intentId, amountMillimes: a.feeMillimes, description: `Consultation E-Doctour ${intentId.slice(-6)}`, successUrl: '', failUrl: '' });
    await db.query("INSERT INTO payment_intent VALUES ($1,$2,$3,$4,$5,'pending',$6)", [intentId, a.appointmentId, provider.id, p.providerRef, a.feeMillimes, clock()]);
    return { intentId, providerRef: p.providerRef, redirectUrl: p.redirectUrl, amountMillimes: a.feeMillimes, provider: provider.id, simulated: provider.simulated };
  });

  app.post<{ Params: { id: string } }>('/payments/intents/:id/verify', async (req) => {
    const u = requireUser(req, 'patient');
    const intent = await loadIntent(db, 'i.intent_id', req.params.id);
    if (!intent || intent.patient_id !== u.patientId) throw new HttpError(404, 'not_found');
    const s = await providers[intent.provider].verifyPayment(intent.provider_ref);
    if (s === 'SUCCESS') return { status: await onSuccess(intent) };
    if (s === 'FAILED' && intent.status === 'pending') await db.query("UPDATE payment_intent SET status='failed' WHERE intent_id=$1", [intent.intent_id]);
    return { status: s === 'FAILED' ? 'failed' : intent.status };
  });

  app.post<{ Params: { provider: ProviderId } }>('/payments/webhooks/:provider', async (req) => {
    const provider = providers[req.params.provider];
    if (!provider) throw new HttpError(404, 'unknown_provider');
    let ev;
    try { ev = provider.parseWebhook(req.headers, req.body); } catch { throw new HttpError(401, 'bad_signature'); }
    const fresh = (await db.query('INSERT INTO webhook_event VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1', [provider.id, ev.ref, ev.event])).rows.length;
    const intent = await loadIntent(db, 'i.provider_ref', ev.ref);
    if (!intent) throw new HttpError(404, 'unknown_ref');
    if (!fresh) return { ok: true, duplicate: true };
    // Never trust the webhook alone: confirm with the provider (spec §8.4).
    if (ev.event === 'payment.succeeded' && (await provider.verifyPayment(ev.ref)) === 'SUCCESS') await onSuccess(intent);
    return { ok: true };
  });

  /** SIMULATED checkout only: the page at /pay/sim/... calls this when the patient taps Approve or Decline. */
  app.post<{ Params: { provider: ProviderId; ref: string }; Body: { approve: boolean } }>('/payments/sim/:provider/:ref', async (req) => {
    requireUser(req, 'patient');
    const provider = providers[req.params.provider];
    if (!provider) throw new HttpError(404, 'unknown_provider');
    if (req.body?.approve) provider.approve(req.params.ref); else provider.fail(req.params.ref);
    return { ok: true, simulated: true };
  });
});
