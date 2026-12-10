import assert from "node:assert/strict";
import crypto from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db, pool } from "../src/db";
import { codeInventory, orders, paymentEvents, products } from "../src/db/schema";
import { applyBulkCatalogUpdate } from "../src/lib/admin-catalog";
import { processPaymentWebhookEvent } from "../src/lib/fulfillment/service";
import { classifyPaidAmount, formatCentsToUsdt } from "../src/lib/payments/helpers";
import {
  computeNowPaymentsSignature,
  NowPaymentsProvider,
} from "../src/lib/payments/nowpayments";
import { SandboxPaymentProvider, signSandboxWebhook } from "../src/lib/payments/sandbox";
import { computeTelegramHash, verifyTelegramLogin } from "../src/lib/telegram-auth";
import {
  parseCatalogFeed,
  upsertImportedProducts,
  validatePublicHttpsUrl,
} from "../src/lib/catalog-import";

async function runTests() {
  // 1. Money helpers & amount classification
  assert.equal(formatCentsToUsdt(2050), "20.50");
  assert.equal(classifyPaidAmount(2050, 2050), "confirmed");
  assert.equal(classifyPaidAmount(2050, 1900), "underpaid");
  assert.equal(classifyPaidAmount(2050, 2200), "overpaid");
  assert.equal(classifyPaidAmount(2050, 0), "pending");

  // 2. NOWPayments HMAC-SHA512 recursive-sort verification
  process.env.NOWPAYMENTS_IPN_SECRET = "test_ipn_secret_123";
  const np = new NowPaymentsProvider();
  const unsortedPayload = {
    payment_status: "finished",
    order_id: "ord_1",
    actually_paid: 20.5,
    nested: { z: 1, a: 2 },
  };
  const sig = computeNowPaymentsSignature(unsortedPayload, "test_ipn_secret_123");
  assert.equal(
    np.verifyWebhookSignature(JSON.stringify(unsortedPayload), {
      "x-nowpayments-sig": sig,
    }),
    true
  );
  assert.equal(
    np.verifyWebhookSignature(JSON.stringify({ ...unsortedPayload, actually_paid: 1 }), {
      "x-nowpayments-sig": sig,
    }),
    false
  );

  // 3. Sandbox HMAC-SHA256 verification
  const sandbox = new SandboxPaymentProvider();
  const sbxBody = JSON.stringify({ orderId: "ord_x", status: "confirmed" });
  const sbxSig = signSandboxWebhook(sbxBody);
  assert.equal(
    sandbox.verifyWebhookSignature(sbxBody, { "x-sandbox-sig": sbxSig }),
    true
  );
  assert.equal(
    sandbox.verifyWebhookSignature(sbxBody, { "x-sandbox-sig": "bad_sig" }),
    false
  );

  // 3b. Telegram Login Widget HMAC-SHA256 verification
  const tgBotToken = "123456:TEST_BOT_TOKEN";
  const nowSec = Math.floor(Date.now() / 1000);
  const tgBase = {
    id: "987654321",
    first_name: "Alex",
    username: "alex_dev",
    auth_date: nowSec,
  };
  const tgHash = computeTelegramHash(tgBase, tgBotToken);
  assert.equal(
    verifyTelegramLogin({ ...tgBase, hash: tgHash }, tgBotToken, nowSec),
    true
  );
  assert.equal(
    verifyTelegramLogin(
      { ...tgBase, username: "tampered", hash: tgHash },
      tgBotToken,
      nowSec
    ),
    false
  );
  assert.equal(
    verifyTelegramLogin({ ...tgBase, hash: tgHash }, tgBotToken, nowSec + 90000),
    false
  );

  // 3c. Catalog JSON feed parsing & SSRF URL guard
  await assert.rejects(() => validatePublicHttpsUrl("http://example.com/feed.json"));
  await assert.rejects(() => validatePublicHttpsUrl("https://127.0.0.1/feed.json"));
  await assert.rejects(() => validatePublicHttpsUrl("https://169.254.169.254/latest"));
  await assert.rejects(() => validatePublicHttpsUrl("https://localhost/api.json"));

  const parsedObj = parseCatalogFeed({
    products: [
      {
        titleEn: "Cloud Voucher $15",
        category: "topup_vouchers",
        priceUsd: 15.5,
        fulfillmentMode: "instant_code",
        stock: 12,
      },
    ],
  });
  assert.equal(parsedObj.length, 1);
  assert.equal(parsedObj[0].slug, "cloud-voucher-15");
  assert.equal(parsedObj[0].priceCents, 1550);
  assert.equal(parsedObj[0].externalStock, 12);

  const parsedArr = parseCatalogFeed([
    { titleEn: "License Key", priceCents: 2000 },
  ]);
  assert.equal(parsedArr.length, 1);
  assert.equal(parsedArr[0].fulfillmentMode, "manual_queue");
  assert.equal(parsedArr[0].externalStock, null);

  assert.throws(() => parseCatalogFeed([{ titleEn: "Bad", priceUsd: -5 }]));
  assert.throws(() => parseCatalogFeed([{ titleEn: "", priceUsd: 10 }]));
  assert.throws(() => parseCatalogFeed([{ titleEn: "Bad Stock", priceUsd: 10, stock: -1 }]));

  const supplierProduct = {
    productId: "64f0c0f2b90c2b4c5a123456",
    productType: "account",
    name: "Sample Software License",
    price: { amount: 3.49, currency: "USD" },
    availability: { available: 0 },
    purchaseRequirements: {},
  };
  const supplierFeed = { success: true, walletCurrency: "USD", products: [supplierProduct] };
  const [supplierItem] = parseCatalogFeed({
    ...supplierFeed,
    products: [supplierProduct, {
      ...supplierProduct,
      productId: "slot_chatgpt_business",
      productType: "slot",
      purchaseRequirements: { customerEmail: true },
    }],
  });
  assert.equal(supplierItem.source, "canboso");
  assert.equal(supplierItem.slug, `canboso-${supplierProduct.productId}`);
  assert.equal(supplierItem.titleEn, supplierProduct.name);
  assert.equal(supplierItem.priceCents, 349);
  assert.equal(supplierItem.externalStock, 0);
  assert.equal(supplierItem.fulfillmentMode, "manual_queue");
  assert.throws(() => parseCatalogFeed({ ...supplierFeed, products: [supplierProduct, supplierProduct] }), /Duplicate Canboso/);
  assert.throws(() => parseCatalogFeed({ ...supplierFeed, products: [{ ...supplierProduct, price: { amount: 3.49, currency: "VND" } }] }));

  // 3d. DB persistence test for upsertImportedProducts externalStock + stockSyncedAt
  const testSyncSlug = `test-live-sync-${crypto.randomBytes(4).toString("hex")}`;
  try {
    const syncItems = parseCatalogFeed([
      {
        slug: testSyncSlug,
        titleEn: "Temporary Live Stock Voucher",
        descriptionEn: "✅ Unicode description survives catalog sync",
        priceUsd: 9.99,
        fulfillmentMode: "manual_queue",
        stock: 7,
      },
    ]);
    const upsertRes = await upsertImportedProducts(syncItems, false);
    assert.equal(upsertRes.imported, 1);

    const [storedProduct] = await db
      .select()
      .from(products)
      .where(eq(products.slug, testSyncSlug))
      .limit(1);
    assert.ok(storedProduct, "Synced product should be persisted");
    assert.equal(storedProduct.externalStock, 7);
    assert.equal(storedProduct.descriptionEn, "✅ Unicode description survives catalog sync");
    assert.ok(storedProduct.stockSyncedAt instanceof Date, "stockSyncedAt should be recorded");
  } finally {
    await db.delete(products).where(eq(products.slug, testSyncSlug));
  }

  // 4. End-to-end DB idempotency test for processPaymentWebhookEvent
  const testOrderId = `test_ord_${crypto.randomUUID()}`;
  const testOrderNumber = `GS-TEST-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const productId = "prod_steam_20";

  const [beforeStock] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(codeInventory)
    .where(sql`${codeInventory.productId} = ${productId} AND ${codeInventory.status} = 'available'`);

  assert.ok((beforeStock?.count ?? 0) >= 2, "Need at least 2 seeded codes for idempotency check");

  await db.insert(orders).values({
    id: testOrderId,
    orderNumber: testOrderNumber,
    customerEmail: "test-idempotency@grenshop.local",
    productId,
    quantity: 2,
    unitPriceCents: 2050,
    totalPriceCents: 4100,
    currency: "USDT",
    network: "TRC20",
    paymentProvider: "sandbox",
    providerPaymentId: `sbx_${testOrderId}`,
    payAddress: "TSandboxTEST",
    payAmount: "41.00",
    paymentStatus: "pending",
    fulfillmentStatus: "unfulfilled",
    idempotencyKey: `idem_${testOrderId}`,
    expiresAt: new Date(Date.now() + 1800_000),
  });

  try {
    const first = await processPaymentWebhookEvent({
      provider: "sandbox",
      orderId: testOrderId,
      externalEventId: "evt_1",
      status: "confirmed",
      rawPayload: { test: 1 },
    });
    assert.equal(first.found, true);
    assert.equal(first.alreadyFulfilled, false);
    assert.equal(first.fulfillmentStatus, "fulfilled");
    assert.equal(first.claimedCodesCount, 2);

    const second = await processPaymentWebhookEvent({
      provider: "sandbox",
      orderId: testOrderId,
      externalEventId: "evt_2",
      status: "confirmed",
      rawPayload: { test: 2 },
    });
    assert.equal(second.found, true);
    assert.equal(second.alreadyFulfilled, true);
    assert.equal(second.claimedCodesCount, 0);

    const claimed = await db
      .select()
      .from(codeInventory)
      .where(eq(codeInventory.orderId, testOrderId));
    assert.equal(claimed.length, 2, "Duplicate webhook must never claim extra codes");
  } finally {
    // Restore claimed codes and delete temporary test order/events.
    await db
      .update(codeInventory)
      .set({ status: "available", orderId: null, deliveredAt: null })
      .where(eq(codeInventory.orderId, testOrderId));
    await db.delete(paymentEvents).where(eq(paymentEvents.orderId, testOrderId));
    await db.delete(orders).where(eq(orders.id, testOrderId));
  }

  // 5. Bulk catalog update (status, category, delivery, featured, price adjustments)
  const bulkIds = [`prod_bulk_a_${Date.now()}`, `prod_bulk_b_${Date.now()}`];
  await db.insert(products).values([
    {
      id: bulkIds[0],
      slug: `test-bulk-a-${Date.now()}`,
      category: "gift_cards",
      titleEn: "Bulk Test A",
      titlePt: "Bulk Test A PT",
      summaryEn: "Summary A",
      summaryPt: "Resumo A",
      descriptionEn: "Description A",
      descriptionPt: "Descricao A",
      region: "Global",
      denomination: "$10",
      priceCents: 1000,
      fulfillmentMode: "manual_queue",
      deliveryEstimateEn: "5 min",
      deliveryEstimatePt: "5 min",
      active: false,
      featured: false,
    },
    {
      id: bulkIds[1],
      slug: `test-bulk-b-${Date.now()}`,
      category: "gift_cards",
      titleEn: "Bulk Test B",
      titlePt: "Bulk Test B PT",
      summaryEn: "Summary B",
      summaryPt: "Resumo B",
      descriptionEn: "Description B",
      descriptionPt: "Descricao B",
      region: "Global",
      denomination: "$20",
      priceCents: 2000,
      fulfillmentMode: "manual_queue",
      deliveryEstimateEn: "5 min",
      deliveryEstimatePt: "5 min",
      active: false,
      featured: false,
    },
  ]);

  try {
    const metaRes = await applyBulkCatalogUpdate({
      productIds: bulkIds,
      active: true,
      featured: true,
      category: "software_licenses",
      fulfillmentMode: "instant_code",
      priceAction: { mode: "adjust_percent", percent: 10 },
    });
    assert.equal(metaRes.updatedCount, 2);

    const afterPercent = await db
      .select()
      .from(products)
      .where(inArray(products.id, bulkIds));
    const mapAfterPercent = new Map(afterPercent.map((r) => [r.id, r]));
    assert.equal(mapAfterPercent.get(bulkIds[0])?.active, true);
    assert.equal(mapAfterPercent.get(bulkIds[0])?.featured, true);
    assert.equal(mapAfterPercent.get(bulkIds[0])?.category, "software_licenses");
    assert.equal(mapAfterPercent.get(bulkIds[0])?.fulfillmentMode, "instant_code");
    assert.equal(mapAfterPercent.get(bulkIds[0])?.priceCents, 1100);
    assert.equal(mapAfterPercent.get(bulkIds[1])?.priceCents, 2200);

    await applyBulkCatalogUpdate({
      productIds: bulkIds,
      priceAction: { mode: "adjust_cents", deltaCents: -50 },
    });
    const afterDelta = await db
      .select()
      .from(products)
      .where(inArray(products.id, bulkIds));
    const mapAfterDelta = new Map(afterDelta.map((r) => [r.id, r]));
    assert.equal(mapAfterDelta.get(bulkIds[0])?.priceCents, 1050);
    assert.equal(mapAfterDelta.get(bulkIds[1])?.priceCents, 2150);

    await applyBulkCatalogUpdate({
      productIds: bulkIds,
      priceAction: { mode: "set_cents", valueCents: 25 },
    });
    await applyBulkCatalogUpdate({
      productIds: bulkIds,
      priceAction: { mode: "adjust_cents", deltaCents: -100 },
    });
    const afterClamp = await db
      .select()
      .from(products)
      .where(inArray(products.id, bulkIds));
    assert.equal(afterClamp[0]?.priceCents, 1);
    assert.equal(afterClamp[1]?.priceCents, 1);
  } finally {
    await db.delete(products).where(inArray(products.id, bulkIds));
  }

  console.log("All core checks passed (money, signatures, DB idempotency, bulk catalog).");
}

runTests()
  .catch((err) => {
    console.error("Test failure:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
