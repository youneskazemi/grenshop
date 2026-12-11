import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import {
  fetchJsonWithLimit,
  parseCatalogFeed,
  upsertImportedProducts,
  VALID_HEADER_NAME,
  validatePublicHttpsUrl,
} from "@/lib/catalog-import";
import { getCatalogFeedConfig } from "@/lib/catalog-sync";
import { redactCanbosoSecrets } from "@/lib/suppliers/canboso";

const ImportRequestSchema = z
  .object({
    feedUrl: z.string().trim().optional(),
    authHeaderName: z.string().trim().max(64).optional(),
    authHeaderValue: z.string().trim().max(1024).optional(),
    rawJson: z.string().trim().optional(),
    replaceExisting: z.boolean().default(false),
  })
  .refine(
    (data) => Boolean(data.feedUrl) || Boolean(data.rawJson),
    { message: "Provide either a JSON feed URL or pasted JSON" }
  );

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
    const parsed = ImportRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provide either a valid https:// feed URL or JSON payload" },
        { status: 400 }
      );
    }

    const { feedUrl, authHeaderName, authHeaderValue, rawJson, replaceExisting } =
      parsed.data;

    let feedData: unknown;
    if (feedUrl) {
      const safeUrl = await validatePublicHttpsUrl(feedUrl);
      const reqHeaders: Record<string, string> = {
        Accept: "application/json",
      };

      if (authHeaderName && authHeaderValue) {
        if (!VALID_HEADER_NAME.test(authHeaderName)) {
          return NextResponse.json(
            { error: "Invalid auth header name" },
            { status: 400 }
          );
        }
        reqHeaders[authHeaderName] = authHeaderValue;
      }

      feedData = await fetchJsonWithLimit(safeUrl, reqHeaders);
    } else if (rawJson) {
      feedData = JSON.parse(rawJson);
    }

    const config = await getCatalogFeedConfig();
    const items = parseCatalogFeed(feedData, {
      markupPercent: config?.markupPercent,
      minProfitCents: config?.minProfitCents,
    });
    const result = await upsertImportedProducts(items, replaceExisting);

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    const message = redactCanbosoSecrets(
      error instanceof Error ? error.message : "Failed to import catalog"
    );
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
