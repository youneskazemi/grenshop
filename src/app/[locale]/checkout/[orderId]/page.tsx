import { eq } from "drizzle-orm";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { CheckoutClient } from "@/components/CheckoutClient";
import { db } from "@/db";
import { orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { getActivePaymentProviderName } from "@/lib/payments";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; orderId: string }>;
  searchParams: Promise<{ email?: string }>;
}) {
  const { locale, orderId } = await params;
  const { email } = await searchParams;
  setRequestLocale(locale);

  const [row] = await db
    .select({
      order: orders,
      product: {
        titleEn: products.titleEn,
        titlePt: products.titlePt,
        region: products.region,
        denomination: products.denomination,
        fulfillmentMode: products.fulfillmentMode,
      },
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!row) {
    notFound();
  }

  const session = await getServerSession();
  const normalizedQueryEmail = email?.trim().toLowerCase();
  const canRevealPayload =
    session?.user?.role === "admin" ||
    (Boolean(session?.user?.id) && row.order.userId === session?.user?.id) ||
    (Boolean(normalizedQueryEmail) &&
      row.order.customerEmail.toLowerCase() === normalizedQueryEmail);

  const qrSvg =
    row.order.paymentProvider === "wallet"
      ? ""
      : await QRCode.toString(row.order.payAddress, {
          type: "svg",
          margin: 1,
          color: { dark: "#111827", light: "#FFFFFF" },
        });

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <CheckoutClient
        initialOrder={{
          id: row.order.id,
          orderNumber: row.order.orderNumber,
          customerEmail: row.order.customerEmail,
          quantity: row.order.quantity,
          totalPriceCents: row.order.totalPriceCents,
          currency: row.order.currency,
          network: row.order.network,
          paymentProvider: row.order.paymentProvider,
          payAddress: row.order.payAddress,
          payAmount: row.order.payAmount,
          paymentStatus: row.order.paymentStatus,
          fulfillmentStatus: row.order.fulfillmentStatus,
          deliveredPayload: canRevealPayload ? row.order.deliveredPayload : null,
          supplierProvider: row.order.supplierProvider,
          supplierOrderCode: row.order.supplierOrderCode,
          supplierOrderStatus: row.order.supplierOrderStatus,
          supplierInputs: canRevealPayload ? row.order.supplierInputs : null,
          expiresAt: row.order.expiresAt.toISOString(),
        }}
        product={row.product}
        locale={locale}
        qrSvg={qrSvg}
        emailQuery={normalizedQueryEmail}
        isSandbox={getActivePaymentProviderName() === "sandbox"}
      />
    </div>
  );
}
