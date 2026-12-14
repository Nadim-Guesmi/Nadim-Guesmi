/** Payment provider adapter (spec §8.3). Real D17 / Flouci adapters implement the same interface. */
export type ProviderId = 'D17' | 'FLOUCI';
export type ProviderStatus = 'PENDING' | 'SUCCESS' | 'FAILED';
export type CreatePayment = { intentId: string; amountMillimes: number; description: string; successUrl: string; failUrl: string };
export type WebhookEvent = { event: 'payment.succeeded' | 'payment.failed'; ref: string };

export interface PaymentProvider {
  readonly id: ProviderId;
  readonly simulated: boolean;
  createPayment(req: CreatePayment): Promise<{ providerRef: string; redirectUrl: string }>;
  verifyPayment(providerRef: string): Promise<ProviderStatus>;
  /** Idempotent by `idemKey`: retrying the same refund never pays out twice. */
  refund(providerRef: string, amountMillimes: number, idemKey: string): Promise<{ ok: boolean }>;
  /** Must verify the provider's signature; throws on an invalid one. */
  parseWebhook(headers: Record<string, string | string[] | undefined>, body: unknown): WebhookEvent;
}
