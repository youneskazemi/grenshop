import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { manualFulfillOrder } from "@/lib/fulfillment/service";

const FulfillSchema = z.object({
  payload: z.string().trim().min(1).max(4000),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = FulfillSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Delivery payload is required" },
        { status: 400 }
      );
    }

    const result = await manualFulfillOrder(
      id,
      parsed.data.payload,
      session.user.id
    );
    if (!result.ok) {
      return NextResponse.json(
        { error: result.reason ?? "Could not fulfill order" },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/admin/orders/[id]/fulfill error:", error);
    return NextResponse.json(
      { error: "Failed to fulfill order" },
      { status: 500 }
    );
  }
}
