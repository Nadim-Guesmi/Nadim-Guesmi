import type { Db } from '../db';
import { registerModule } from '../server';
import { requireUser } from '../auth';
import { HttpError, id, type Clock } from '../util';
import { confirmBooking, getAppointment, releaseExpiredHolds } from '../booking';
import { postJournal } from '../ledger';
import type { ProviderId } from './provider';
import { SimulatedD17Provider, SimulatedFlouciProvider, type SimulatedProvider } from './simulated';

declare module 'fastify' {
  interface FastifyInstance {
    payProviders: Record<ProviderId, SimulatedProvider>;
    /** Cancels a paid, confirmed booking and refunds it in full (spec §8.7: patient cancels ≥ 24 h before). */
    cancelPaidBooking(appointmentId: string): Promise<void>;
  }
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

  /**
   * Settles a provider-confirmed payment exactly once. The intent row is locked for the whole decision, so a
   * redirect-verify and a webhook (or two verify calls) cannot both decide: the second sees the first's outcome.
   * Either the booking is confirmed, or (hold lost) the money is refunded with an idempotency key.
   */
  async function settle(intentId: string): Promise<string> {
    return db.tx(async (t) => {
      const intent = (await t.query<Intent>(
        `SELECT i.*, a.patient_id FROM payment_intent i JOIN appointment a ON a.appointment_id=i.appointment_id WHERE i.intent_id=$1 FOR UPDATE OF i`, [intentId])).rows[0];
      if (!intent) throw new HttpError(404, 'not_found');
      if (intent.status === 'succeeded' || intent.status === 'refunded') return intent.status;
      const now = clock();
      await postJournal(t, { ref: `pay:${intent.intent_id}`, lines: [
        { account: `provider_clearing:${intent.provider}`, debit: intent.amount_millimes },
        { account: `patient_prepaid:${intent.patient_id}`, credit: intent.amount_millimes },
      ] });
      await releaseExpiredHolds(t, now);
      if (await confirmBooking(t, intent.appointment_id, now)) {
        await t.query("UPDATE payment_intent SET status='succeeded' WHERE intent_id=$1", [intent.intent_id]);
        return 'succeeded';
      }
      await providers[intent.provider].refund(intent.provider_ref, intent.amount_millimes, `refund:${intent.intent_id}`);
      await postJournal(t, { ref: `refund:${intent.intent_id}`, lines: [
        { account: `patient_prepaid:${intent.patient_id}`, debit: intent.amount_millimes },
        { account: `refunds_payable:${intent.patient_id}`, credit: intent.amount_millimes },
      ] });
      await t.query("UPDATE payment_intent SET status='refunded' WHERE intent_id=$1", [intent.intent_id]);
      return 'refunded';
    });
  }

  app.decorate('cancelPaidBooking', async (appointmentId: string) => {
    await db.tx(async (t) => {
      const intent = (await t.query<Intent>(
        `SELECT i.*, a.patient_id FROM payment_intent i JOIN appointment a ON a.appointment_id=i.appointment_id
         WHERE i.appointment_id=$1 AND i.status='succeeded' FOR UPDATE OF i`, [appointmentId])).rows[0];
      if (intent) {
        await providers[intent.provider].refund(intent.provider_ref, intent.amount_millimes, `cancel:${intent.intent_id}`);
        await postJournal(t, { ref: `cancel:${intent.intent_id}`, lines: [
          { account: `patient_prepaid:${intent.patient_id}`, debit: intent.amount_millimes },
          { account: `refunds_payable:${intent.patient_id}`, credit: intent.amount_millimes },
        ] });
        await t.query("UPDATE payment_intent SET status='refunded' WHERE intent_id=$1", [intent.intent_id]);
      }
      await t.query("UPDATE appointment SET status='cancelled' WHERE appointment_id=$1", [appointmentId]);
      await t.query("UPDATE slot SET status='open', held_by=NULL, hold_expires_at=NULL WHERE held_by=$1", [appointmentId]);
    });
  });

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
    if (s === 'SUCCESS') return { status: await settle(intent.intent_id) };
    if (s === 'FAILED' && intent.status === 'pending') await db.query("UPDATE payment_intent SET status='failed' WHERE intent_id=$1", [intent.intent_id]);
    return { status: s === 'FAILED' ? 'failed' : intent.status };
  });

  app.post<{ Params: { provider: ProviderId } }>('/payments/webhooks/:provider', async (req) => {
    const provider = providers[req.params.provider];
    if (!provider) throw new HttpError(404, 'unknown_provider');
    let ev;
    try { ev = provider.parseWebhook(req.headers, req.body); } catch { throw new HttpError(401, 'bad_signature'); }
    const intent = await loadIntent(db, 'i.provider_ref', ev.ref);
    if (!intent) throw new HttpError(404, 'unknown_ref');
    // Never trust the webhook alone: confirm with the provider (spec §8.4). Settling is idempotent, so a
    // retried or duplicate delivery is harmless; the event is recorded only once it has been acted on.
    if (ev.event !== 'payment.succeeded' || (await provider.verifyPayment(ev.ref)) !== 'SUCCESS') return { ok: true, settled: false };
    await settle(intent.intent_id);
    const fresh = (await db.query('INSERT INTO webhook_event VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1', [provider.id, ev.ref, ev.event])).rows.length;
    return { ok: true, settled: true, duplicate: !fresh };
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
