import { desc, eq } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { OrdersClient, type OrderListItem } from "@/components/OrdersClient";
import { db } from "@/db";
import { account, orders, products } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { getPublicTelegramBotId } from "@/lib/telegram-auth";

export const dynamic = "force-dynamic";

export default async function OrdersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "orders" });
  const session = await getServerSession();

  let initialOrders: OrderListItem[] = [];
  let linkedAccounts: {
    hasGoogle: boolean;
    googleEmail: string | null;
    telegramId: string | null;
    telegramUsername: string | null;
  } | null = null;

  if (session?.user?.id) {
    const [rows, accountRows] = await Promise.all([
      db
        .select({
          order: orders,
          product: {
            slug: products.slug,
            titleEn: products.titleEn,
            titlePt: products.titlePt,
            denomination: products.denomination,
            region: products.region,
            fulfillmentMode: products.fulfillmentMode,
          },
        })
        .from(orders)
        .innerJoin(products, eq(orders.productId, products.id))
        .where(eq(orders.userId, session.user.id))
        .orderBy(desc(orders.createdAt))
        .limit(50),
      db
        .select({ providerId: account.providerId })
        .from(account)
        .where(eq(account.userId, session.user.id)),
    ]);

    initialOrders = rows.map((r) => ({
      id: r.order.id,
      orderNumber: r.order.orderNumber,
      customerEmail: r.order.customerEmail,
      quantity: r.order.quantity,
      totalPriceCents: r.order.totalPriceCents,
      currency: r.order.currency,
      network: r.order.network,
      paymentStatus: r.order.paymentStatus,
      fulfillmentStatus: r.order.fulfillmentStatus,
      deliveredPayload: r.order.deliveredPayload,
      createdAt: r.order.createdAt.toISOString(),
      product: r.product,
    }));

    const hasGoogle = accountRows.some((a) => a.providerId === "google");
    const sessionUser = session.user as {
      email: string;
      telegramId?: string | null;
      telegramUsername?: string | null;
    };

    linkedAccounts = {
      hasGoogle,
      googleEmail:
        hasGoogle && !sessionUser.email.endsWith("@telegram.grenshop.local")
          ? sessionUser.email
          : null,
      telegramId: sessionUser.telegramId ?? null,
      telegramUsername: sessionUser.telegramUsername ?? null,
    };
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)]">
          {t("title")}
        </h1>
        <p className="text-sm sm:text-base text-[var(--ink-muted)]">
          {t("subtitle")}
        </p>
      </div>

      <OrdersClient
        initialOrders={initialOrders}
        signedIn={Boolean(session?.user?.id)}
        locale={locale}
        linkedAccounts={linkedAccounts}
        googleEnabled={Boolean(
          process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        )}
        telegramBotId={getPublicTelegramBotId()}
      />
    </div>
  );
}
