import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import {
  createPaymentMethod,
  deletePaymentMethod,
  listAllPaymentMethods,
  PaymentMethodError,
  updatePaymentMethod,
} from "@/lib/payments/methods";

const CreatePaymentMethodSchema = z.object({
  id: z.string().trim().min(2).max(40).optional(),
  token: z.string().trim().min(2).max(16),
  network: z.string().trim().min(2).max(24),
  label: z.string().trim().min(1).max(60),
  networkHint: z.string().trim().max(60).optional(),
  nowpaymentsCurrency: z.string().trim().min(2).max(32),
  speedNote: z.string().trim().max(60).optional(),
  feeNote: z.string().trim().max(60).optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

const UpdatePaymentMethodSchema = z.object({
  id: z.string().trim().min(1).max(64),
  token: z.string().trim().min(2).max(16).optional(),
  network: z.string().trim().min(2).max(24).optional(),
  label: z.string().trim().min(1).max(60).optional(),
  networkHint: z.string().trim().max(60).optional(),
  nowpaymentsCurrency: z.string().trim().min(2).max(32).optional(),
  speedNote: z.string().trim().max(60).optional(),
  feeNote: z.string().trim().max(60).optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

async function requireAdmin() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return null;
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const methods = await listAllPaymentMethods();
  return NextResponse.json({ methods });
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const parsed = CreatePaymentMethodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payment method", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const method = await createPaymentMethod(parsed.data);
    const methods = await listAllPaymentMethods();
    return NextResponse.json({ method, methods }, { status: 201 });
  } catch (error) {
    if (error instanceof PaymentMethodError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/admin/payment-methods error:", error);
    return NextResponse.json(
      { error: "Failed to create payment method" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const parsed = UpdatePaymentMethodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payment method update", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, ...patch } = parsed.data;
    const method = await updatePaymentMethod(id, patch);
    const methods = await listAllPaymentMethods();
    return NextResponse.json({ method, methods });
  } catch (error) {
    if (error instanceof PaymentMethodError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("PATCH /api/admin/payment-methods error:", error);
    return NextResponse.json(
      { error: "Failed to update payment method" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    let id = new URL(request.url).searchParams.get("id")?.trim();
    if (!id) {
      const body = (await request.json().catch(() => null)) as {
        id?: string;
      } | null;
      id = body?.id?.trim();
    }

    if (!id) {
      return NextResponse.json(
        { error: "Payment method id is required" },
        { status: 400 }
      );
    }

    await deletePaymentMethod(id);
    const methods = await listAllPaymentMethods();
    return NextResponse.json({ ok: true, methods });
  } catch (error) {
    if (error instanceof PaymentMethodError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("DELETE /api/admin/payment-methods error:", error);
    return NextResponse.json(
      { error: "Failed to delete payment method" },
      { status: 500 }
    );
  }
}
