import { NextRequest, NextResponse } from "next/server";
import { listProductsWithStock } from "@/lib/catalog";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const items = await listProductsWithStock({
      category: searchParams.get("category") ?? undefined,
      fulfillment: searchParams.get("fulfillment") ?? undefined,
      q: searchParams.get("q") ?? undefined,
    });
    return NextResponse.json({ products: items });
  } catch (error) {
    console.error("GET /api/products error:", error);
    return NextResponse.json(
      { error: "Failed to load product catalog" },
      { status: 500 }
    );
  }
}
