import { NowPaymentsProvider } from "./nowpayments";
import { SandboxPaymentProvider } from "./sandbox";
import type { PaymentProvider, PaymentProviderName } from "./types";

export { formatCentsToUsdt, classifyPaidAmount } from "./helpers";
export type * from "./types";

export function getActivePaymentProviderName(): PaymentProviderName {
  const configured = (process.env.PAYMENT_PROVIDER ?? "sandbox").toLowerCase();
  return configured === "nowpayments" ? "nowpayments" : "sandbox";
}

export function getPaymentProvider(
  override?: PaymentProviderName
): PaymentProvider {
  const name = override ?? getActivePaymentProviderName();
  if (name === "nowpayments") {
    return new NowPaymentsProvider();
  }
  return new SandboxPaymentProvider();
}
