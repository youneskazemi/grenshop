import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { paymentMethods } from "@/db/schema";
import {
  PAYMENT_METHOD_PRESETS,
  type PaymentMethodDTO,
} from "./presets";

export class PaymentMethodError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "PaymentMethodError";
    this.status = status;
  }
}

const DEFAULT_SEED_CONFIG: { id: string; enabled: boolean; sortOrder: number }[] = [
  { id: "usdt_bep20", enabled: true, sortOrder: 10 },
  { id: "usdc_bep20", enabled: true, sortOrder: 20 },
  { id: "usdt_trc20", enabled: false, sortOrder: 30 },
  { id: "usdt_erc20", enabled: false, sortOrder: 40 },
  { id: "usdt_polygon", enabled: false, sortOrder: 50 },
  { id: "usdc_polygon", enabled: false, sortOrder: 60 },
];

export const DEFAULT_SEED_METHODS: PaymentMethodDTO[] = DEFAULT_SEED_CONFIG.map(
  (cfg) => {
    const preset = PAYMENT_METHOD_PRESETS.find((p) => p.id === cfg.id);
    if (!preset) {
      throw new Error(`Missing payment method preset for ${cfg.id}`);
    }
    return {
      ...preset,
      enabled: cfg.enabled,
      sortOrder: cfg.sortOrder,
    };
  }
);

function mapRowToDTO(row: typeof paymentMethods.$inferSelect): PaymentMethodDTO {
  return {
    id: row.id,
    token: row.token,
    network: row.network,
    label: row.label,
    networkHint: row.networkHint,
    nowpaymentsCurrency: row.nowpaymentsCurrency,
    speedNote: row.speedNote,
    feeNote: row.feeNote,
    enabled: row.enabled,
    sortOrder: row.sortOrder,
  };
}

let ensureDefaultsPromise: Promise<void> | null = null;

export async function ensureDefaultPaymentMethods(): Promise<void> {
  if (ensureDefaultsPromise) {
    return ensureDefaultsPromise;
  }

  ensureDefaultsPromise = (async () => {
    const [existing] = await db
      .select({ id: paymentMethods.id })
      .from(paymentMethods)
      .limit(1);

    if (existing) return;

    await db
      .insert(paymentMethods)
      .values(
        DEFAULT_SEED_METHODS.map((m) => ({
          id: m.id,
          token: m.token,
          network: m.network,
          label: m.label,
          networkHint: m.networkHint,
          nowpaymentsCurrency: m.nowpaymentsCurrency,
          speedNote: m.speedNote,
          feeNote: m.feeNote,
          enabled: m.enabled,
          sortOrder: m.sortOrder,
        }))
      )
      .onConflictDoNothing();
  })();

  try {
    await ensureDefaultsPromise;
  } finally {
    ensureDefaultsPromise = null;
  }
}

export async function listAllPaymentMethods(): Promise<PaymentMethodDTO[]> {
  await ensureDefaultPaymentMethods();
  const rows = await db
    .select()
    .from(paymentMethods)
    .orderBy(asc(paymentMethods.sortOrder), asc(paymentMethods.label));
  return rows.map(mapRowToDTO);
}

export async function listEnabledPaymentMethods(): Promise<PaymentMethodDTO[]> {
  await ensureDefaultPaymentMethods();
  const rows = await db
    .select()
    .from(paymentMethods)
    .where(eq(paymentMethods.enabled, true))
    .orderBy(asc(paymentMethods.sortOrder), asc(paymentMethods.label));
  return rows.map(mapRowToDTO);
}

export async function resolveEnabledPaymentMethod(input: {
  paymentMethodId?: string;
  token?: string;
  network?: string;
}): Promise<PaymentMethodDTO | null> {
  const enabledList = await listEnabledPaymentMethods();
  if (enabledList.length === 0) return null;

  const methodId = input.paymentMethodId?.trim();
  if (methodId) {
    return enabledList.find((m) => m.id === methodId) ?? null;
  }

  const token = input.token?.trim().toUpperCase();
  const network = input.network?.trim().toUpperCase();

  if (token && network) {
    return (
      enabledList.find(
        (m) =>
          m.token.toUpperCase() === token && m.network.toUpperCase() === network
      ) ?? null
    );
  }

  if (network) {
    const onNetwork = enabledList.filter(
      (m) => m.network.toUpperCase() === network
    );
    if (onNetwork.length === 0) return null;
    return (
      onNetwork.find((m) => m.token.toUpperCase() === "USDT") ?? onNetwork[0]
    );
  }

  if (token) {
    return enabledList.find((m) => m.token.toUpperCase() === token) ?? null;
  }

  return enabledList[0] ?? null;
}

