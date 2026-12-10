import crypto from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { user, walletTransactions } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { adjustUserWalletBalance, WalletError } from "@/lib/wallet/service";

const AdminWalletAdjustSchema = z.object({
  email: z.string().trim().email().optional(),
  userId: z.string().min(1).optional(),
  direction: z.enum(["credit", "debit"]),
  amountUsd: z.number().finite().min(0.01).max(10_000),
  note: z.string().trim().min(2).max(300),
});

export async function GET() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [users, transactions] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        telegramUsername: user.telegramUsername,
        walletBalanceCents: user.walletBalanceCents,
      })
      .from(user)
      .orderBy(desc(user.walletBalanceCents), desc(user.createdAt))
      .limit(100),
    db
      .select({
        id: walletTransactions.id,
        userId: walletTransactions.userId,
        userEmail: user.email,
        userName: user.name,
        type: walletTransactions.type,
        amountCents: walletTransactions.amountCents,
        balanceAfterCents: walletTransactions.balanceAfterCents,
        orderId: walletTransactions.orderId,
        note: walletTransactions.note,
        createdAt: walletTransactions.createdAt,
      })
      .from(walletTransactions)
      .innerJoin(user, eq(walletTransactions.userId, user.id))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(50),
  ]);

  return NextResponse.json({ users, transactions });
}

export async function POST(request: NextRequest) {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = AdminWalletAdjustSchema.safeParse(body);
    if (!parsed.success || (!parsed.data.email && !parsed.data.userId)) {
      return NextResponse.json(
        { error: "Provide a valid user email/ID, amount, and note" },
        { status: 400 }
      );
    }

    let targetUserId = parsed.data.userId;
    if (!targetUserId && parsed.data.email) {
      const targetEmail = parsed.data.email.trim().toLowerCase();
      const found = await db.execute<{ id: string }>(
        sql`SELECT id FROM "user" WHERE lower(email) = ${targetEmail} LIMIT 1`
      );
      targetUserId = found.rows[0]?.id;
    }

    if (!targetUserId) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const cents = Math.round(parsed.data.amountUsd * 100);
    if (cents <= 0) {
      return NextResponse.json(
        { error: "Amount must be at least 0.01 USDT" },
        { status: 400 }
      );
    }

    const result = await adjustUserWalletBalance({
      userId: targetUserId,
      type: parsed.data.direction === "credit" ? "admin_credit" : "admin_debit",
      amountCents: parsed.data.direction === "credit" ? cents : -cents,
      note: parsed.data.note,
      createdByUserId: session.user.id,
      idempotencyKey: `admin_adj_${crypto.randomUUID()}`,
    });

    return NextResponse.json({
      ok: true,
      balanceCents: result.balanceCents,
      transaction: result.transaction,
    });
  } catch (error) {
    if (error instanceof WalletError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    console.error("POST /api/admin/wallet error:", error);
    return NextResponse.json(
      { error: "Failed to adjust wallet balance" },
      { status: 500 }
    );
  }
}
