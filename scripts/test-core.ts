import assert from "node:assert/strict";
import crypto from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db, pool } from "../src/db";
import {
  catalogFeedConfig,
  codeInventory,
  orders,
  paymentEvents,
  paymentMethods,
  productRestockSubscriptions,
  products,
  telegramBotConfig,
  telegramBotSessions,
  telegramChannelPosts,
  telegramChannels,
  user,
  walletTopups,
  walletTransactions,
} from "../src/db/schema";
import {
  applyBulkCatalogUpdate,
  SafeImageUrlSchema,
} from "../src/lib/admin-catalog";
import {
  fulfillCanbosoOrder,
  syncCanbosoOrderStatus,
} from "../src/lib/fulfillment/canboso";
import { processPaymentWebhookEvent } from "../src/lib/fulfillment/service";
import { createCryptoOrder, OrderCreationError } from "../src/lib/orders/create";
import { classifyPaidAmount, formatCentsToUsdt } from "../src/lib/payments/helpers";
import {
  createPaymentMethod,
  deletePaymentMethod,
  listAllPaymentMethods,
  listEnabledPaymentMethods,
  PaymentMethodError,
  resolveEnabledPaymentMethod,
  updatePaymentMethod,
} from "../src/lib/payments/methods";
import {
  computeNowPaymentsSignature,
  NowPaymentsProvider,
} from "../src/lib/payments/nowpayments";
import { SandboxPaymentProvider, signSandboxWebhook } from "../src/lib/payments/sandbox";
import {
  CanbosoApiError,
  computeRetailPriceCents,
  fetchCanbosoBalance,
  redactCanbosoSecrets,
  resetCanbosoRateLimitStateForTests,
  validateOrderSupplierInputs,
} from "../src/lib/suppliers/canboso";
import { auth } from "../src/lib/auth";
import {
  computeTelegramHash,
  computeTelegramWebAppHash,
  verifyTelegramLogin,
  verifyTelegramWebAppInitData,
} from "../src/lib/telegram-auth";
import { getLocaleDir, routing } from "../src/i18n/routing";
import {
  getBotCommands,
  getBotDict,
  matchReplyButton,
  normalizeBotLocale,
  SUPPORTED_BOT_LOCALES,
} from "../src/lib/telegram/i18n";
import { verifyTelegramWebhookSecret } from "../src/lib/telegram/api";
import { formatDropAnnouncement, formatDropCaption, formatDropText, getDropCaptionLength, getDropChannelMessageIds, getDropClaimUrl } from "../src/lib/telegram/free-drop-types";
import { handleTelegramUpdate } from "../src/lib/telegram/bot";
import { normalizeRequiredChannel } from "../src/lib/telegram/channel-types";
import { verifyRequiredChannelAccess } from "../src/lib/telegram/required-channels";
import {
  checkAndNotifyLowCanbosoBalance,
  escapeTelegramHtml,
  notifyAdminsTelegram,
  redactTelegramToken,
  sendTelegramMessage,
} from "../src/lib/telegram/notify";
import {
  getTelegramBotConfig,
  saveRequiredChannels,
  saveTelegramBotConfig,
} from "../src/lib/telegram/config";
import {
  computeStockDiffEvents,
  dispatchStockAlertEvents,
  formatBotStockAlert,
  isSubscribedToRestock,
  sendBotAnnouncementBroadcast,
  type StockSnapshotRow,
} from "../src/lib/telegram/stock-alerts";
import { saveStockAlertSettings } from "../src/lib/catalog-sync";
import {
  deleteChannelMediaIfUnused,
  isValidSafeMediaFilename,
  readChannelMediaFile,
  saveChannelMediaBuffer,
} from "../src/lib/telegram/channel-media";
import {
  bulkImportChannelPosts,
  computeNextSlotDates,
  createChannel,
  createChannelPost,
  deleteChannel,
  deleteChannelPost,
  normalizeChannelChatId,
  normalizeSlotTimes,
  parseBulkPostsInput,
  processDueChannelPosts,
  renderChannelPostContent,
} from "../src/lib/telegram/channel-scheduler";
import { ensureTelegramUser } from "../src/lib/telegram/user";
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
  const claimUrl = getDropClaimUrl("grenshopify_bot", "b7f9ca09-5206-4938-83ee-445baa7d771f");
  assert.equal(claimUrl, "https://t.me/grenshopify_bot?start=drop_b7f9ca09-5206-4938-83ee-445baa7d771f");
  assert.equal(formatDropAnnouncement("**Free** & <raw> *kit* `code`", claimUrl), `<b>Free</b> &amp; &lt;raw&gt; <i>kit</i> <code>code</code>\n\n${claimUrl}`);
  assert.throws(() => formatDropAnnouncement("&".repeat(900), claimUrl), /Shorten the announcement/);
  assert.equal(formatDropText("**Start** *here* `run` __new__ ~~old~~ <raw> &"), "<b>Start</b> <i>here</i> <code>run</code> <u>new</u> <s>old</s> &lt;raw&gt; &amp;");
  assert.equal(formatDropCaption("**Free** & <raw>", claimUrl), `<b>Free</b> &amp; &lt;raw&gt;\n\n${claimUrl}`);
  assert.equal(formatDropCaption("**Free**", claimUrl, "Claim <kit>"), `<b>Free</b>\n\n<a href="${claimUrl}">Claim &lt;kit&gt;</a>`);
  const longestCaption = "&".repeat(1024 - claimUrl.length - 2);
  assert.equal(getDropCaptionLength(`**${longestCaption}**`, claimUrl), 1024);
  assert.ok(formatDropCaption(`**${longestCaption}**`, claimUrl).includes("&amp;"));
  assert.throws(() => formatDropCaption(`${longestCaption}x`, claimUrl), /1,024 characters/);
  const deadline = new Date("2030-01-02T03:04:00Z");
  assert.match(formatDropCaption("**Free**", claimUrl, "Claim", deadline), /<tg-time unix="1893553440" format="r">2030-01-02 03:04 UTC<\/tg-time>/);
  assert.throws(() => formatDropCaption(longestCaption, claimUrl, undefined, deadline), /1,024 characters/);
  assert.deepEqual(getDropChannelMessageIds({ status: "published", gallerySent: true, announcementMessageId: 10, publishedMessageIds: [10, 11] }), [10, 11]);
  assert.equal(getDropChannelMessageIds({ status: "published", gallerySent: true, announcementMessageId: 10 }), null);
  assert.deepEqual(getDropChannelMessageIds({ status: "published", gallerySent: false, announcementMessageId: 10 }), [10]);
  assert.deepEqual(getDropChannelMessageIds({ status: "draft", gallerySent: false, announcementMessageId: null }), []);
  // Prevent sections 1-9 from sending real Telegram DMs or background syncs during automated tests.
  const prevTelegramBotToken = process.env.TELEGRAM_BOT_TOKEN;
  const prevAdminTelegramIds = process.env.ADMIN_TELEGRAM_IDS;
  const prevDisableBgSync = process.env.DISABLE_BACKGROUND_CATALOG_SYNC;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_REQUIRED_CHANNELS;
  process.env.DISABLE_BACKGROUND_CATALOG_SYNC = "1";

  try {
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

  // 3c-2. Canboso pricing markup, all 3 product types, nullable stock & secret redaction
  assert.equal(computeRetailPriceCents(40, 35, 50), 90);
  assert.equal(computeRetailPriceCents(349, 35, 50), 471);
  assert.equal(computeRetailPriceCents(1000, 35, 50), 1350);
  assert.equal(
    redactCanbosoSecrets("GET https://canboso.com/api?key=tgb_secret123 failed"),
    "GET https://canboso.com/api?key=[REDACTED] failed"
  );
  assert.equal(
    redactCanbosoSecrets("Token tgb_secret123 failed"),
    "Token tgb_[REDACTED] failed"
  );

  const supplierProduct = {
    productId: "64f0c0f2b90c2b4c5a123456",
    productType: "account",
    name: "Sample Software License",
    price: { amount: 3.49, currency: "USD" },
    availability: { available: 0 },
    purchaseRequirements: {},
  };
  const supplierFeed = {
    success: true,
    walletCurrency: "USD",
    products: [supplierProduct],
  };
  const canbosoParsed = parseCatalogFeed({
    ...supplierFeed,
    products: [
      supplierProduct,
      {
        ...supplierProduct,
        productId: "slot_chatgpt_business",
        productType: "slot",
        name: "ChatGPT Business Slot",
        availability: { available: null },
        purchaseRequirements: {
          customerEmail: true,
          slotMonths: true,
          quantityFixed: 1,
          allowedMonths: [1, 3, 6, 12],
        },
      },
      {
        ...supplierProduct,
        productId: "64f0c0f2b90c2b4c5a654322",
        productType: "upgrade_account",
        name: "Spotify Upgrade",
        availability: { available: 12 },
        purchaseRequirements: { customerAccounts: true },
      },
    ],
  });
  assert.equal(canbosoParsed.length, 3);
  const [supplierItem, slotItem, upgradeItem] = canbosoParsed;
  assert.equal(supplierItem.source, "canboso");
  assert.equal(supplierItem.slug, `canboso-${supplierProduct.productId}`);
  assert.equal(supplierItem.titleEn, supplierProduct.name);
  assert.equal(supplierItem.supplierPriceCents, 349);
  assert.equal(supplierItem.priceCents, 471);
  assert.equal(supplierItem.externalStock, 0);
  assert.equal(supplierItem.fulfillmentMode, "instant_code");
  assert.equal(slotItem.externalStock, null);
  assert.equal(slotItem.fulfillmentMode, "instant_code");
  assert.equal(slotItem.supplierProductType, "slot");
  assert.equal(upgradeItem.fulfillmentMode, "manual_queue");
  assert.equal(upgradeItem.supplierProductType, "upgrade_account");
  assert.throws(() => parseCatalogFeed({ ...supplierFeed, products: [supplierProduct, supplierProduct] }), /Duplicate Canboso/);
  assert.throws(() => parseCatalogFeed({ ...supplierFeed, products: [{ ...supplierProduct, price: { amount: 3.49, currency: "VND" } }] }));

  // 3c-3. Supplier input validation for slot & upgrade_account
  const slotCheckBadMonths = validateOrderSupplierInputs(
    {
      supplierProvider: "canboso",
      supplierProductId: "slot_chatgpt_business",
      supplierProductType: "slot",
      purchaseRequirements: {
        customerEmail: true,
        slotMonths: true,
        quantityFixed: 1,
        allowedMonths: [1, 3, 6, 12],
      },
    },
    1,
    { customerEmail: "user@example.com", slotMonths: 2 },
    "user@example.com"
  );
  assert.equal(slotCheckBadMonths.ok, false);

  const slotCheckOk = validateOrderSupplierInputs(
    {
      supplierProvider: "canboso",
      supplierProductId: "slot_chatgpt_business",
      supplierProductType: "slot",
      purchaseRequirements: {
        customerEmail: true,
        slotMonths: true,
        quantityFixed: 1,
        allowedMonths: [1, 3, 6, 12],
      },
    },
    1,
    { customerEmail: "invite@example.com", slotMonths: 3 },
    "checkout@example.com"
  );
  assert.equal(slotCheckOk.ok, true);
  if (slotCheckOk.ok) {
    assert.equal(slotCheckOk.priceMultiplier, 3);
    assert.equal(slotCheckOk.normalizedInputs?.customerEmail, "invite@example.com");
  }

  const upgradeDup = validateOrderSupplierInputs(
    {
      supplierProvider: "canboso",
      supplierProductId: "64f0c0f2b90c2b4c5a654322",
      supplierProductType: "upgrade_account",
      purchaseRequirements: { customerAccounts: true },
    },
    2,
    { customerAccounts: ["AccOne", "accone"] },
    "checkout@example.com"
  );
  assert.equal(upgradeDup.ok, false);

  // 3d. DB persistence test for upsertImportedProducts (including priceLocked & admin edits preservation)
  const testSyncSlug = `test-live-sync-${crypto.randomBytes(4).toString("hex")}`;
  const canbosoTestProdId = "abcdef1234567890abcdef12";
  const canbosoTestSlug = `canboso-${canbosoTestProdId}`;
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

    // Canboso priceLocked preservation
    const cbItems1 = parseCatalogFeed({
      success: true,
      walletCurrency: "USD",
      products: [
        {
          productId: canbosoTestProdId,
          name: "Locked Price Test Item",
          productType: "account",
          price: { amount: 2.0, currency: "USD" },
          availability: { available: 5 },
          purchaseRequirements: {},
        },
      ],
    });
    await upsertImportedProducts(cbItems1, false);
    await db
      .update(products)
      .set({
        priceCents: 999,
        priceLocked: true,
        category: "gift_cards",
        featured: true,
        imageUrl: "/images/locked.png",
      })
      .where(eq(products.slug, canbosoTestSlug));

    const cbItems2 = parseCatalogFeed({
      success: true,
      walletCurrency: "USD",
      products: [
        {
          productId: canbosoTestProdId,
          name: "Locked Price Test Item",
          productType: "account",
          price: { amount: 3.0, currency: "USD" },
          availability: { available: 9 },
          purchaseRequirements: {},
        },
      ],
    });
    await upsertImportedProducts(cbItems2, false);
    const [lockedAfter] = await db
      .select()
      .from(products)
      .where(eq(products.slug, canbosoTestSlug))
      .limit(1);
    assert.equal(lockedAfter?.priceCents, 999);
    assert.equal(lockedAfter?.supplierPriceCents, 300);
    assert.equal(lockedAfter?.externalStock, 9);
    assert.equal(lockedAfter?.category, "gift_cards");
    assert.equal(lockedAfter?.featured, true);
    assert.equal(lockedAfter?.imageUrl, "/images/locked.png");
  } finally {
    await db.delete(products).where(eq(products.slug, testSyncSlug));
    await db.delete(products).where(eq(products.slug, canbosoTestSlug));
  }

  // 4. End-to-end DB idempotency test for processPaymentWebhookEvent
  const testOrderId = `test_ord_${crypto.randomUUID()}`;
  const testOrderNumber = `GS-TEST-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const productId = `test_product_${crypto.randomUUID()}`;
  await db.insert(products).values({
    id: productId,
    slug: productId,
    category: "gift_cards",
    titleEn: "Webhook test product",
    titlePt: "Webhook test product",
    summaryEn: "Test fixture",
    summaryPt: "Test fixture",
    descriptionEn: "Test fixture",
    descriptionPt: "Test fixture",
    region: "Global",
    denomination: "$20",
    priceCents: 2050,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant",
    deliveryEstimatePt: "Instant",
    active: false,
  });

  try {
    await db.insert(codeInventory).values(
      [1, 2].map((n) => ({
        id: crypto.randomUUID(),
        productId,
        codeValue: `${productId}_${n}`,
        status: "available" as const,
      }))
    );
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
    await db.delete(codeInventory).where(eq(codeInventory.productId, productId));
    await db.delete(paymentEvents).where(eq(paymentEvents.orderId, testOrderId));
    await db.delete(orders).where(eq(orders.id, testOrderId));
    await db.delete(products).where(eq(products.id, productId));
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
  const walletTestProdId = `test_wlt_prod_${crypto.randomUUID().slice(0, 8)}`;
  const walletTestCodeId = `test_wlt_code_${crypto.randomUUID().slice(0, 8)}`;
  await db.insert(user).values({
    id: walletUserId,
    name: "Wallet Test User",
    email: walletUserEmail,
    emailVerified: true,
    role: "customer",
    walletBalanceCents: 0,
  });
  await db.insert(products).values({
    id: walletTestProdId,
    slug: `test-wallet-item-${Date.now()}`,
    category: "gift_cards",
    titleEn: "Wallet Test Card $20.50",
    titlePt: "Wallet Test Card $20.50",
    summaryEn: "Test",
    summaryPt: "Test",
    descriptionEn: "Test",
    descriptionPt: "Test",
    region: "Global",
    denomination: "$20.50",
    priceCents: 2050,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant",
    deliveryEstimatePt: "Imediato",
    active: true,
  });
  await db.insert(codeInventory).values({
    id: walletTestCodeId,
    productId: walletTestProdId,
    codeValue: "TEST-WALLET-CODE-2050",
    status: "available",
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
      productId: walletTestProdId,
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
          productId: walletTestProdId,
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
    await db.delete(codeInventory).where(eq(codeInventory.id, walletTestCodeId));
    await db.delete(products).where(eq(products.id, walletTestProdId));
    await db.delete(user).where(eq(user.id, walletUserId));
  }

  // 9. Canboso fulfillment (mocked fetchImpl), status sync & 429 circuit breaker
  resetCanbosoRateLimitStateForTests();
  const prevCanbosoKey = process.env.CANBOSO_API_KEY;
  process.env.CANBOSO_API_KEY = "tgb_test_mock_key_00000000";

  // 9a. 429 circuit breaker test
  let cbHttpCalls = 0;
  const mock429Fetch = (async () => {
    cbHttpCalls++;
    return new Response(
      JSON.stringify({
        success: false,
        code: "RATE_LIMITED",
        message: "Too many requests",
        rateLimit: { scope: "balance_buyer", penaltyLevel: 1, retryAfter: 60 },
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "60",
          "X-RateLimit-Scope": "balance_buyer",
          "X-RateLimit-Penalty-Level": "1",
        },
      }
    );
  }) as typeof fetch;

  await assert.rejects(
    () => fetchCanbosoBalance("tgb_test_mock_key_00000000", { fetchImpl: mock429Fetch }),
    (err: unknown) => err instanceof CanbosoApiError && err.status === 429
  );
  assert.equal(cbHttpCalls, 1);
  // Second call during penalty window must short-circuit without HTTP fetch
  await assert.rejects(
    () => fetchCanbosoBalance("tgb_test_mock_key_00000000", { fetchImpl: mock429Fetch }),
    (err: unknown) => err instanceof CanbosoApiError && err.status === 429
  );
  assert.equal(cbHttpCalls, 1, "Circuit breaker must prevent second HTTP request during 429 window");
  resetCanbosoRateLimitStateForTests();

  // 9b. Canboso account instant fulfillment, idempotency, slot waiting_seller -> sync completed, and 400 fallback
  const cbProdAccId = `prod_cb_acc_${crypto.randomBytes(4).toString("hex")}`;
  const cbProdSlotId = `prod_cb_slot_${crypto.randomBytes(4).toString("hex")}`;
  const cbOrdAccId = `ord_cb_acc_${crypto.randomUUID()}`;
  const cbOrdSlotId = `ord_cb_slot_${crypto.randomUUID()}`;
  const cbOrdFailId = `ord_cb_fail_${crypto.randomUUID()}`;

  await db.insert(products).values([
    {
      id: cbProdAccId,
      slug: `canboso-mock-acc-${Date.now()}`,
      category: "software_licenses",
      titleEn: "Mock Canboso Account",
      titlePt: "Mock Canboso Account",
      summaryEn: "Mock",
      summaryPt: "Mock",
      descriptionEn: "Mock",
      descriptionPt: "Mock",
      region: "Global",
      denomination: "Standard",
      priceCents: 200,
      fulfillmentMode: "instant_code",
      deliveryEstimateEn: "Instant",
      deliveryEstimatePt: "Imediato",
      active: true,
      supplierProvider: "canboso",
      supplierProductId: "64f0c0f2b90c2b4c5a123456",
      supplierProductType: "account",
      supplierPriceCents: 100,
      purchaseRequirements: {},
    },
    {
      id: cbProdSlotId,
      slug: `canboso-mock-slot-${Date.now()}`,
      category: "software_licenses",
      titleEn: "Mock Canboso Slot",
      titlePt: "Mock Canboso Slot",
      summaryEn: "Mock",
      summaryPt: "Mock",
      descriptionEn: "Mock",
      descriptionPt: "Mock",
      region: "Global",
      denomination: "Standard",
      priceCents: 500,
      fulfillmentMode: "manual_queue",
      deliveryEstimateEn: "5 min",
      deliveryEstimatePt: "5 min",
      active: true,
      supplierProvider: "canboso",
      supplierProductId: "64f0c0f2b90c2b4c5a654321",
      supplierProductType: "slot",
      supplierPriceCents: 300,
      purchaseRequirements: { customerEmail: true, quantityFixed: 1 },
    },
  ]);

  await db.insert(orders).values([
    {
      id: cbOrdAccId,
      orderNumber: `GS-CB1-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
      customerEmail: "buyer@example.com",
      productId: cbProdAccId,
      quantity: 1,
      unitPriceCents: 200,
      totalPriceCents: 200,
      currency: "USDT",
      network: "WALLET",
      paymentProvider: "wallet",
      providerPaymentId: `wlt_${cbOrdAccId}`,
      payAddress: "GRENSHOP_WALLET",
      payAmount: "2.00",
      paymentStatus: "confirmed",
      fulfillmentStatus: "manual_pending",
      supplierProvider: "canboso",
      supplierOrderStatus: "queued",
      idempotencyKey: `idem_${cbOrdAccId}`,
      expiresAt: new Date(Date.now() + 600_000),
      paidAt: new Date(),
    },
    {
      id: cbOrdSlotId,
      orderNumber: `GS-CB2-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
      customerEmail: "buyer@example.com",
      productId: cbProdSlotId,
      quantity: 1,
      unitPriceCents: 500,
      totalPriceCents: 500,
      currency: "USDT",
      network: "WALLET",
      paymentProvider: "wallet",
      providerPaymentId: `wlt_${cbOrdSlotId}`,
      payAddress: "GRENSHOP_WALLET",
      payAmount: "5.00",
      paymentStatus: "confirmed",
      fulfillmentStatus: "manual_pending",
      supplierProvider: "canboso",
      supplierOrderStatus: "queued",
      supplierInputs: { customerEmail: "invite@example.com" },
      idempotencyKey: `idem_${cbOrdSlotId}`,
      expiresAt: new Date(Date.now() + 600_000),
      paidAt: new Date(),
    },
    {
      id: cbOrdFailId,
      orderNumber: `GS-CB3-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
      customerEmail: "buyer@example.com",
      productId: cbProdAccId,
      quantity: 1,
      unitPriceCents: 200,
      totalPriceCents: 200,
      currency: "USDT",
      network: "WALLET",
      paymentProvider: "wallet",
      providerPaymentId: `wlt_${cbOrdFailId}`,
      payAddress: "GRENSHOP_WALLET",
      payAmount: "2.00",
      paymentStatus: "confirmed",
      fulfillmentStatus: "manual_pending",
      supplierProvider: "canboso",
      supplierOrderStatus: "queued",
      idempotencyKey: `idem_${cbOrdFailId}`,
      expiresAt: new Date(Date.now() + 600_000),
      paidAt: new Date(),
    },
  ]);

  try {
    let purchaseCalls = 0;
    const mockAccountFetch = (async (_url, init) => {
      purchaseCalls++;
      const headers = init?.headers as Record<string, string>;
      assert.equal(headers["Idempotency-Key"], `grenshop-${cbOrdAccId}`);
      return new Response(
        JSON.stringify({
          success: true,
          lang: "en",
          order: {
            orderCode: "ORDER_MOCK_ACC_1",
            status: "completed",
            productId: "64f0c0f2b90c2b4c5a123456",
            productName: "Mock Canboso Account",
            productType: "account",
            quantity: 1,
            bonusQuantity: 0,
            finalQuantity: 1,
          },
          payment: { amount: 1.0, currency: "USD", balance: 19.0 },
          delivery: {
            accounts: [
              {
                user: "acc@example.com",
                password: "pw_secret_value",
                verifyEmail: "rec@example.com",
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const accRes = await fulfillCanbosoOrder(cbOrdAccId, {
      forceRetry: true,
      fetchImpl: mockAccountFetch,
    });
    assert.equal(accRes.ok, true);
    assert.equal(accRes.status, "fulfilled");
    assert.equal(purchaseCalls, 1);

    // Second call must skip because order already has supplierOrderCode & fulfilled
    const accRes2 = await fulfillCanbosoOrder(cbOrdAccId, {
      forceRetry: true,
      fetchImpl: mockAccountFetch,
    });
    assert.equal(accRes2.skipped, true);
    assert.equal(purchaseCalls, 1);

    const [storedAccOrd] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, cbOrdAccId))
      .limit(1);
    assert.ok(storedAccOrd?.deliveredPayload?.includes("acc@example.com"));
    assert.ok(storedAccOrd?.deliveredPayload?.includes("pw_secret_value"));
    assert.equal(storedAccOrd?.supplierOrderCode, "ORDER_MOCK_ACC_1");
    assert.equal(storedAccOrd?.supplierCostCents, 100);

    // Slot purchase -> paid/waiting_seller, then sync -> completed
    const mockSlotFetch = (async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      assert.equal(parsedBody.customer_email, "invite@example.com");
      assert.equal(parsedBody.slot_months, undefined, "Catalog slot must NOT send slot_months");
      return new Response(
        JSON.stringify({
          success: true,
          lang: "en",
          order: {
            orderCode: "ORDER_MOCK_SLOT_1",
            status: "paid",
            productId: "64f0c0f2b90c2b4c5a654321",
            productName: "Mock Canboso Slot",
            productType: "slot",
            quantity: 1,
            bonusQuantity: 0,
            finalQuantity: 1,
            customerEmail: "invite@example.com",
            fulfillmentStatus: "waiting_seller",
            autoCompleted: false,
          },
          payment: { amount: 3.0, currency: "USD", balance: 16.0 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const slotRes = await fulfillCanbosoOrder(cbOrdSlotId, {
      forceRetry: true,
      fetchImpl: mockSlotFetch,
    });
    assert.equal(slotRes.ok, true);
    assert.equal(slotRes.status, "manual_pending");

    const mockOrderLookupFetch = (async () =>
      new Response(
        JSON.stringify({
          success: true,
          orders: [
            {
              orderCode: "ORDER_MOCK_SLOT_1",
              productName: "Mock Canboso Slot",
              status: "completed",
              quantity: 1,
              payment: { amount: 3.0, currency: "USD" },
              createdAt: "2026-12-11T00:00:00.000Z",
              paidAt: "2026-12-11T00:00:00.000Z",
              deliveredAt: "2026-12-11T00:05:00.000Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    const syncRes = await syncCanbosoOrderStatus(cbOrdSlotId, {
      force: true,
      fetchImpl: mockOrderLookupFetch,
    });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.fulfillmentStatus, "fulfilled");

    // 400 Insufficient Canboso wallet balance fallback + secret redaction
    const mock400Fetch = (async () =>
      new Response(
        JSON.stringify({
          success: false,
          lang: "en",
          message: "Wallet balance is not enough for key=tgb_test_mock_key_00000000",
          payment: { currency: "USD", balance: 0 },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    const failRes = await fulfillCanbosoOrder(cbOrdFailId, {
      forceRetry: true,
      fetchImpl: mock400Fetch,
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, "manual_pending");
    const [storedFailOrd] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, cbOrdFailId))
      .limit(1);
    assert.equal(storedFailOrd?.supplierOrderStatus, "failed");
    assert.ok(storedFailOrd?.supplierError?.includes("[REDACTED]"));
    assert.ok(!storedFailOrd?.supplierError?.includes("tgb_test_mock_key_00000000"));
  } finally {
    resetCanbosoRateLimitStateForTests();
    if (prevCanbosoKey !== undefined) {
      process.env.CANBOSO_API_KEY = prevCanbosoKey;
    } else {
      delete process.env.CANBOSO_API_KEY;
    }
    await db
      .delete(paymentEvents)
      .where(inArray(paymentEvents.orderId, [cbOrdAccId, cbOrdSlotId, cbOrdFailId]));
    await db
      .delete(orders)
      .where(inArray(orders.id, [cbOrdAccId, cbOrdSlotId, cbOrdFailId]));
    await db
      .delete(products)
      .where(inArray(products.id, [cbProdAccId, cbProdSlotId]));
  }

  // 10. Telegram notifications & Canboso low-balance alert cooldown/reset
  assert.equal(
    escapeTelegramHtml(`Order <A&B> "ok"`),
    `Order &lt;A&amp;B&gt; "ok"`
  );
  assert.equal(
    redactTelegramToken("https://api.telegram.org/bot123456:ABC_xyz-9/sendMessage"),
    "https://api.telegram.org/bot[REDACTED]/sendMessage"
  );

  process.env.TELEGRAM_BOT_TOKEN = "123456:MOCK_TELEGRAM_TOKEN";
  process.env.ADMIN_TELEGRAM_IDS = "999000111";

  let tgCalls = 0;
  const mockTgOkFetch = (async () => {
    tgCalls++;
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const mockTg403Fetch = (async () =>
    new Response(
      JSON.stringify({
        ok: false,
        description: "Forbidden: bot was blocked by the user",
      }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    )) as typeof fetch;

  const tgOkRes = await sendTelegramMessage("999000111", "<b>Test</b>", {
    fetchImpl: mockTgOkFetch,
  });
  assert.equal(tgOkRes.ok, true);
  assert.equal(tgCalls, 1);

  const tg403Res = await sendTelegramMessage("999000111", "<b>Test</b>", {
    fetchImpl: mockTg403Fetch,
  });
  assert.equal(tg403Res.ok, false);
  assert.equal(tg403Res.blockedByUser, true);

  const [prevFeedRow] = await db
    .select()
    .from(catalogFeedConfig)
    .where(eq(catalogFeedConfig.id, "default"))
    .limit(1);

  try {
    await db
      .insert(catalogFeedConfig)
      .values({
        id: "default",
        feedUrl: "https://canboso.com/api/v2/telegram-buyer/products",
        lowBalanceThresholdCents: 2000,
        lastLowBalanceAlertAt: null,
      })
      .onConflictDoUpdate({
        target: catalogFeedConfig.id,
        set: {
          lowBalanceThresholdCents: 2000,
          lastLowBalanceAlertAt: null,
        },
      });

    tgCalls = 0;
    const drop1 = await checkAndNotifyLowCanbosoBalance({
      balanceUsd: 12.5,
      currency: "USD",
      reason: "Test drop 1",
      fetchImpl: mockTgOkFetch,
    });
    assert.equal(drop1.isLow, true);
    assert.equal(drop1.alerted, true);
    assert.equal(tgCalls, 1);

    // Second drop within 6h cooldown must NOT send duplicate DM
    const drop2 = await checkAndNotifyLowCanbosoBalance({
      balanceUsd: 10.0,
      currency: "USD",
      reason: "Test drop 2",
      fetchImpl: mockTgOkFetch,
    });
    assert.equal(drop2.isLow, true);
    assert.equal(drop2.alerted, false);
    assert.equal(tgCalls, 1);

    // Recovery above threshold clears cooldown
    const recover = await checkAndNotifyLowCanbosoBalance({
      balanceUsd: 35.0,
      currency: "USD",
      fetchImpl: mockTgOkFetch,
    });
    assert.equal(recover.isLow, false);
    assert.equal(recover.alerted, false);

    // Next drop after recovery alerts again
    const drop3 = await checkAndNotifyLowCanbosoBalance({
      balanceUsd: 18.0,
      currency: "USD",
      reason: "Test drop 3",
      fetchImpl: mockTgOkFetch,
    });
    assert.equal(drop3.isLow, true);
    assert.equal(drop3.alerted, true);
    assert.equal(tgCalls, 2);
  } finally {
    if (prevFeedRow) {
      await db
        .update(catalogFeedConfig)
        .set({
          lowBalanceThresholdCents: prevFeedRow.lowBalanceThresholdCents,
          lastLowBalanceAlertAt: prevFeedRow.lastLowBalanceAlertAt,
        })
        .where(eq(catalogFeedConfig.id, "default"));
    } else {
      await db
        .delete(catalogFeedConfig)
        .where(eq(catalogFeedConfig.id, "default"));
    }
  }

  // 11. Full Telegram Bot flow (webhook secret, unified identity, catalog, wallet checkout, slot crypto QR, admin gate)
  const prevWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const prevPaymentProvider = process.env.PAYMENT_PROVIDER;
  process.env.TELEGRAM_WEBHOOK_SECRET = "test_webhook_secret_abcdef_123456";
  process.env.PAYMENT_PROVIDER = "sandbox";

  assert.equal(verifyTelegramWebhookSecret("test_webhook_secret_abcdef_123456"), true);
  assert.equal(verifyTelegramWebhookSecret("wrong_secret"), false);
  assert.equal(verifyTelegramWebhookSecret(null), false);

  const botTestTgId = String(900000000 + Math.floor(Math.random() * 90000000));
  const botAdminTgId = String(910000000 + Math.floor(Math.random() * 80000000));
  process.env.ADMIN_TELEGRAM_IDS = botAdminTgId;

  const botInstantProdId = `prod_bot_inst_${crypto.randomBytes(4).toString("hex")}`;
  const botInstantCodeId = `code_bot_inst_${crypto.randomBytes(4).toString("hex")}`;
  const botSlotProdId = `prod_bot_slot_${crypto.randomBytes(4).toString("hex")}`;
  const botDbUser = await ensureTelegramUser({
    id: Number(botTestTgId),
    first_name: "Bot",
    last_name: "Buyer",
    username: "bot_buyer",
    language_code: "en",
  });
  const botDbUserAgain = await ensureTelegramUser({
    id: Number(botTestTgId),
    first_name: "Bot",
    last_name: "Buyer",
    username: "bot_buyer",
    language_code: "en",
  });
  assert.equal(botDbUser.id, botDbUserAgain.id);

  await db
    .update(user)
    .set({ walletBalanceCents: 2000 })
    .where(eq(user.id, botDbUser.id));

  await db.insert(products).values([
    {
      id: botInstantProdId,
      slug: `bot-steam-5-${Date.now()}`,
      category: "gift_cards",
      titleEn: "Bot Test Steam $5 Gift Card",
      titlePt: "Bot Test Steam $5 Gift Card",
      summaryEn: "Instant code",
      summaryPt: "Codigo imediato",
      descriptionEn: "Instant test card",
      descriptionPt: "Instant test card",
      region: "Global",
      denomination: "$5",
      priceCents: 550,
      fulfillmentMode: "instant_code",
      deliveryEstimateEn: "Instant",
      deliveryEstimatePt: "Imediato",
      active: true,
    },
    {
      id: botSlotProdId,
      slug: `canboso-bot-slot-${Date.now()}`,
      category: "software_licenses",
      titleEn: "Bot Test Canva Slot 1 Year",
      titlePt: "Bot Test Canva Slot 1 Year",
      summaryEn: "Invite slot",
      summaryPt: "Slot de convite",
      descriptionEn: "Invite slot test",
      descriptionPt: "Invite slot test",
      region: "Global",
      denomination: "Standard",
      priceCents: 400,
      fulfillmentMode: "manual_queue",
      deliveryEstimateEn: "5 min",
      deliveryEstimatePt: "5 min",
      active: true,
      externalStock: 10,
      supplierProvider: "canboso",
      supplierProductId: "6ac2eac658fd0139bbf4682e",
      supplierProductType: "slot",
      supplierPriceCents: 278,
      purchaseRequirements: { customerEmail: true, quantityFixed: 1 },
    },
  ]);

  await db.insert(codeInventory).values({
    id: botInstantCodeId,
    productId: botInstantProdId,
    codeValue: "STEAM-BOT-TEST-9999",
    status: "available",
  });

  const capturedTgCalls: {
    method: string;
    bodyText?: string;
    isPhoto?: boolean;
  }[] = [];

  const mockBotFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = String(input);
    const method = urlStr.split("/").pop() ?? "";
    const isPhoto = method === "sendPhoto";
    const bodyText =
      typeof init?.body === "string" ? init.body : undefined;
    capturedTgCalls.push({ method, bodyText, isPhoto });

    if (bodyText) {
      const parsed = JSON.parse(bodyText) as {
        reply_markup?: { inline_keyboard?: { callback_data?: string }[][] };
      };
      const rows = parsed.reply_markup?.inline_keyboard ?? [];
      for (const row of rows) {
        for (const btn of row) {
          if (btn.callback_data) {
            assert.ok(
              Buffer.byteLength(btn.callback_data, "utf8") <= 64,
              `callback_data exceeds 64 bytes: ${btn.callback_data}`
            );
          }
        }
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        result:
          method === "answerCallbackQuery"
            ? true
            : { message_id: 42, chat: { id: Number(botTestTgId), type: "private" }, date: 1 },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  const mkMsgUpdate = (tgId: string, msgText: string) => ({
    update_id: 1,
    message: {
      message_id: 10,
      chat: { id: Number(tgId), type: "private" as const },
      date: Math.floor(Date.now() / 1000),
      from: {
        id: Number(tgId),
        first_name: "Bot",
        last_name: "Buyer",
        username: "bot_buyer",
        language_code: "en",
      },
      text: msgText,
    },
  });

  const mkCbUpdate = (tgId: string, cbData: string) => ({
    update_id: 2,
    callback_query: {
      id: `cbq_${Date.now()}`,
      from: {
        id: Number(tgId),
        first_name: "Bot",
        last_name: "Buyer",
        username: "bot_buyer",
        language_code: "en",
      },
      message: {
        message_id: 42,
        chat: { id: Number(tgId), type: "private" as const },
        date: Math.floor(Date.now() / 1000),
      },
      data: cbData,
    },
  });

  try {
    const savedChannels = process.env.TELEGRAM_REQUIRED_CHANNELS;
    const [previousChannelConfig] = await db.select().from(telegramBotConfig).where(eq(telegramBotConfig.id, "default"));
    try {
      assert.equal(normalizeRequiredChannel("https://t.me/TestPartner"), "@testpartner");
      assert.equal(normalizeRequiredChannel("https://t.me/+PrivateInvite"), null);
      assert.equal(normalizeRequiredChannel("https://t.me/TestPartner/123"), null);
      let botChannelStatus = "member";
      const botAccessFetch: typeof fetch = async (input, init) => {
        const method = String(input).split("/").at(-1);
        if (method === "getMe") return Response.json({ ok: true, result: { id: 700 } });
        if (method === "getChat") return Response.json({ ok: true, result: { id: -10012345, type: "channel", title: "Partner News" } });
        assert.equal(method, "getChatMember");
        assert.deepEqual(JSON.parse(String(init?.body)), { chat_id: -10012345, user_id: 700 });
        return Response.json({ ok: true, result: { status: botChannelStatus } });
      };
      const denied = await verifyRequiredChannelAccess(["@testpartner"], { fetchImpl: botAccessFetch });
      assert.equal(denied.ok, false);
      assert.match(denied.error, /Make the bot an admin/);
      botChannelStatus = "administrator";
      const verified = await verifyRequiredChannelAccess(["@testpartner"], { fetchImpl: botAccessFetch });
      assert.equal(verified.ok, true);
      assert.equal(verified.titles.get("@testpartner"), "Partner News");

      process.env.TELEGRAM_REQUIRED_CHANNELS = "@EnvironmentFallback";
      const configured = [{ handle: "@testownnews", enabled: true }, { handle: "@testpartner", enabled: true, title: "Partner News" }, { handle: "@testpaused", enabled: false }];
      await saveRequiredChannels(configured);
      assert.deepEqual((await getTelegramBotConfig()).requiredChannels, configured);
      let partnerStatus = "left";
      let membershipUnavailable = false;
      const gateFetch: typeof fetch = async (input, init) => {
        if (!String(input).endsWith("/getChatMember")) return mockBotFetch(input, init);
        const body = JSON.parse(String(init?.body));
        assert.equal(body.user_id, Number(botTestTgId));
        assert.ok(["@testownnews", "@testpartner"].includes(body.chat_id));
        if (membershipUnavailable) return Response.json({ ok: false }, { status: 429 });
        return Response.json({ ok: true, result: {
          status: body.chat_id === "@testpartner" ? partnerStatus : "member",
        } });
      };
      const gateOptions = { fetchImpl: gateFetch };
      await handleTelegramUpdate(mkMsgUpdate(botTestTgId, "/start shop"), gateOptions);
      assert.ok(capturedTgCalls.some((c) => c.bodyText?.includes("https://t.me/testpartner") && c.bodyText.includes("Join Partner News")));
      assert.ok(!capturedTgCalls.some((c) => c.bodyText?.includes("https://t.me/testownnews")));
      capturedTgCalls.length = 0;
      await handleTelegramUpdate(mkCbUpdate(botTestTgId, "bp:wlt"), gateOptions);
      assert.ok(capturedTgCalls.some((c) => c.bodyText?.includes("join:check")));
      capturedTgCalls.length = 0;
      await handleTelegramUpdate(mkMsgUpdate(botTestTgId, "/wallet"), gateOptions);
      await handleTelegramUpdate(mkCbUpdate(botTestTgId, "m:ords"), gateOptions);
      assert.ok(capturedTgCalls.some((c) => c.method === "sendMessage"));
      assert.ok(capturedTgCalls.some((c) => c.method === "editMessageText"));
      assert.ok(!capturedTgCalls.some((c) => c.bodyText?.includes("join:check")));
      capturedTgCalls.length = 0;
      membershipUnavailable = true;
      await handleTelegramUpdate(mkCbUpdate(botTestTgId, "join:check"), gateOptions);
      assert.ok(capturedTgCalls.some((c) => c.bodyText?.includes("verify channel membership")));
      capturedTgCalls.length = 0;
      membershipUnavailable = false;
      partnerStatus = "member";
      await handleTelegramUpdate(mkCbUpdate(botTestTgId, "join:check"), gateOptions);
      assert.ok(capturedTgCalls.some((c) => c.method === "editMessageText" && c.bodyText?.includes("GrenShop")));
      assert.ok(!capturedTgCalls.some((c) => c.bodyText?.includes("join:check")));
      await saveRequiredChannels([]);
      assert.deepEqual((await getTelegramBotConfig()).requiredChannels, []);
    } finally {
      if (previousChannelConfig) {
        await db.update(telegramBotConfig).set({ requiredChannels: previousChannelConfig.requiredChannels, updatedAt: previousChannelConfig.updatedAt }).where(eq(telegramBotConfig.id, "default"));
      } else {
        await db.delete(telegramBotConfig).where(eq(telegramBotConfig.id, "default"));
      }
      if (savedChannels === undefined) delete process.env.TELEGRAM_REQUIRED_CHANNELS;
      else process.env.TELEGRAM_REQUIRED_CHANNELS = savedChannels;
      capturedTgCalls.length = 0;
    }

    // /start + browse shop + product detail
    await handleTelegramUpdate(mkMsgUpdate(botTestTgId, "/start"), {
      fetchImpl: mockBotFetch,
    });
    assert.ok(
      capturedTgCalls.some((c) => c.method === "sendMessage" && c.bodyText?.includes("GrenShop")),
      "/start must send welcome message"
    );

    capturedTgCalls.length = 0;
    await handleTelegramUpdate(mkCbUpdate(botTestTgId, "m:shop"), {
      fetchImpl: mockBotFetch,
    });
    assert.ok(
      capturedTgCalls.some((c) => c.method === "editMessageText" && c.bodyText?.includes("Gift Cards")),
      "m:shop must render collections"
    );

    capturedTgCalls.length = 0;
    await handleTelegramUpdate(mkCbUpdate(botTestTgId, `p:${botInstantProdId}`), {
      fetchImpl: mockBotFetch,
    });
    assert.ok(
      capturedTgCalls.some(
        (c) =>
          c.method === "editMessageText" &&
          c.bodyText?.includes("Bot Test Steam $5 Gift Card") &&
          c.bodyText?.includes("5.50 USDT")
      ),
      "p:<id> must show exact product price"
    );

    // Wallet checkout for local instant product
    await handleTelegramUpdate(mkCbUpdate(botTestTgId, `b:${botInstantProdId}`), {
      fetchImpl: mockBotFetch,
    });
    await handleTelegramUpdate(mkCbUpdate(botTestTgId, "bq:1"), {
      fetchImpl: mockBotFetch,
    });
    capturedTgCalls.length = 0;
    await handleTelegramUpdate(mkCbUpdate(botTestTgId, "bp:wlt"), {
      fetchImpl: mockBotFetch,
    });
    assert.ok(
      capturedTgCalls.some(
        (c) =>
          c.method === "editMessageText" &&
          c.bodyText?.includes("STEAM-BOT-TEST-9999")
      ),
      "Wallet purchase must deliver instant code in <pre>"
    );
    assert.equal(await getUserWalletBalance(botDbUser.id), 1450);

    // Canboso slot checkout via crypto QR photo
    await handleTelegramUpdate(mkCbUpdate(botTestTgId, `b:${botSlotProdId}`), {
      fetchImpl: mockBotFetch,
    });
    await handleTelegramUpdate(mkMsgUpdate(botTestTgId, "slot.target@example.com"), {
      fetchImpl: mockBotFetch,
    });
    capturedTgCalls.length = 0;
    await handleTelegramUpdate(mkCbUpdate(botTestTgId, "bp:net:BEP20"), {
      fetchImpl: mockBotFetch,
    });
    assert.ok(
      capturedTgCalls.some((c) => c.method === "sendPhoto" && c.isPhoto),
      "Crypto checkout must send QR PNG via sendPhoto"
    );

    const slotOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.productId, botSlotProdId));
    assert.equal(slotOrders.length, 1);
    assert.equal(slotOrders[0]?.supplierInputs?.customerEmail, "slot.target@example.com");
    assert.equal(slotOrders[0]?.network, "BEP20");

    // Admin gate: non-admin denied, admin allowed
    capturedTgCalls.length = 0;
    await handleTelegramUpdate(mkMsgUpdate(botTestTgId, "/admin"), {
      fetchImpl: mockBotFetch,
    });
    assert.ok(
      capturedTgCalls.some((c) => c.bodyText?.includes("Admin access required")),
      "Non-admin /admin must be denied"
    );

    capturedTgCalls.length = 0;
    await handleTelegramUpdate(mkMsgUpdate(botAdminTgId, "/admin"), {
      fetchImpl: mockBotFetch,
    });
    assert.ok(
      capturedTgCalls.some((c) => c.bodyText?.includes("GrenShop Admin Panel")),
      "Admin /admin must render panel"
    );
  } finally {
    if (prevWebhookSecret !== undefined) {
      process.env.TELEGRAM_WEBHOOK_SECRET = prevWebhookSecret;
    } else {
      delete process.env.TELEGRAM_WEBHOOK_SECRET;
    }
    if (prevPaymentProvider !== undefined) {
      process.env.PAYMENT_PROVIDER = prevPaymentProvider;
    } else {
      delete process.env.PAYMENT_PROVIDER;
    }

    const botCreatedOrders = await db
      .select({ id: orders.id })
      .from(orders)
      .where(inArray(orders.productId, [botInstantProdId, botSlotProdId]));
    const botOrderIds = botCreatedOrders.map((o) => o.id);
    if (botOrderIds.length > 0) {
      await db.delete(paymentEvents).where(inArray(paymentEvents.orderId, botOrderIds));
      await db.delete(walletTransactions).where(inArray(walletTransactions.orderId, botOrderIds));
      await db.delete(orders).where(inArray(orders.id, botOrderIds));
    }
    await db.delete(codeInventory).where(eq(codeInventory.id, botInstantCodeId));
    await db.delete(products).where(inArray(products.id, [botInstantProdId, botSlotProdId]));
    await db
      .delete(telegramBotSessions)
      .where(inArray(telegramBotSessions.telegramId, [botTestTgId, botAdminTgId]));
    await db.delete(user).where(inArray(user.telegramId, [botTestTgId, botAdminTgId]));
  }

  // 12. Dynamic Admin payment methods + NOWPayments settlement hardening
  const pmUserId = `pm_user_${crypto.randomUUID().slice(0, 8)}`;
  const pmProdId = `pm_prod_${crypto.randomUUID().slice(0, 8)}`;
  const pmCodeId = `pm_code_${crypto.randomUUID().slice(0, 8)}`;
  const customMethodId = "testcoin_bep20";
  const pmCreatedOrderIds: string[] = [];
  const pmCreatedTopupIds: string[] = [];

  try {
    // Seed defaults check (USDT BEP20 & USDC BEP20 enabled by default, others disabled)
    const allMethods = await listAllPaymentMethods();
    assert.ok(allMethods.length >= 6, "Should seed default payment methods");
    const enabledMethods = await listEnabledPaymentMethods();
    const enabledIds = enabledMethods.map((m) => m.id);
    assert.ok(enabledIds.includes("usdt_bep20"), "USDT BEP20 should be enabled");
    assert.ok(enabledIds.includes("usdc_bep20"), "USDC BEP20 should be enabled");
    assert.equal(enabledIds.includes("usdt_trc20"), false, "USDT TRC20 should be disabled by default");

    const resolvedUsdc = await resolveEnabledPaymentMethod({ paymentMethodId: "usdc_bep20" });
    assert.equal(resolvedUsdc?.token, "USDC");
    assert.equal(resolvedUsdc?.network, "BEP20");
    assert.equal(resolvedUsdc?.nowpaymentsCurrency, "usdcbsc");
    assert.equal(await resolveEnabledPaymentMethod({ paymentMethodId: "usdt_trc20" }), null);

    // CRUD lifecycle: create -> toggle -> delete
    const createdMethod = await createPaymentMethod({
      id: customMethodId,
      token: "TESTCOIN",
      network: "BEP20",
      label: "TestCoin BEP20",
      networkHint: "BNB Smart Chain",
      nowpaymentsCurrency: "testbsc",
      enabled: true,
      sortOrder: 999,
    });
    assert.equal(createdMethod.id, customMethodId);
    assert.equal(createdMethod.token, "TESTCOIN");

    await assert.rejects(
      () =>
        createPaymentMethod({
          id: customMethodId,
          token: "TESTCOIN",
          network: "BEP20",
          label: "Dup",
          nowpaymentsCurrency: "testbsc",
        }),
      (err: unknown) => err instanceof PaymentMethodError && err.status === 409
    );

    const toggled = await updatePaymentMethod(customMethodId, { enabled: false });
    assert.equal(toggled.enabled, false);
    assert.equal(await resolveEnabledPaymentMethod({ paymentMethodId: customMethodId }), null);

    await deletePaymentMethod(customMethodId);
    const afterDelete = await db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, customMethodId));
    assert.equal(afterDelete.length, 0);

    // Create test user + product for USDC BEP20 order & top-up, and disabled TRC20 rejection
    await db.insert(user).values({
      id: pmUserId,
      name: "PM Tester",
      email: `pm-${pmUserId}@example.com`,
      emailVerified: true,
      role: "customer",
      walletBalanceCents: 0,
    });
    await db.insert(products).values({
      id: pmProdId,
      slug: `pm-test-${pmProdId}`,
      category: "gift_cards",
      titleEn: "PM Test Voucher $10",
      titlePt: "Voucher Teste $10",
      summaryEn: "Test",
      summaryPt: "Teste",
      descriptionEn: "Test",
      descriptionPt: "Teste",
      region: "Global",
      denomination: "$10",
      priceCents: 1000,
      fulfillmentMode: "instant_code",
      deliveryEstimateEn: "Instant",
      deliveryEstimatePt: "Imediato",
      active: true,
    });
    await db.insert(codeInventory).values({
      id: pmCodeId,
      productId: pmProdId,
      codeValue: "PM-TEST-CODE-1",
      status: "available",
    });

    await assert.rejects(
      () =>
        createCryptoOrder({
          productId: pmProdId,
          quantity: 1,
          paymentMethodId: "usdt_trc20",
          customerEmail: `pm-${pmUserId}@example.com`,
          userId: pmUserId,
        }),
      (err: unknown) => err instanceof OrderCreationError && err.status === 400
    );

    await assert.rejects(
      () =>
        createWalletTopup({
          userId: pmUserId,
          amountCents: 1500,
          paymentMethodId: "usdt_trc20",
          customerEmail: `pm-${pmUserId}@example.com`,
        }),
      (err: unknown) => err instanceof WalletError && err.status === 400
    );

    const usdcOrderRes = await createCryptoOrder({
      productId: pmProdId,
      quantity: 1,
      paymentMethodId: "usdc_bep20",
      customerEmail: `pm-${pmUserId}@example.com`,
      userId: pmUserId,
    });
    pmCreatedOrderIds.push(usdcOrderRes.order.id);
    assert.equal(usdcOrderRes.order.currency, "USDC");
    assert.equal(usdcOrderRes.order.network, "BEP20");

    const usdcTopup = await createWalletTopup({
      userId: pmUserId,
      amountCents: 1500,
      paymentMethodId: "usdc_bep20",
      customerEmail: `pm-${pmUserId}@example.com`,
    });
    pmCreatedTopupIds.push(usdcTopup.id);
    assert.equal(usdcTopup.currency, "USDC");
    assert.equal(usdcTopup.network, "BEP20");

    // NOWPayments hardening assertions:
    // 1. `confirmed` must map to `confirming` (do not fulfill before `finished`)
    const npConfirmed = np.parseWebhookEvent(
      JSON.stringify({
        payment_id: 1001,
        order_id: "ord_x",
        payment_status: "confirmed",
        price_amount: 10,
        pay_amount: 10,
        actually_paid: 10,
      })
    );
    assert.equal(npConfirmed.status, "confirming");

    // 2. Volatile coin (e.g. BNB) compares `actually_paid` against `pay_amount` when `finished`
    const npBnbFinished = np.parseWebhookEvent(
      JSON.stringify({
        payment_id: 1002,
        order_id: "ord_bnb",
        payment_status: "finished",
        price_amount: 20,
        pay_amount: 0.032,
        actually_paid: 0.032,
      })
    );
    assert.equal(npBnbFinished.status, "confirmed");
    assert.equal(npBnbFinished.receivedCents, 2000);

    // 3. Underpaid volatile coin triggers `underpaid`
    const npBnbUnderpaid = np.parseWebhookEvent(
      JSON.stringify({
        payment_id: 1003,
        order_id: "ord_bnb_short",
        payment_status: "finished",
        price_amount: 20,
        pay_amount: 0.032,
        actually_paid: 0.025,
      })
    );
    assert.equal(npBnbUnderpaid.status, "underpaid");
  } finally {
    await db.delete(paymentMethods).where(eq(paymentMethods.id, customMethodId));
    if (pmCreatedOrderIds.length > 0) {
      await db.delete(orders).where(inArray(orders.id, pmCreatedOrderIds));
    }
    if (pmCreatedTopupIds.length > 0) {
      await db.delete(walletTopups).where(inArray(walletTopups.id, pmCreatedTopupIds));
    }
    await db.delete(codeInventory).where(eq(codeInventory.id, pmCodeId));
    await db.delete(products).where(eq(products.id, pmProdId));
    await db.delete(user).where(eq(user.id, pmUserId));
  }

  // 13. Direct In-Bot Live Stock & Restock Notification System
  const saProdId = `sa_prod_${crypto.randomUUID().slice(0, 8)}`;
  const saHiddenId = `sa_hid_${crypto.randomUUID().slice(0, 8)}`;
  const saUserA = "991122339";
  const saUserB = "991122340";
  const saUserBlocked = "991122341";
  const [prevSaFeedRow] = await db
    .select()
    .from(catalogFeedConfig)
    .where(eq(catalogFeedConfig.id, "default"))
    .limit(1);
  const [prevSaBotCfgRow] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.id, "default"))
    .limit(1);

  try {
    // 13a. Pure diff computation & in-bot card formatting
    const beforeMap = new Map<string, StockSnapshotRow>([
      ["p1", { id: "p1", active: true, stock: 29 }],
      ["p2", { id: "p2", active: true, stock: 0 }],
      ["p3", { id: "p3", active: false, stock: 5 }],
      ["p4", { id: "p4", active: true, stock: 10 }],
    ]);
    const diffEvents = computeStockDiffEvents(beforeMap, [
      {
        id: "p1",
        slug: "capcut-30d",
        titleEn: "CAPCUT PRO PERSONAL 30 Days",
        titlePt: "CAPCUT PRO PESSOAL 30 Dias",
        priceCents: 230,
        active: true,
        stock: 36,
      },
      {
        id: "p2",
        slug: "grok-1d",
        titleEn: "Grok Super 1 day",
        titlePt: "Grok Super 1 dia",
        priceCents: 353,
        active: true,
        stock: 5,
      },
      {
        id: "p3",
        slug: "meitu-vip",
        titleEn: "Meitu Vip+ 30D",
        titlePt: "Meitu Vip+ 30D",
        priceCents: 252,
        active: true,
        stock: 26,
      },
      {
        id: "p4",
        slug: "declined-stock",
        titleEn: "Stock Decreased",
        titlePt: "Estoque Diminuiu",
        priceCents: 500,
        active: true,
        stock: 8,
      },
      {
        id: "p5-hidden",
        slug: "hidden-item",
        titleEn: "Hidden Canboso Draft",
        titlePt: "Rascunho Oculto",
        priceCents: 999,
        active: false,
        stock: 100,
      },
    ]);
    assert.equal(diffEvents.length, 3);
    assert.equal(diffEvents[0]?.kind, "restocked");
    assert.equal(diffEvents[0]?.added, 7);
    assert.equal(diffEvents[0]?.currentStock, 36);
    assert.equal(diffEvents[1]?.kind, "back_in_stock");
    assert.equal(diffEvents[2]?.kind, "new_product");

    const formatted = formatBotStockAlert(diffEvents[0]!, "en");
    assert.ok(formatted.text.includes("CAPCUT PRO PERSONAL 30 Days"));
    assert.ok(formatted.text.includes("Added: <b>7</b>"));
    assert.ok(formatted.text.includes("Current stock: <b>36</b>"));
    assert.ok(formatted.text.includes("2.30 USDT"));
    assert.equal(formatted.buttons[0]?.[0]?.callback_data, "b:p1");
    assert.equal(formatted.buttons[1]?.[0]?.callback_data, "sa:off");

    // 13b. Integration: direct bot broadcasts, Notify Me DMs, mute via sa:off, 403 auto-mute, cooldown, minAdded, digest
    await db.insert(products).values([
      {
        id: saProdId,
        slug: `sa-test-${saProdId}`,
        category: "software_licenses",
        titleEn: "CapCut Pro 30D Test",
        titlePt: "CapCut Pro 30D Teste",
        summaryEn: "Test",
        summaryPt: "Teste",
        descriptionEn: "Test",
        descriptionPt: "Teste",
        region: "Global",
        denomination: "30D",
        priceCents: 230,
        fulfillmentMode: "instant_code",
        deliveryEstimateEn: "Instant",
        deliveryEstimatePt: "Imediato",
        externalStock: 0,
        active: true,
      },
      {
        id: saHiddenId,
        slug: `sa-hid-${saHiddenId}`,
        category: "software_licenses",
        titleEn: "Hidden Test",
        titlePt: "Oculto Teste",
        summaryEn: "Test",
        summaryPt: "Teste",
        descriptionEn: "Test",
        descriptionPt: "Teste",
        region: "Global",
        denomination: "30D",
        priceCents: 100,
        fulfillmentMode: "instant_code",
        deliveryEstimateEn: "Instant",
        deliveryEstimatePt: "Imediato",
        externalStock: 10,
        active: false,
      },
    ]);

    await db
      .insert(telegramBotSessions)
      .values([
        { telegramId: saUserA, locale: "en", stockAlertsOptIn: true, step: "idle", state: {} },
        { telegramId: saUserB, locale: "en", stockAlertsOptIn: true, step: "idle", state: {} },
        { telegramId: saUserBlocked, locale: "en", stockAlertsOptIn: true, step: "idle", state: {} },
      ])
      .onConflictDoNothing();

    process.env.TELEGRAM_BOT_TOKEN = "123456:MOCK_SA_TOKEN";
    await saveStockAlertSettings({
      enabled: true,
      minAdded: 3,
      cooldownMinutes: 60,
    });

    const saCalls: { url: string; body: Record<string, unknown> }[] = [];
    const mockSaFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {};
      saCalls.push({ url, body });
      if (String(body.chat_id ?? "") === saUserBlocked) {
        return new Response(
          JSON.stringify({ ok: false, description: "Forbidden: bot was blocked by the user" }),
          { status: 403, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, result: { message_id: saCalls.length } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    // User A taps "Notify Me" (rn:<productId>) on out-of-stock item; User B mutes global alerts via sa:off
    await handleTelegramUpdate(
      {
        update_id: 9001,
        callback_query: {
          id: "cb_rn_1",
          from: {
            id: Number(saUserA),
            first_name: "RestockWatcher",
            language_code: "en",
          },
          data: `rn:${saProdId}`,
          message: {
            message_id: 50,
            date: Math.floor(Date.now() / 1000),
            chat: { id: Number(saUserA), type: "private" },
            text: "old",
          },
        },
      },
      { fetchImpl: mockSaFetch }
    );
    await handleTelegramUpdate(
      {
        update_id: 9002,
        callback_query: {
          id: "cb_sa_off",
          from: {
            id: Number(saUserB),
            first_name: "MutedUser",
            language_code: "en",
          },
          data: "sa:off",
          message: {
            message_id: 51,
            date: Math.floor(Date.now() / 1000),
            chat: { id: Number(saUserB), type: "private" },
            text: "Stock Added",
          },
        },
      },
      { fetchImpl: mockSaFetch }
    );
    assert.equal(await isSubscribedToRestock(saUserA, saProdId), true);
    const [sessB] = await db
      .select()
      .from(telegramBotSessions)
      .where(eq(telegramBotSessions.telegramId, saUserB));
    assert.equal(sessB?.stockAlertsOptIn, false);

    // Back-in-stock dispatch: User A gets DM (and not duplicate broadcast), User B is muted, saUserBlocked auto-mutes on 403
    saCalls.length = 0;
    const backInStockRes = await dispatchStockAlertEvents(
      [
        {
          kind: "back_in_stock",
          productId: saProdId,
          slug: `sa-test-${saProdId}`,
          titleEn: "CapCut Pro 30D Test",
          titlePt: "CapCut Pro 30D Teste",
          priceCents: 230,
          added: 7,
          currentStock: 7,
        },
      ],
      { fetchImpl: mockSaFetch }
    );
    assert.equal(backInStockRes.dmSent, 1);
    assert.ok(backInStockRes.blockedMuted >= 1);
    assert.equal(await isSubscribedToRestock(saUserA, saProdId), false);
    assert.equal(
      saCalls.filter(
        (c) =>
          String(c.body.chat_id) === saUserA &&
          String(c.body.text).includes("Back in Stock Alert!")
      ).length,
      1,
      "User A should receive the targeted back-in-stock DM once without duplicate broadcast"
    );
    assert.equal(
      saCalls.some((c) => String(c.body.chat_id) === saUserB),
      false,
      "Muted User B should not receive global stock broadcast"
    );
    const [sessBlockedAfter] = await db
      .select()
      .from(telegramBotSessions)
      .where(eq(telegramBotSessions.telegramId, saUserBlocked));
    assert.equal(sessBlockedAfter?.stockAlertsOptIn, false, "403 blocked user must be auto-muted");

    // Small restock (< minAdded=3) & within cooldown -> both skipped
    saCalls.length = 0;
    const belowThreshold = await dispatchStockAlertEvents(
      [
        {
          kind: "restocked",
          productId: saProdId,
          slug: `sa-test-${saProdId}`,
          titleEn: "CapCut Pro 30D Test",
          titlePt: "CapCut Pro 30D Teste",
          priceCents: 230,
          added: 2,
          currentStock: 9,
        },
      ],
      { fetchImpl: mockSaFetch }
    );
    assert.equal(belowThreshold.skippedThreshold, 1);
    assert.equal(belowThreshold.botSent, 0);

    // A targeted DM alone need not set the broadcast cooldown. Seed the prior broadcast explicitly.
    await db.update(products).set({ lastStockAlertAt: new Date() }).where(eq(products.id, saProdId));
    const inCooldown = await dispatchStockAlertEvents(
      [
        {
          kind: "restocked",
          productId: saProdId,
          slug: `sa-test-${saProdId}`,
          titleEn: "CapCut Pro 30D Test",
          titlePt: "CapCut Pro 30D Teste",
          priceCents: 230,
          added: 10,
          currentStock: 19,
        },
      ],
      { fetchImpl: mockSaFetch }
    );
    assert.equal(inCooldown.skippedCooldown, 1);
    assert.equal(inCooldown.botSent, 0);

    // > 5 events collapse into 1 single digest message per active subscriber
    saCalls.length = 0;
    const digestEvents = Array.from({ length: 6 }, (_, idx) => ({
      kind: "new_product" as const,
      productId: `${saProdId}_d${idx}`,
      slug: `sa-d-${idx}`,
      titleEn: `Bulk Item ${idx}`,
      titlePt: `Item ${idx}`,
      priceCents: 199 + idx * 10,
      added: 5,
      currentStock: 5,
    }));
    const digestRes = await dispatchStockAlertEvents(digestEvents, {
      fetchImpl: mockSaFetch,
    });
    assert.ok(digestRes.botSent >= 1);
    assert.ok(
      saCalls.some(
        (c) =>
          String(c.body.chat_id) === saUserA &&
          String(c.body.text).includes("Catalog Stock Update (6 items)")
      )
    );
  } finally {
    delete process.env.TELEGRAM_BOT_TOKEN;
    await db
      .delete(productRestockSubscriptions)
      .where(inArray(productRestockSubscriptions.telegramId, [saUserA, saUserB, saUserBlocked]));
    await db
      .delete(telegramBotSessions)
      .where(inArray(telegramBotSessions.telegramId, [saUserA, saUserB, saUserBlocked]));
    await db
      .delete(user)
      .where(inArray(user.telegramId, [saUserA, saUserB, saUserBlocked]));
    await db
      .delete(products)
      .where(inArray(products.id, [saProdId, saHiddenId]));

    if (prevSaFeedRow) {
      await db
        .update(catalogFeedConfig)
        .set({
          stockAlertsEnabled: prevSaFeedRow.stockAlertsEnabled,
          stockAlertsMinAdded: prevSaFeedRow.stockAlertsMinAdded,
          stockAlertsCooldownMinutes: prevSaFeedRow.stockAlertsCooldownMinutes,
        })
        .where(eq(catalogFeedConfig.id, "default"));
    } else {
      await db
        .delete(catalogFeedConfig)
        .where(eq(catalogFeedConfig.id, "default"));
    }
    if (prevSaBotCfgRow) {
      const { id: _id, ...rest } = prevSaBotCfgRow;
      await db
        .update(telegramBotConfig)
        .set(rest)
        .where(eq(telegramBotConfig.id, "default"));
    } else {
      await db
        .delete(telegramBotConfig)
        .where(eq(telegramBotConfig.id, "default"));
    }
  }

  // 14. Dynamic Telegram Bot Settings Panel Config, Maintenance Mode, Notification Toggles & Broadcasts
  const cfgUserEn = "992200111";
  const cfgUserPt = "992200112";
  const cfgUserBlocked = "992200113";
  const cfgExtraAdmin = "992200199";
  const cfgProdId = `cfg_prod_${crypto.randomUUID().slice(0, 8)}`;
  const [prevBotCfgRow] = await db
    .select()
    .from(telegramBotConfig)
    .where(eq(telegramBotConfig.id, "default"))
    .limit(1);

  try {
    process.env.TELEGRAM_BOT_TOKEN = "123456:MOCK_CFG_TOKEN";
    process.env.ADMIN_TELEGRAM_IDS = "";

    // 14a. Save & read back custom config (maintenance mode ON, custom support handle, DB admin ID, category toggles)
    const savedCfg = await saveTelegramBotConfig({
      botEnabled: false,
      supportUsername: "@CustomSupportBotTest",
      defaultLocale: "en",
      welcomeMessageEn: "Welcome Banner Promo 2026!",
      welcomeMessagePt: "Banner Promo 2026!",
      maintenanceMessageEn: "Scheduled upgrade in progress.",
      maintenanceMessagePt: "Manutencao programada.",
      adminTelegramIds: cfgExtraAdmin,
      defaultOptInNewUsers: true,
      stockAlertsEnabled: true,
      stockAlertsNotifyRestock: false,
      stockAlertsNotifyBackInStock: true,
      stockAlertsNotifyNewProduct: true,
      stockAlertsMinAdded: 1,
      stockAlertsCooldownMinutes: 0,
      stockAlertsDigestThreshold: 5,
      notifyAdminsLowBalance: true,
      notifyAdminsSupplierErrors: true,
      notifyAdminsUnderpaid: false,
      notifyAdminsManualOrders: true,
      notifyCustomersDelivery: true,
      notifyCustomersWallet: true,
    });
    assert.equal(savedCfg.botEnabled, false);
    assert.equal(savedCfg.supportUsername, "CustomSupportBotTest");
    assert.ok(savedCfg.effectiveAdminTelegramIds.includes(cfgExtraAdmin));
    assert.equal(savedCfg.stockAlertsNotifyRestock, false);
    assert.equal(savedCfg.notifyAdminsUnderpaid, false);

    const cfgLoaded = await getTelegramBotConfig();
    assert.equal(cfgLoaded.welcomeMessageEn, "Welcome Banner Promo 2026!");
    assert.equal(cfgLoaded.supportUsername, "CustomSupportBotTest");

    const cfgCalls: { body: Record<string, unknown> }[] = [];
    const mockCfgFetch: typeof fetch = async (_input, init) => {
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {};
      cfgCalls.push({ body });
      if (String(body.chat_id ?? "") === cfgUserBlocked) {
        return new Response(
          JSON.stringify({ ok: false, description: "Forbidden: bot was blocked by the user" }),
          { status: 403, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ ok: true, result: { message_id: cfgCalls.length } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    // 14b. Maintenance mode blocks regular user and shows custom support link, while DB extra admin still runs /admin
    await handleTelegramUpdate(
      {
        update_id: 9501,
        message: {
          message_id: 1,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(cfgUserEn), type: "private" },
          from: { id: Number(cfgUserEn), first_name: "MaintTester", language_code: "en" },
          text: "/start",
        },
      },
      { fetchImpl: mockCfgFetch }
    );
    assert.ok(
      cfgCalls.some(
        (c) =>
          String(c.body.chat_id) === cfgUserEn &&
          String(c.body.text).includes("Scheduled upgrade in progress.") &&
          JSON.stringify(c.body.reply_markup ?? {}).includes("https://t.me/CustomSupportBotTest")
      ),
      "Maintenance mode must show custom notice and custom support handle"
    );

    cfgCalls.length = 0;
    await handleTelegramUpdate(
      {
        update_id: 9502,
        message: {
          message_id: 2,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(cfgExtraAdmin), type: "private" },
          from: { id: Number(cfgExtraAdmin), first_name: "DbAdmin", language_code: "en" },
          text: "/admin",
        },
      },
      { fetchImpl: mockCfgFetch }
    );
    assert.ok(
      cfgCalls.some(
        (c) =>
          String(c.body.chat_id) === cfgExtraAdmin &&
          String(c.body.text).includes("GrenShop Admin Panel")
      ),
      "Extra DB adminTelegramId must still access /admin while bot is paused"
    );

    // 14c. Turn bot back ON -> custom welcome banner appears on /start Home menu
    await saveTelegramBotConfig({ botEnabled: true });
    cfgCalls.length = 0;
    await handleTelegramUpdate(
      {
        update_id: 9503,
        message: {
          message_id: 3,
          date: Math.floor(Date.now() / 1000),
          chat: { id: Number(cfgUserEn), type: "private" },
          from: { id: Number(cfgUserEn), first_name: "MaintTester", language_code: "en" },
          text: "/start",
        },
      },
      { fetchImpl: mockCfgFetch }
    );
    assert.ok(
      cfgCalls.some(
        (c) =>
          String(c.body.chat_id) === cfgUserEn &&
          String(c.body.text).includes("Welcome Banner Promo 2026!")
      ),
      "Custom welcome banner must render on /start home menu"
    );

    // 14d. Notification category toggle & granular stock event toggle enforcement
    cfgCalls.length = 0;
    const skippedUnderpaid = await notifyAdminsTelegram("Underpaid test", {
      category: "underpaid",
      fetchImpl: mockCfgFetch,
    });
    assert.equal(skippedUnderpaid.sent, 0);
    assert.equal(cfgCalls.length, 0);

    await db.insert(products).values({
      id: cfgProdId,
      slug: `cfg-test-${cfgProdId}`,
      category: "software_licenses",
      titleEn: "Config Alert Test Item",
      titlePt: "Item Teste Config",
      summaryEn: "Test",
      summaryPt: "Teste",
      descriptionEn: "Test",
      descriptionPt: "Teste",
      region: "Global",
      denomination: "30D",
      priceCents: 399,
      fulfillmentMode: "instant_code",
      deliveryEstimateEn: "Instant",
      deliveryEstimatePt: "Imediato",
      externalStock: 5,
      active: true,
    });

    // restocked is disabled (stockAlertsNotifyRestock: false) -> skipped
    cfgCalls.length = 0;
    const restockBlocked = await dispatchStockAlertEvents(
      [
        {
          kind: "restocked",
          productId: cfgProdId,
          slug: `cfg-test-${cfgProdId}`,
          titleEn: "Config Alert Test Item",
          titlePt: "Item Teste Config",
          priceCents: 399,
          added: 5,
          currentStock: 10,
        },
      ],
      { fetchImpl: mockCfgFetch }
    );
    assert.equal(restockBlocked.botSent, 0);

    // back_in_stock is enabled -> delivered
    const backInStockAllowed = await dispatchStockAlertEvents(
      [
        {
          kind: "back_in_stock",
          productId: cfgProdId,
          slug: `cfg-test-${cfgProdId}`,
          titleEn: "Config Alert Test Item",
          titlePt: "Item Teste Config",
          priceCents: 399,
          added: 5,
          currentStock: 10,
        },
      ],
      { fetchImpl: mockCfgFetch }
    );
    assert.ok(backInStockAllowed.botSent >= 1);

    // 14e. Announcement Broadcaster (preview & full localized EN/PT-BR + 403 auto-mute)
    await db
      .insert(telegramBotSessions)
      .values([
        { telegramId: cfgUserPt, locale: "pt-BR", stockAlertsOptIn: true, step: "idle", state: {} },
        { telegramId: cfgUserBlocked, locale: "en", stockAlertsOptIn: true, step: "idle", state: {} },
      ])
      .onConflictDoNothing();

    cfgCalls.length = 0;
    const previewRes = await sendBotAnnouncementBroadcast({
      messageEn: "Weekend flash sale!",
      messagePt: "Promocao relampago!",
      previewOnly: true,
      opts: { fetchImpl: mockCfgFetch },
    });
    assert.equal(previewRes.ok, true);
    assert.equal(previewRes.sent, 1);
    assert.ok(
      cfgCalls.every((c) => String(c.body.chat_id) === cfgExtraAdmin),
      "Preview broadcast must only target admins"
    );

    cfgCalls.length = 0;
    const fullBroadcast = await sendBotAnnouncementBroadcast({
      messageEn: "Weekend flash sale!",
      messagePt: "Promocao relampago!",
      previewOnly: false,
      opts: { fetchImpl: mockCfgFetch },
    });
    assert.equal(fullBroadcast.ok, true);
    assert.ok(fullBroadcast.blockedMuted >= 1);
    assert.ok(
      cfgCalls.some(
        (c) =>
          String(c.body.chat_id) === cfgUserEn &&
          String(c.body.text).includes("Weekend flash sale!")
      )
    );
    assert.ok(
      cfgCalls.some(
        (c) =>
          String(c.body.chat_id) === cfgUserPt &&
          String(c.body.text).includes("Promocao relampago!")
      )
    );
  } finally {
    delete process.env.TELEGRAM_BOT_TOKEN;
    await db
      .delete(productRestockSubscriptions)
      .where(inArray(productRestockSubscriptions.telegramId, [cfgUserEn, cfgUserPt, cfgUserBlocked, cfgExtraAdmin]));
    await db
      .delete(telegramBotSessions)
      .where(inArray(telegramBotSessions.telegramId, [cfgUserEn, cfgUserPt, cfgUserBlocked, cfgExtraAdmin]));
    await db
      .delete(user)
      .where(inArray(user.telegramId, [cfgUserEn, cfgUserPt, cfgUserBlocked, cfgExtraAdmin]));
    await db.delete(products).where(eq(products.id, cfgProdId));

    if (prevBotCfgRow) {
      const { id: _id, ...rest } = prevBotCfgRow;
      await db
        .update(telegramBotConfig)
        .set(rest)
        .where(eq(telegramBotConfig.id, "default"));
    } else {
      await db
        .delete(telegramBotConfig)
        .where(eq(telegramBotConfig.id, "default"));
    }
  }

  // 15. Telegram Channel Automation & Scheduler (10,000-slot scheduling, CSV/JSON bulk import, OOS skip, spotlights)
  assert.equal(normalizeChannelChatId("https://t.me/grenshop_deals"), "@grenshop_deals");
  assert.equal(normalizeChannelChatId("-1001987654321"), "-1001987654321");
  assert.equal(normalizeChannelChatId("invalid"), "@invalid");
  assert.equal(normalizeChannelChatId("bad!id"), null);
  assert.deepEqual(normalizeSlotTimes("20:00, 9:00, 99:00, 14:30, 09:00"), [
    "09:00",
    "14:30",
    "20:00",
  ]);

  const occupiedTestSet = new Set<number>();
  const tenThousandSlots = computeNextSlotDates({
    count: 10_000,
    slotTimes: ["08:00", "14:00", "20:00"],
    timezone: "America/Sao_Paulo",
    startAfter: new Date("2026-06-01T00:00:00Z"),
    existingSlotMinutes: occupiedTestSet,
  });
  assert.equal(tenThousandSlots.length, 10_000, "Should compute 10,000 non-overlapping channel slots");
  for (let i = 1; i < tenThousandSlots.length; i++) {
    assert.ok(
      tenThousandSlots[i].getTime() > tenThousandSlots[i - 1].getTime(),
      "Slots must be strictly increasing"
    );
  }

  const parsedCsv = parseBulkPostsInput({
    format: "csv",
    text: `content,image_url,product_slug,button_text,button_url\n"<b>Line 1, Deal</b>\nLine 2",https://example.com/a.png,my-slug,"Open","https://t.me/grenshopify_bot"\n"Simple post",,,,`,
  });
  assert.equal(parsedCsv.length, 2);
  assert.equal(parsedCsv[0].productSlug, "my-slug");
  assert.equal(parsedCsv[0].buttons?.[0]?.text, "Open");

  const parsedJson = parseBulkPostsInput({
    format: "json",
    text: JSON.stringify([
      { content: "<b>Deal A</b>", productSlug: "slug-a", pin: true },
      "<b>Plain string post</b>",
    ]),
  });
  assert.equal(parsedJson.length, 2);
  assert.equal(parsedJson[0].pinMessage, true);
  assert.equal(parsedJson[1].contentHtml, "<b>Plain string post</b>");

  const parsedBlocks = parseBulkPostsInput({
    format: "lines",
    text: "<b>First tip</b>\nMore details\n---\n<b>Second tip</b>\nLine 2",
  });
  assert.equal(parsedBlocks.length, 2);

  const renderedTemplate = renderChannelPostContent({
    contentHtml: "<b>{{title}}</b> costs {{price}} ({{stock}}) · {{support}}",
    footerHtml: "Bot: @grenshopify_bot",
    product: {
      id: "prod_tpl_1",
      slug: "chatgpt-plus-1m",
      category: "software_licenses",
      titleEn: "ChatGPT Plus <Pro> & Team",
      titlePt: "ChatGPT Plus <Pro>",
      summaryEn: "",
      summaryPt: "",
      descriptionEn: "",
      descriptionPt: "",
      region: "Global",
      denomination: "30D",
      priceCents: 1999,
      fulfillmentMode: "instant_code",
      deliveryEstimateEn: "Instant",
      deliveryEstimatePt: "Imediato",
      active: true,
      featured: true,
      imageUrl: null,
      supplierSold: null,
      availableStock: 12,
      supplierProvider: null,
      supplierProductId: null,
      supplierProductType: null,
      supplierPriceCents: null,
      priceLocked: false,
      purchaseRequirements: null,
    },
    locale: "en",
    botHandle: "grenshopify_bot",
    supportUsername: "GrenShopSupport",
    appUrl: "https://grenshop.example.com",
  });
  assert.ok(renderedTemplate.includes("ChatGPT Plus &lt;Pro&gt; &amp; Team"));
  assert.ok(renderedTemplate.includes("19.99 USDT"));
  assert.ok(renderedTemplate.includes("12"));
  assert.ok(renderedTemplate.includes("@GrenShopSupport"));
  assert.ok(renderedTemplate.includes("Bot: @grenshopify_bot"));

  const chProdInStockId = `ch_prod_ok_${crypto.randomUUID().slice(0, 8)}`;
  const chProdOosId = `ch_prod_oos_${crypto.randomUUID().slice(0, 8)}`;
  const chProdSpotlightId = `ch_prod_sp_${crypto.randomUUID().slice(0, 8)}`;
  const chSlugOk = `ch-ok-${chProdInStockId}`;
  const chSlugOos = `ch-oos-${chProdOosId}`;
  const chSlugSpot = `ch-sp-${chProdSpotlightId}`;
  let createdChannelId = "";

  try {
    process.env.TELEGRAM_BOT_TOKEN = "987654:ChannelTestBotToken";

    await db.insert(products).values([
      {
        id: chProdInStockId,
        slug: chSlugOk,
        category: "software_licenses",
        titleEn: "Channel Automation Hero Plan",
        titlePt: "Plano Canal Hero",
        summaryEn: "Fast crypto checkout plan",
        summaryPt: "Plano rapido cripto",
        descriptionEn: "Full 30D warranty",
        descriptionPt: "Garantia 30D",
        region: "Global",
        denomination: "30D",
        priceCents: 1450,
        fulfillmentMode: "instant_code",
        deliveryEstimateEn: "Instant",
        deliveryEstimatePt: "Imediato",
        supplierProvider: "canboso",
        externalStock: 18,
        featured: true,
        active: true,
      },
      {
        id: chProdOosId,
        slug: chSlugOos,
        category: "software_licenses",
        titleEn: "Channel Sold Out Item",
        titlePt: "Item Esgotado Canal",
        summaryEn: "Sold out test",
        summaryPt: "Teste esgotado",
        descriptionEn: "Sold out",
        descriptionPt: "Esgotado",
        region: "Global",
        denomination: "30D",
        priceCents: 999,
        fulfillmentMode: "instant_code",
        deliveryEstimateEn: "Instant",
        deliveryEstimatePt: "Imediato",
        supplierProvider: "canboso",
        externalStock: 0,
        featured: false,
        active: true,
      },
      {
        id: chProdSpotlightId,
        slug: chSlugSpot,
        category: "software_licenses",
        titleEn: "Channel Spotlight Deal Plan",
        titlePt: "Plano Destaque Canal",
        summaryEn: "Spotlight automation plan",
        summaryPt: "Plano destaque automatico",
        descriptionEn: "Full 30D warranty",
        descriptionPt: "Garantia 30D",
        region: "Global",
        denomination: "30D",
        priceCents: 2100,
        fulfillmentMode: "instant_code",
        deliveryEstimateEn: "Instant",
        deliveryEstimatePt: "Imediato",
        supplierProvider: "canboso",
        externalStock: 25,
        featured: true,
        active: true,
      },
    ]);

    const testChannel = await createChannel({
      name: "Test Deals Channel",
      chatId: `@test_ch_${crypto.randomUUID().slice(0, 6)}`,
      locale: "en",
      timezone: "UTC",
      enabled: true,
      slotTimes: ["09:00", "21:00"],
      autoSpotlightEnabled: true,
      spotlightIntervalHours: 12,
      spotlightCooldownDays: 7,
      spotlightFeaturedOnly: false,
      defaultFooterHtml: "🛒 @grenshopify_bot",
    });
    createdChannelId = testChannel.id;

    // Schedule 1 due post with {{price}} + pinMessage, 1 due OOS post, and 1 bulk batch
    const pastDue = new Date(Date.now() - 120_000);
    const dueOkPost = await createChannelPost({
      channelId: testChannel.id,
      productId: chProdInStockId,
      contentHtml: "<b>Drop: {{title}}</b> — {{price}} ({{stock}} left)",
      autoBuyButton: true,
      skipIfOutOfStock: true,
      pinMessage: true,
      scheduleMode: "exact",
      scheduledAt: pastDue,
    });
    const dueOosPost = await createChannelPost({
      channelId: testChannel.id,
      productId: chProdOosId,
      contentHtml: "Should skip OOS: {{title}}",
      skipIfOutOfStock: true,
      scheduleMode: "exact",
      scheduledAt: pastDue,
    });

    const bulkRes = await bulkImportChannelPosts({
      channelId: testChannel.id,
      format: "json",
      rawText: JSON.stringify([
        { content: "Future slot post 1", productSlug: chSlugOk },
        { content: "Future slot post 2" },
      ]),
      scheduleStrategy: "channel_slots",
      startAt: new Date(Date.now() + 3 * 86_400_000),
    });
    assert.equal(bulkRes.importedCount, 2);

    const chCalls: Array<{
      method: string;
      body: Record<string, unknown>;
      isFormData: boolean;
      formCaption?: string;
    }> = [];
    let fakeMsgSeq = 500;
    const mockChannelFetch: typeof fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input.toString();
      const method = urlStr.split("/").pop() ?? "";
      const isFormData = init?.body instanceof FormData;
      const body = isFormData
        ? {}
        : init?.body
          ? (JSON.parse(String(init.body)) as Record<string, unknown>)
          : {};
      const formCaption = isFormData
        ? String((init!.body as FormData).get("caption") ?? "")
        : undefined;
      chCalls.push({ method, body, isFormData, formCaption });
      fakeMsgSeq += 1;
      return new Response(
        JSON.stringify({
          ok: true,
          result: method === "pinChatMessage" ? true : { message_id: fakeMsgSeq },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const run1 = await processDueChannelPosts({
      limit: 10,
      fetchImpl: mockChannelFetch,
    });
    assert.equal(run1.claimed, 2);
    assert.equal(run1.sent, 1);
    assert.equal(run1.skippedOos, 1);
    // Quiet window blocks immediate spotlight in same tick as a sent post
    assert.equal(run1.spotlightsSent, 0);

    const [updatedOkPost] = await db
      .select()
      .from(telegramChannelPosts)
      .where(eq(telegramChannelPosts.id, dueOkPost.id))
      .limit(1);
    const [updatedOosPost] = await db
      .select()
      .from(telegramChannelPosts)
      .where(eq(telegramChannelPosts.id, dueOosPost.id))
      .limit(1);

    assert.equal(updatedOkPost?.status, "sent");
    assert.ok(updatedOkPost?.telegramMessageId);
    assert.equal(updatedOosPost?.status, "skipped_oos");

    const sentMsgCall = chCalls.find((c) => c.method === "sendMessage");
    assert.ok(sentMsgCall, "Should send channel message");
    assert.ok(String(sentMsgCall.body.text).includes("14.50 USDT"));
    assert.ok(String(sentMsgCall.body.text).includes("18 left"));
    assert.ok(
      JSON.stringify(sentMsgCall.body.reply_markup ?? {}).includes(
        `?start=p_${chProdInStockId}`
      ),
      "Should include 1-tap bot product deep-link button"
    );
    assert.ok(
      chCalls.some((c) => c.method === "pinChatMessage"),
      "Should pin message when pinMessage=true"
    );

    // Advance simulated clock past the 30-min quiet window so auto-spotlight triggers
    chCalls.length = 0;
    const futureNow = new Date(Date.now() + 2 * 3_600_000);
    const runSpotlight = await processDueChannelPosts({
      limit: 10,
      now: futureNow,
      fetchImpl: mockChannelFetch,
    });
    assert.equal(runSpotlight.spotlightsSent, 1, "Auto-spotlight should publish when quiet");
    assert.ok(
      chCalls.some(
        (c) =>
          c.method === "sendMessage" &&
          JSON.stringify(c.body.reply_markup ?? {}).includes("?start=p_")
      ),
      "Spotlight post must include bot deep-link button"
    );

    // Running again 1 hour later must respect spotlightIntervalHours (12h) and skip
    chCalls.length = 0;
    const runCooldown = await processDueChannelPosts({
      limit: 10,
      now: new Date(futureNow.getTime() + 3_600_000),
      fetchImpl: mockChannelFetch,
    });
    assert.equal(runCooldown.spotlightsSent, 0, "Auto-spotlight must respect interval cooldown");

    // Rich Media Attachments: uploaded photo (multipart sendPhoto) + external document (sendDocument) + cleanup
    assert.equal(isValidSafeMediaFilename("../etc/passwd"), false);
    const savedPhoto = await saveChannelMediaBuffer({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      originalName: "promo-banner.png",
      mimeType: "image/png",
      requestedType: "auto",
    });
    assert.equal(savedPhoto.mediaType, "photo");
    assert.ok(isValidSafeMediaFilename(savedPhoto.mediaFilePath));
    const readBack = await readChannelMediaFile(savedPhoto.mediaFilePath);
    assert.ok(readBack && readBack.buffer.length === 8);

    const mediaPhotoPost = await createChannelPost({
      channelId: testChannel.id,
      contentHtml: "<b>Visual Banner Promo</b>",
      mediaType: savedPhoto.mediaType,
      mediaFilePath: savedPhoto.mediaFilePath,
      mediaFileName: savedPhoto.mediaFileName,
      mediaMimeType: savedPhoto.mediaMimeType,
      mediaSizeBytes: savedPhoto.mediaSizeBytes,
      scheduleMode: "exact",
      scheduledAt: new Date(Date.now() - 60_000),
    });

    const docUrlPost = await createChannelPost({
      channelId: testChannel.id,
      contentHtml: "<b>Guide PDF Attached</b>",
      imageUrl: "https://example.com/grenshop-guide.pdf",
      mediaType: "document",
      scheduleMode: "exact",
      scheduledAt: new Date(Date.now() - 50_000),
    });

    chCalls.length = 0;
    const mediaRun = await processDueChannelPosts({
      limit: 10,
      fetchImpl: mockChannelFetch,
    });
    assert.equal(mediaRun.sent, 2, "Should deliver uploaded photo + URL document posts");
    assert.ok(
      chCalls.some(
        (c) =>
          c.method === "sendPhoto" &&
          c.isFormData &&
          c.formCaption?.includes("Visual Banner Promo")
      ),
      "Uploaded photo should be sent via multipart FormData sendPhoto"
    );
    assert.ok(
      chCalls.some(
        (c) =>
          c.method === "sendDocument" &&
          !c.isFormData &&
          String(c.body.document).includes("grenshop-guide.pdf")
      ),
      "Document attachment should be sent via sendDocument"
    );

    await deleteChannelPost(mediaPhotoPost.id);
    await deleteChannelPost(docUrlPost.id);
    await deleteChannelMediaIfUnused(savedPhoto.mediaFilePath);
    assert.equal(
      await readChannelMediaFile(savedPhoto.mediaFilePath),
      null,
      "Media file should be removed from disk after deleting referencing post"
    );
  } finally {
    delete process.env.TELEGRAM_BOT_TOKEN;
    if (createdChannelId) {
      await deleteChannel(createdChannelId);
    }
    await db
      .delete(products)
      .where(inArray(products.id, [chProdInStockId, chProdOosId, chProdSpotlightId]));
  }

  // 16. Telegram Mini App initData HMAC verification & Better Auth Bearer session exchange
  const tmaBotToken = "99887766:MiniAppTestBotTokenSecret";
  const tmaUserIdNum = 900112233;
  const tmaNowSec = Math.floor(Date.now() / 1000);
  const tmaUserJson = JSON.stringify({
    id: tmaUserIdNum,
    first_name: "Mini",
    last_name: "Shopper",
    username: "minishopper",
    language_code: "en",
  });
  const tmaParams = new URLSearchParams({
    query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
    user: tmaUserJson,
    auth_date: String(tmaNowSec),
    start_param: "p_test123",
  });
  const tmaValidHash = computeTelegramWebAppHash(tmaParams, tmaBotToken);
  tmaParams.set("hash", tmaValidHash);
  const tmaValidInitData = tmaParams.toString();

  const verifiedOk = verifyTelegramWebAppInitData(
    tmaValidInitData,
    tmaBotToken,
    tmaNowSec
  );
  assert.equal(verifiedOk.ok, true, "Valid TMA initData should verify");
  if (verifiedOk.ok) {
    assert.equal(verifiedOk.user.id, String(tmaUserIdNum));
    assert.equal(verifiedOk.user.username, "minishopper");
    assert.equal(verifiedOk.startParam, "p_test123");
  }

  // Tampered hash -> rejected
  const tamperedHashParams = new URLSearchParams(tmaValidInitData);
  tamperedHashParams.set("hash", "f".repeat(64));
  assert.equal(
    verifyTelegramWebAppInitData(tamperedHashParams.toString(), tmaBotToken, tmaNowSec).ok,
    false,
    "Tampered TMA hash must fail"
  );

  // Tampered user -> rejected
  const tamperedUserParams = new URLSearchParams(tmaValidInitData);
  tamperedUserParams.set(
    "user",
    JSON.stringify({ id: 999999, first_name: "Attacker" })
  );
  assert.equal(
    verifyTelegramWebAppInitData(tamperedUserParams.toString(), tmaBotToken, tmaNowSec).ok,
    false,
    "Tampered TMA user must fail"
  );

  // Expired auth_date -> rejected
  assert.equal(
    verifyTelegramWebAppInitData(
      tmaValidInitData,
      tmaBotToken,
      tmaNowSec + 90_000
    ).ok,
    false,
    "Expired TMA auth_date must fail"
  );

  // Wrong bot token -> rejected
  assert.equal(
    verifyTelegramWebAppInitData(tmaValidInitData, "123:WrongBotToken", tmaNowSec).ok,
    false,
    "Wrong bot token must fail"
  );

  try {
    process.env.TELEGRAM_BOT_TOKEN = tmaBotToken;
    const baseUrl = process.env.BETTER_AUTH_URL || "http://localhost:3000";
    const req = new Request(`${baseUrl}/api/auth/telegram/webapp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: baseUrl,
      },
      body: JSON.stringify({ initData: tmaValidInitData }),
    });
    const res = await auth.handler(req);
    assert.equal(res.status, 200, "POST /api/auth/telegram/webapp should return 200");
    const json = (await res.json()) as {
      ok?: boolean;
      token?: string;
      startParam?: string;
      user?: { id: string; telegramId?: string; telegramUsername?: string };
    };
    assert.equal(json.ok, true);
    assert.ok(json.token, "Should issue Better Auth session token");
    assert.equal(json.startParam, "p_test123");
    assert.equal(json.user?.telegramId, String(tmaUserIdNum));

    // Verify Bearer token authenticates subsequent API calls via Better Auth
    const bearerSession = await auth.api.getSession({
      headers: new Headers({
        Authorization: `Bearer ${json.token}`,
      }),
    });
    assert.equal(
      bearerSession?.user?.id,
      json.user?.id,
      "Bearer session token must resolve exact Telegram Mini App user"
    );
  } finally {
    delete process.env.TELEGRAM_BOT_TOKEN;
    await db
      .delete(user)
      .where(eq(user.telegramId, String(tmaUserIdNum)));
  }

  // 17. Multi-language routing & Telegram bot localization (8 languages)
  assert.equal(routing.locales.length, 8, "Should support all 8 locales");
  assert.equal(getLocaleDir("fa"), "rtl", "Persian locale must use RTL");
  assert.equal(getLocaleDir("en"), "ltr", "English locale must use LTR");
  assert.deepEqual(
    SUPPORTED_BOT_LOCALES.map((l) => l.code),
    ["vi", "en", "zh", "ru", "ko", "fa", "hi", "pt-BR"],
    "Bot locales should match exact 4x2 grid order"
  );
  for (const loc of SUPPORTED_BOT_LOCALES) {
    const dict = getBotDict(loc.code);
    assert.ok(dict.replyShop && dict.replyLang && dict.langSaved);
    assert.equal(matchReplyButton(dict.replyShop), "shop");
    assert.equal(matchReplyButton(dict.replyLang), "lang");
    assert.ok(getBotCommands(loc.code).length >= 8);
  }
  assert.equal(matchReplyButton("🌐 EN / PT-BR"), "lang");
  assert.equal(normalizeBotLocale("vi"), "vi");
  assert.equal(normalizeBotLocale("zh-hans"), "zh");
  assert.equal(normalizeBotLocale("ru-RU"), "ru");
  assert.equal(normalizeBotLocale("ko"), "ko");
  assert.equal(normalizeBotLocale("fa"), "fa");
  assert.equal(normalizeBotLocale("hi"), "hi");
  assert.equal(normalizeBotLocale("pt-br"), "pt-BR");
  assert.equal(normalizeBotLocale("unknown", "fa"), "fa");

  console.log(
    "All core checks passed (money, signatures, DB idempotency, bulk catalog, storefront metadata, wallet, Canboso integration, Telegram alerts, bot settings & broadcasts, channel automation & 10k scheduler, Telegram Mini App initData & Bearer auth, dynamic payment methods, 8-language i18n)."
  );
  } finally {
    if (prevTelegramBotToken !== undefined) {
      process.env.TELEGRAM_BOT_TOKEN = prevTelegramBotToken;
    } else {
      delete process.env.TELEGRAM_BOT_TOKEN;
    }
    if (prevAdminTelegramIds !== undefined) {
      process.env.ADMIN_TELEGRAM_IDS = prevAdminTelegramIds;
    } else {
      delete process.env.ADMIN_TELEGRAM_IDS;
    }
    if (prevDisableBgSync !== undefined) {
      process.env.DISABLE_BACKGROUND_CATALOG_SYNC = prevDisableBgSync;
    } else {
      delete process.env.DISABLE_BACKGROUND_CATALOG_SYNC;
    }
  }
}

runTests()
  .catch((err) => {
    console.error("Test failure:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
