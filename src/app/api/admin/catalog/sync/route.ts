import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import {
  deleteCatalogFeedConfig,
  getCatalogFeedConfig,
  sanitizeFeedConfig,
  saveCatalogFeedConfig,
  syncConfiguredCatalogFeed,
} from "@/lib/catalog-sync";

const SaveSyncConfigSchema = z.object({
  feedUrl: z.string().trim().min(8).max(2048),
  authHeaderName: z.string().trim().max(64).optional(),
  authHeaderValue: z.string().trim().max(1024).optional(),
  clearAuthHeader: z.boolean().optional(),
  replaceExisting: z.boolean().default(false),
  syncIntervalSeconds: z.number().int().min(30).max(3600).default(120),
  liveCheckoutCheck: z.boolean().default(true),
  failClosedOnCheckout: z.boolean().default(false),
  enabled: z.boolean().default(true),
  syncNow: z.boolean().default(true),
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

  const config = await getCatalogFeedConfig();
  return NextResponse.json({ config: sanitizeFeedConfig(config) });
}

export async function PUT(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const parsed = SaveSyncConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid live sync settings" },
        { status: 400 }
      );
    }

    const { syncNow, ...input } = parsed.data;
    const saved = await saveCatalogFeedConfig(input);

    if (!syncNow) {
      return NextResponse.json({
        ok: true,
        config: sanitizeFeedConfig(saved),
      });
    }

    const syncResult = await syncConfiguredCatalogFeed({ force: true });
    const freshConfig = await getCatalogFeedConfig();
    return NextResponse.json({
      ok: true,
      config: sanitizeFeedConfig(freshConfig),
      syncResult,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save sync settings";
    const freshConfig = await getCatalogFeedConfig().catch(() => null);
    return NextResponse.json(
      { error: message, config: sanitizeFeedConfig(freshConfig) },
      { status: 400 }
    );
  }
}

export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;

  const existing = await getCatalogFeedConfig();
  if (!existing) {
    return NextResponse.json(
      { error: "No live sync feed URL is configured yet" },
      { status: 400 }
    );
  }

  try {
    const syncResult = await syncConfiguredCatalogFeed({ force: true });
    const freshConfig = await getCatalogFeedConfig();
    return NextResponse.json({
      ok: true,
      config: sanitizeFeedConfig(freshConfig),
      syncResult,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to sync catalog";
    const freshConfig = await getCatalogFeedConfig().catch(() => null);
    return NextResponse.json(
      { error: message, config: sanitizeFeedConfig(freshConfig) },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const denied = await requireAdmin();
  if (denied) return denied;

  await deleteCatalogFeedConfig();
  return NextResponse.json({ ok: true, config: null });
}
