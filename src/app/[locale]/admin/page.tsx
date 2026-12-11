import { asc, desc, eq, sql } from "drizzle-orm";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminClient } from "@/components/AdminClient";
import { db } from "@/db";
import {
  codeInventory,
  orders,
  products,
  user,
  walletTransactions,
} from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { getServerSession } from "@/lib/auth";
import { getCatalogFeedConfig, sanitizeFeedConfig } from "@/lib/catalog-sync";
import { listAllPaymentMethods } from "@/lib/payments/methods";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "admin" });
  const session = await getServerSession();

  if (!session?.user || session.user.role !== "admin") {
    return (
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-16">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <h1 className="text-xl font-bold text-[var(--ink)]">
            {t("forbiddenTitle")}
          </h1>
          <p className="text-sm text-[var(--ink-muted)]">
            {t("forbiddenText")}
          </p>
          <Link
            href="/auth"
            className="min-h-11 px-5 inline-flex items-center rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-semibold"
          >
            {t("goSignIn")}
          </Link>
        </div>
      </div>
    );
  }

  const [
    orderRows,
    inventoryRows,
    catalogRows,
    feedConfig,
    walletUsers,
    walletLedger,
    paymentMethodRows,
  ] = await Promise.all([
    db
      .select({
        order: orders,
        productTitleEn: products.titleEn,
      })
      .from(orders)
      .innerJoin(products, eq(orders.productId, products.id))
      .orderBy(desc(orders.createdAt))
      .limit(100),
    db
      .select({
        productId: products.id,
        slug: products.slug,
        titleEn: products.titleEn,
        fulfillmentMode: products.fulfillmentMode,
        supplierProvider: products.supplierProvider,
        priceCents: products.priceCents,
        availableCount: sql<number>`coalesce(sum(case when ${codeInventory.status} = 'available' then 1 else 0 end), 0)::int`,
        deliveredCount: sql<number>`coalesce(sum(case when ${codeInventory.status} = 'delivered' then 1 else 0 end), 0)::int`,
      })
      .from(products)
      .leftJoin(codeInventory, eq(codeInventory.productId, products.id))
      .groupBy(products.id)
      .orderBy(asc(products.titleEn)),
    db
      .select({
        id: products.id,
        slug: products.slug,
        titleEn: products.titleEn,
        descriptionEn: products.descriptionEn,
        category: products.category,
        priceCents: products.priceCents,
        fulfillmentMode: products.fulfillmentMode,
        active: products.active,
        featured: products.featured,
        imageUrl: products.imageUrl,
        externalStock: products.externalStock,
        supplierProvider: products.supplierProvider,
        supplierProductType: products.supplierProductType,
        supplierPriceCents: products.supplierPriceCents,
        priceLocked: products.priceLocked,
        purchaseRequirements: products.purchaseRequirements,
      })
      .from(products)
      .orderBy(desc(products.active), asc(products.titleEn)),
    getCatalogFeedConfig(),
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
    listAllPaymentMethods(),
  ]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold text-[var(--ink)]">
          {t("title")}
        </h1>
        <p className="text-sm sm:text-base text-[var(--ink-muted)]">
          {t("subtitle")}
        </p>
      </div>

      <AdminClient
        initialOrders={orderRows.map((r) => ({
          id: r.order.id,
          orderNumber: r.order.orderNumber,
          customerEmail: r.order.customerEmail,
          productTitleEn: r.productTitleEn,
          quantity: r.order.quantity,
          totalPriceCents: r.order.totalPriceCents,
          currency: r.order.currency,
          network: r.order.network,
          paymentStatus: r.order.paymentStatus,
          fulfillmentStatus: r.order.fulfillmentStatus,
          deliveredPayload: r.order.deliveredPayload,
          supplierProvider: r.order.supplierProvider,
          supplierOrderCode: r.order.supplierOrderCode,
          supplierOrderStatus: r.order.supplierOrderStatus,
          supplierFulfillmentStatus: r.order.supplierFulfillmentStatus,
          supplierCostCents: r.order.supplierCostCents,
          supplierError: r.order.supplierError,
          supplierInputs: r.order.supplierInputs,
        }))}
        initialInventory={inventoryRows}
        initialCatalog={catalogRows}
        initialFeedConfig={sanitizeFeedConfig(feedConfig)}
        initialWalletUsers={walletUsers}
        initialWalletLedger={walletLedger.map((tx) => ({
          ...tx,
          createdAt: tx.createdAt.toISOString(),
        }))}
        initialPaymentMethods={paymentMethodRows}
      />
    </div>
  );
}
