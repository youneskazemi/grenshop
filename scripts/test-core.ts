import assert from "node:assert/strict";
import crypto from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db, pool } from "../src/db";
import {
  codeInventory,
  orders,
  paymentEvents,
  products,
  user,
  walletTopups,
  walletTransactions,
} from "../src/db/schema";
import {
  applyBulkCatalogUpdate,
  SafeImageUrlSchema,
} from "../src/lib/admin-catalog";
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
import {
  buildPageNumbers,
  classifyProduct,
  cleanProductTitle,
  extractAccessType,
  extractDevices,
  extractQuota,
  matchesPriceBucket,
  parseProductDescription,
} from "../src/lib/product-catalog-meta";
import {
  adjustUserWalletBalance,
  createAndPayOrderWithWallet,
  createWalletTopup,
  getUserWalletBalance,
  processWalletTopupWebhookEvent,
  refundOrderToWallet,
  WalletError,
} from "../src/lib/wallet/service";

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

    assert.equal(
      SafeImageUrlSchema.parse("https://example.com/claude.png"),
      "https://example.com/claude.png"
    );
    assert.equal(
      SafeImageUrlSchema.parse("/images/claude.png"),
      "/images/claude.png"
    );
    assert.equal(SafeImageUrlSchema.parse(""), null);
    assert.equal(SafeImageUrlSchema.parse(null), null);
    assert.equal(
      SafeImageUrlSchema.safeParse("javascript:alert(1)").success,
      false
    );
    assert.equal(
      SafeImageUrlSchema.safeParse("http://example.com/x.png").success,
      false
    );
    assert.equal(
      SafeImageUrlSchema.safeParse("//evil.com/x.png").success,
      false
    );

    await applyBulkCatalogUpdate({
      productIds: bulkIds,
      imageUrl: "/images/test-bulk.png",
    });
    const afterImageSet = await db
      .select()
      .from(products)
      .where(inArray(products.id, bulkIds));
    assert.equal(afterImageSet[0]?.imageUrl, "/images/test-bulk.png");
    assert.equal(afterImageSet[1]?.imageUrl, "/images/test-bulk.png");

    await applyBulkCatalogUpdate({
      productIds: bulkIds,
      imageUrl: null,
    });
    const afterImageClear = await db
      .select()
      .from(products)
      .where(inArray(products.id, bulkIds));
    assert.equal(afterImageClear[0]?.imageUrl, null);
    assert.equal(afterImageClear[1]?.imageUrl, null);
  } finally {
    await db.delete(products).where(inArray(products.id, bulkIds));
  }

  // 6. Storefront product classification, title cleanup, price buckets, and pagination
  assert.equal(
    cleanProductTitle("💎 LINK GEMINI AI PLUS 6 MONTHS no warranty"),
    "LINK GEMINI AI PLUS 6 MONTHS no warranty"
  );

  const gmailTrial = classifyProduct({
    titleEn: "🔥GMAIL READY TRIAL GPT, YTB PRE, CAPCUT",
    category: "software_licenses",
  });
  assert.equal(gmailTrial.brandId, "gmail");
  assert.equal(gmailTrial.collection, "cloud_accounts");

  const gmailYt = classifyProduct({
    titleEn: "Gmail has YouTube trial - 24h login warranty",
    category: "software_licenses",
  });
  assert.equal(gmailYt.brandId, "gmail");
  assert.equal(gmailYt.collection, "cloud_accounts");
  assert.equal(gmailYt.warrantyTier, "limited");
  assert.equal(gmailYt.warrantyLabelEn, "24h warranty");

  const capcut = classifyProduct({
    titleEn: "🔥 CapCut Pro VIP 3 Months - full warranty",
    category: "software_licenses",
  });
  assert.equal(capcut.brandId, "capcut");
  assert.equal(capcut.collection, "design_editing");
  assert.equal(capcut.duration, "3 Months");
  assert.equal(capcut.warrantyTier, "full");

  const museUltra = classifyProduct({
    titleEn:
      "💎 VIP ULTRA 1 PRO. Create unlimited photo videos for 1 day with full warranty",
    category: "software_licenses",
  });
  assert.equal(museUltra.brandId, "muse_ai");
  assert.equal(museUltra.collection, "ai_media");
  assert.equal(museUltra.duration, "1 Day");
  assert.equal(museUltra.warrantyTier, "full");

  const claudeApi = classifyProduct({
    titleEn: "10M Credit API Claude 1 Month - full warranty",
    category: "software_licenses",
  });
  assert.equal(claudeApi.brandId, "claude");
  assert.equal(claudeApi.collection, "ai_tools");
  assert.equal(claudeApi.duration, "1 Month");
  assert.equal(claudeApi.warrantyTier, "full");

  const kaspersky = classifyProduct({
    titleEn: "KASPERSKY PLUS + VPN 1 YEAR (300-day warranty)",
    category: "software_licenses",
  });
  assert.equal(kaspersky.brandId, "kaspersky");
  assert.equal(kaspersky.collection, "vpn_security");
  assert.equal(kaspersky.duration, "1 Year");
  assert.equal(kaspersky.warrantyTier, "limited");
  assert.equal(kaspersky.warrantyLabelEn, "300d warranty");

  const netflix = classifyProduct({
    titleEn: "Netflix Premium Extra 30 Days full warranty",
    category: "software_licenses",
  });
  assert.equal(netflix.brandId, "netflix");
  assert.equal(netflix.collection, "streaming");
  assert.equal(netflix.duration, "30 Days");

  const office = classifyProduct({
    titleEn: "Key Office 2024 Pro Plus Permanent, 7-day warranty",
    category: "software_licenses",
  });
  assert.equal(office.brandId, "microsoft_365");
  assert.equal(office.collection, "software_office");
  assert.equal(office.duration, "Permanent");
  assert.equal(office.warrantyTier, "limited");

  const steam = classifyProduct({
    titleEn: "Steam Global $20 Gift Card",
    category: "gift_cards",
    denomination: "$20 USD",
  });
  assert.equal(steam.brandId, "steam");
  assert.equal(steam.collection, "gift_cards");

  assert.equal(matchesPriceBucket(199, "under_2"), true);
  assert.equal(matchesPriceBucket(200, "under_2"), false);
  assert.equal(matchesPriceBucket(200, "2_to_5"), true);
  assert.equal(matchesPriceBucket(500, "5_to_15"), true);
  assert.equal(matchesPriceBucket(1500, "15_plus"), true);

  assert.deepEqual(buildPageNumbers(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(buildPageNumbers(1, 12), [1, 2, "ellipsis", 12]);
  assert.deepEqual(buildPageNumbers(6, 12), [
    1,
    "ellipsis",
    5,
    6,
    7,
    "ellipsis",
    12,
  ]);
  assert.deepEqual(buildPageNumbers(12, 12), [1, "ellipsis", 11, 12]);

  // 7. Quota, devices, access type & description parser
  assert.equal(
    extractQuota("10M Credit API Claude 1 Month - full warranty"),
    "10M credits"
  );
  assert.equal(
    extractAccessType(
      "10M Credit API Claude 1 Month - full warranty",
      "software_licenses"
    ),
    "api_credits"
  );
  assert.equal(
    extractDevices("Meitu SVIP (5 devices) 7-Day full warranty"),
    "5 devices"
  );
  assert.equal(
    extractQuota("✨ICLOUD SLOT 2TB - 3 Months full warranty"),
    "2TB"
  );
  assert.equal(
    extractAccessType(
      "✨ICLOUD SLOT 2TB - 3 Months full warranty",
      "software_licenses"
    ),
    "invite_slot"
  );

  const parsedApiDesc = parseProductDescription(
    "Base URL: https://gpt.teamsoclo.site/\nModel: claude-opus-4-6, claude-sonnet-4-6\n⚠️READ THE DESCRIPTION CAREFULLY\n⚠️READ THE DESCRIPTION CAREFULLY\nFormat: Email | Pass | 2FA\nTurn on UK VPN\nDO NOT DELETE 2FA"
  );
  assert.equal(parsedApiDesc.deliveryFormat, "Email | Pass | 2FA");
  assert.equal(parsedApiDesc.apiBaseUrl, "https://gpt.teamsoclo.site/");
  assert.deepEqual(parsedApiDesc.apiModels, [
    "claude-opus-4-6",
    "claude-sonnet-4-6",
  ]);
  assert.equal(parsedApiDesc.vpnRequired, true);
  assert.equal(
    parsedApiDesc.warnings.filter((w) =>
      w.toLowerCase().includes("read the description carefully")
    ).length,
    1
  );
  assert.equal(
    parseProductDescription("Turn on UK VPN", true).vpnRequired,
    false
  );

  // 8. End-to-end wallet top-up, wallet checkout, refund & admin adjustments
  const walletUserId = `test_wlt_user_${crypto.randomUUID().slice(0, 8)}`;
  const walletUserEmail = `${walletUserId}@grenshop.local`;
  await db.insert(user).values({
    id: walletUserId,
    name: "Wallet Test User",
    email: walletUserEmail,
    emailVerified: true,
    role: "customer",
    walletBalanceCents: 0,
  });

  let walletOrderId: string | null = null;
  try {
    const topup = await createWalletTopup({
      userId: walletUserId,
      amountCents: 2500,
      network: "BEP20",
      customerEmail: walletUserEmail,
    });
    const topupEvent1 = await processWalletTopupWebhookEvent({
      provider: "sandbox",
      orderId: topup.id,
      externalEventId: "wlt_evt_1",
      status: "confirmed",
      rawPayload: { test: 1 },
    });
    assert.equal(topupEvent1.found, true);
    assert.equal(topupEvent1.alreadyCredited, false);
    assert.equal(topupEvent1.creditedAmountCents, 2500);
    assert.equal(await getUserWalletBalance(walletUserId), 2500);

    const topupEvent2 = await processWalletTopupWebhookEvent({
      provider: "sandbox",
      orderId: topup.id,
      externalEventId: "wlt_evt_2",
      status: "confirmed",
      rawPayload: { test: 2 },
    });
    assert.equal(topupEvent2.found, true);
    assert.equal(topupEvent2.alreadyCredited, true);
    assert.equal(await getUserWalletBalance(walletUserId), 2500);

    const paidWithWallet = await createAndPayOrderWithWallet({
      userId: walletUserId,
      customerEmail: walletUserEmail,
      productId: "prod_steam_20",
      quantity: 1,
    });
    walletOrderId = paidWithWallet.order.id;
    assert.equal(paidWithWallet.order.paymentStatus, "confirmed");
    assert.equal(paidWithWallet.order.fulfillmentStatus, "fulfilled");
    assert.equal(paidWithWallet.order.network, "WALLET");
    assert.equal(paidWithWallet.balanceAfterCents, 450);

    await assert.rejects(
      () =>
        createAndPayOrderWithWallet({
          userId: walletUserId,
          customerEmail: walletUserEmail,
          productId: "prod_steam_20",
          quantity: 1,
        }),
      (err: unknown) =>
        err instanceof WalletError && /Insufficient wallet balance/.test(err.message)
    );
    assert.equal(await getUserWalletBalance(walletUserId), 450);

    const refund1 = await refundOrderToWallet({
      orderId: walletOrderId,
      adminUserId: walletUserId,
      note: "Test refund",
    });
    assert.equal(refund1.alreadyRefunded, false);
    assert.equal(refund1.refundedCents, 2050);
    assert.equal(await getUserWalletBalance(walletUserId), 2500);

    const refund2 = await refundOrderToWallet({
      orderId: walletOrderId,
      adminUserId: walletUserId,
    });
    assert.equal(refund2.alreadyRefunded, true);
    assert.equal(await getUserWalletBalance(walletUserId), 2500);

    const [refundedOrderRow] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, walletOrderId))
      .limit(1);
    assert.equal(refundedOrderRow?.paymentStatus, "refunded");

    const creditRes = await adjustUserWalletBalance({
      userId: walletUserId,
      type: "admin_credit",
      amountCents: 500,
      note: "Bonus credit",
      createdByUserId: walletUserId,
      idempotencyKey: `wlt_adj_c_${walletUserId}`,
    });
    assert.equal(creditRes.balanceCents, 3000);

    const debitRes = await adjustUserWalletBalance({
      userId: walletUserId,
      type: "admin_debit",
      amountCents: -1000,
      note: "Adjustment debit",
      createdByUserId: walletUserId,
      idempotencyKey: `wlt_adj_d_${walletUserId}`,
    });
    assert.equal(debitRes.balanceCents, 2000);

    await assert.rejects(
      () =>
        adjustUserWalletBalance({
          userId: walletUserId,
          type: "admin_debit",
          amountCents: -5000,
          note: "Over-debit",
          createdByUserId: walletUserId,
          idempotencyKey: `wlt_adj_over_${walletUserId}`,
        }),
      (err: unknown) =>
        err instanceof WalletError && /Insufficient wallet balance/.test(err.message)
    );
  } finally {
    if (walletOrderId) {
      await db
        .update(codeInventory)
        .set({ status: "available", orderId: null, deliveredAt: null })
        .where(eq(codeInventory.orderId, walletOrderId));
      await db.delete(paymentEvents).where(eq(paymentEvents.orderId, walletOrderId));
      await db.delete(orders).where(eq(orders.id, walletOrderId));
    }
    await db
      .delete(walletTransactions)
      .where(eq(walletTransactions.userId, walletUserId));
    await db.delete(walletTopups).where(eq(walletTopups.userId, walletUserId));
    await db.delete(user).where(eq(user.id, walletUserId));
  }

  console.log(
    "All core checks passed (money, signatures, DB idempotency, bulk catalog, storefront metadata, wallet)."
  );
}

runTests()
  .catch((err) => {
    console.error("Test failure:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
