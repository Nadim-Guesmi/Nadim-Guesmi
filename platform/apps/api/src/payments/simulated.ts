import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { canonicalJson } from '@edoctour/crypto';
import type { CreatePayment, PaymentProvider, ProviderId, ProviderStatus, WebhookEvent } from './provider';

/** Dev-only webhook secrets for the simulated providers. Real secrets come from the environment. */
export const SIM_SECRETS: Record<ProviderId, string> = {
  D17: process.env.SIM_D17_SECRET ?? 'dev-sim-d17-secret',
  FLOUCI: process.env.SIM_FLOUCI_SECRET ?? 'dev-sim-flouci-secret',
};

/**
 * SIMULATED provider: no money moves. It mimics the redirect → approve → verify flow so the
 * rest of the platform can be built and tested before merchant contracts with D17 / Flouci exist.
 */
export class SimulatedProvider implements PaymentProvider {
  readonly simulated = true;
  private payments = new Map<string, { amount: number; status: ProviderStatus }>();
  readonly refunds = new Map<string, number>();
  private refundKeys = new Set<string>();
  constructor(readonly id: ProviderId, private webOrigin: string) {}

  async createPayment(req: CreatePayment) {
    const providerRef = `${this.id.toLowerCase()}_${randomBytes(8).toString('hex')}`;
    this.payments.set(providerRef, { amount: req.amountMillimes, status: 'PENDING' });
    return { providerRef, redirectUrl: `${this.webOrigin}/pay/sim/${this.id}/${providerRef}?intent=${req.intentId}` };
  }
  async verifyPayment(ref: string) { return this.payments.get(ref)?.status ?? 'FAILED'; }
  async refund(ref: string, amount: number, idemKey: string) {
    if (this.refundKeys.has(idemKey)) return { ok: true };
    this.refundKeys.add(idemKey);
    this.refunds.set(ref, (this.refunds.get(ref) ?? 0) + amount);
    return { ok: true };
  }
  parseWebhook(headers: Record<string, string | string[] | undefined>, body: unknown): WebhookEvent {
    const expected = createHmac('sha256', SIM_SECRETS[this.id]).update(canonicalJson(body)).digest();
    const given = Buffer.from(String(headers['x-sim-signature'] ?? ''), 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new Error('bad webhook signature');
    const b = body as WebhookEvent;
    if (!['payment.succeeded', 'payment.failed'].includes(b?.event) || !b.ref) throw new Error('bad webhook body');
    return { event: b.event, ref: b.ref };
  }
  // Test / simulated-checkout hooks:
  approve(ref: string) { const p = this.payments.get(ref); if (p) p.status = 'SUCCESS'; }
  fail(ref: string) { const p = this.payments.get(ref); if (p) p.status = 'FAILED'; }
  signWebhook(body: WebhookEvent) { return createHmac('sha256', SIM_SECRETS[this.id]).update(canonicalJson(body)).digest('hex'); }
}

export class SimulatedD17Provider extends SimulatedProvider { constructor(o: string) { super('D17', o); } }
export class SimulatedFlouciProvider extends SimulatedProvider { constructor(o: string) { super('FLOUCI', o); } }
