import type {
  PaymentProviderName,
  PaymentStatus,
  UsdtNetwork,
} from "@/db/schema";

export type { PaymentProviderName, PaymentStatus, UsdtNetwork };

export interface CreatePaymentInput {
  orderId: string;
  orderNumber: string;
  amountCents: number;
  token?: string;
  network: UsdtNetwork;
  nowpaymentsCurrency?: string;
  customerEmail: string;
  description: string;
  ipnCallbackUrl: string;
}

export interface CreatePaymentResult {
  provider: PaymentProviderName;
  providerPaymentId: string;
  payAddress: string;
  payAmount: string;
  expiresAt: Date;
}

export interface WebhookEvent {
  provider: PaymentProviderName;
  orderId?: string;
  providerPaymentId?: string;
  externalEventId?: string;
  status: PaymentStatus;
  receivedCents?: number;
  rawPayload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyWebhookSignature(
    rawBody: string,
    headers: Headers | Record<string, string | undefined>
  ): boolean;
  parseWebhookEvent(rawBody: string): WebhookEvent;
}
