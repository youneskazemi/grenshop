import type { PaymentStatus } from "@/db/schema";

export function formatCentsToUsdt(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function classifyPaidAmount(
  expectedCents: number,
  receivedCents: number
): PaymentStatus {
  if (receivedCents <= 0) return "pending";
  // Allow a 1-cent rounding tolerance when classifying exact payment.
  if (receivedCents + 1 < expectedCents) return "underpaid";
  if (receivedCents > expectedCents + 1) return "overpaid";
  return "confirmed";
}
