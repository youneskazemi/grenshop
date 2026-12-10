import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { getUserWalletSummary } from "@/lib/wallet/service";

export async function GET() {
  const session = await getServerSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await getUserWalletSummary(session.user.id);
  return NextResponse.json(summary);
}