function normalizeAndValidateMethodFields(input: {
  token: string;
  network: string;
  label: string;
  networkHint?: string;
  nowpaymentsCurrency: string;
  speedNote?: string;
  feeNote?: string;
  sortOrder?: number;
}) {
  const token = input.token.trim().toUpperCase();
  const network = input.network.trim().toUpperCase();
  const label = input.label.trim();
  const networkHint = (input.networkHint ?? "").trim();
  const nowpaymentsCurrency = input.nowpaymentsCurrency.trim().toLowerCase();
  const speedNote = (input.speedNote ?? "").trim() || "~1-3 min";
  const feeNote = (input.feeNote ?? "").trim() || "Low (~$0.05 - $0.20)";
  const sortOrder =
    typeof input.sortOrder === "number" && Number.isFinite(input.sortOrder)
      ? Math.round(input.sortOrder)
      : 100;

  if (!/^[A-Z0-9]{2,16}$/.test(token)) {
    throw new PaymentMethodError(
      400,
      "Token symbol must be 2-16 alphanumeric characters (e.g. USDT, USDC, BNB)"
    );
  }
  if (!/^[A-Z0-9_-]{2,24}$/.test(network)) {
    throw new PaymentMethodError(
      400,
      "Network code must be 2-24 characters (e.g. BEP20, TRC20, SOL)"
    );
  }
  if (!label || label.length > 60) {
    throw new PaymentMethodError(400, "Display label must be 1-60 characters");
  }
  if (!/^[a-z0-9]{2,32}$/.test(nowpaymentsCurrency)) {
    throw new PaymentMethodError(
      400,
      "NOWPayments currency code must be 2-32 lowercase alphanumeric characters (e.g. usdtbsc, usdcbsc)"
    );
  }

  return {
    token,
    network,
    label,
    networkHint: networkHint.slice(0, 60),
    nowpaymentsCurrency,
    speedNote: speedNote.slice(0, 60),
    feeNote: feeNote.slice(0, 60),
    sortOrder,
  };
}

export async function createPaymentMethod(input: {
  id?: string;
  token: string;
  network: string;
  label: string;
  networkHint?: string;
  nowpaymentsCurrency: string;
  speedNote?: string;
  feeNote?: string;
  enabled?: boolean;
  sortOrder?: number;
}): Promise<PaymentMethodDTO> {
  await ensureDefaultPaymentMethods();
  const clean = normalizeAndValidateMethodFields(input);

  const rawId =
    input.id?.trim().toLowerCase() ||
    `${clean.token.toLowerCase()}_${clean.network.toLowerCase()}`;
  const id = rawId.replace(/[^a-z0-9_-]+/g, "_").slice(0, 40);

  if (!/^[a-z0-9_-]{2,40}$/.test(id)) {
    throw new PaymentMethodError(400, "Invalid payment method identifier");
  }

  const [existing] = await db
    .select({ id: paymentMethods.id })
    .from(paymentMethods)
    .where(eq(paymentMethods.id, id))
    .limit(1);

  if (existing) {
    throw new PaymentMethodError(
      409,
      "A payment method with this token & network already exists"
    );
  }

  const now = new Date();
  const [inserted] = await db
    .insert(paymentMethods)
    .values({
      id,
      token: clean.token,
      network: clean.network,
      label: clean.label,
      networkHint: clean.networkHint,
      nowpaymentsCurrency: clean.nowpaymentsCurrency,
      speedNote: clean.speedNote,
      feeNote: clean.feeNote,
      enabled: input.enabled ?? true,
      sortOrder: clean.sortOrder,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return mapRowToDTO(inserted);
}

export async function updatePaymentMethod(
  id: string,
  patch: {
    token?: string;
    network?: string;
    label?: string;
    networkHint?: string;
    nowpaymentsCurrency?: string;
    speedNote?: string;
    feeNote?: string;
    enabled?: boolean;
    sortOrder?: number;
  }
): Promise<PaymentMethodDTO> {
  await ensureDefaultPaymentMethods();
  const [existing] = await db
    .select()
    .from(paymentMethods)
    .where(eq(paymentMethods.id, id))
    .limit(1);

  if (!existing) {
    throw new PaymentMethodError(404, "Payment method not found");
  }

  const clean = normalizeAndValidateMethodFields({
    token: patch.token ?? existing.token,
    network: patch.network ?? existing.network,
    label: patch.label ?? existing.label,
    networkHint: patch.networkHint ?? existing.networkHint,
    nowpaymentsCurrency:
      patch.nowpaymentsCurrency ?? existing.nowpaymentsCurrency,
    speedNote: patch.speedNote ?? existing.speedNote,
    feeNote: patch.feeNote ?? existing.feeNote,
    sortOrder: patch.sortOrder ?? existing.sortOrder,
  });

  const [updated] = await db
    .update(paymentMethods)
    .set({
      token: clean.token,
      network: clean.network,
      label: clean.label,
      networkHint: clean.networkHint,
      nowpaymentsCurrency: clean.nowpaymentsCurrency,
      speedNote: clean.speedNote,
      feeNote: clean.feeNote,
      enabled: patch.enabled ?? existing.enabled,
      sortOrder: clean.sortOrder,
      updatedAt: new Date(),
    })
    .where(eq(paymentMethods.id, id))
    .returning();

  return mapRowToDTO(updated);
}

export async function deletePaymentMethod(id: string): Promise<void> {
  await ensureDefaultPaymentMethods();

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(paymentMethods);

  if ((countRow?.count ?? 0) <= 1) {
    throw new PaymentMethodError(
      400,
      "At least one payment method must remain. Disable it instead of deleting."
    );
  }

  const deleted = await db
    .delete(paymentMethods)
    .where(eq(paymentMethods.id, id))
    .returning({ id: paymentMethods.id });

  if (deleted.length === 0) {
    throw new PaymentMethodError(404, "Payment method not found");
  }
}
