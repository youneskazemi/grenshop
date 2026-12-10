import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "./index";
import {
  codeInventory,
  products,
  type FulfillmentMode,
  type ProductCategory,
} from "./schema";

interface SeedProduct {
  id: string;
  slug: string;
  category: ProductCategory;
  titleEn: string;
  titlePt: string;
  summaryEn: string;
  summaryPt: string;
  descriptionEn: string;
  descriptionPt: string;
  region: string;
  denomination: string;
  priceCents: number;
  fulfillmentMode: FulfillmentMode;
  deliveryEstimateEn: string;
  deliveryEstimatePt: string;
  featured: boolean;
  codePrefix?: string;
}

const SEED_PRODUCTS: SeedProduct[] = [
  {
    id: "prod_steam_20",
    slug: "steam-global-20-gift-card",
    category: "gift_cards",
    titleEn: "Steam Global $20 Gift Card",
    titlePt: "Cartao Presente Steam Global $20",
    summaryEn: "Instant wallet voucher for PC games, DLCs, and in-game purchases.",
    summaryPt: "Voucher instantaneo de saldo para jogos de PC, DLCs e compras no jogo.",
    descriptionEn:
      "Authorized digital wallet code redeemable on USD/Global Steam accounts. Issued as a single-use alphanumeric code directly inside your GrenShop order vault once USDT settlement confirms. Check account currency compatibility before redeeming.",
    descriptionPt:
      "Codigo digital de saldo resgatavel em contas Steam USD/Global. Emitido como codigo alfanumerico de uso unico diretamente no seu painel de pedidos GrenShop apos confirmacao em USDT. Verifique a moeda da sua conta antes do resgate.",
    region: "Global (USD)",
    denomination: "$20 USD",
    priceCents: 2050,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant after 1 confirmation",
    deliveryEstimatePt: "Imediato apos 1 confirmacao",
    featured: true,
    codePrefix: "STM20",
  },
  {
    id: "prod_apple_us_25",
    slug: "apple-app-store-us-25-card",
    category: "gift_cards",
    titleEn: "Apple App Store US $25 Card",
    titlePt: "Cartao Apple App Store EUA $25",
    summaryEn: "Prepaid US Apple ID balance for apps, iCloud storage, and subscriptions.",
    summaryPt: "Saldo pre-pago Apple ID dos EUA para apps, iCloud e assinaturas.",
    descriptionEn:
      "Digital US App Store and iTunes gift code for United States Apple ID accounts only. Cannot be redeemed on non-US storefronts. Delivered immediately from verified inventory upon confirmed USDT payment.",
    descriptionPt:
      "Codigo digital da App Store e iTunes dos Estados Unidos, valido apenas para contas Apple ID americanas. Nao pode ser resgatado em lojas de outras regioes. Entrega imediata apos confirmacao do pagamento em USDT.",
    region: "United States",
    denomination: "$25 USD",
    priceCents: 2575,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant after 1 confirmation",
    deliveryEstimatePt: "Imediato apos 1 confirmacao",
    featured: true,
    codePrefix: "APL25",
  },
  {
    id: "prod_psn_us_50",
    slug: "playstation-store-us-50-card",
    category: "gift_cards",
    titleEn: "PlayStation Store US $50 Card",
    titlePt: "Cartao PlayStation Store EUA $50",
    summaryEn: "Official wallet top-up voucher for PS5 and PS4 US region accounts.",
    summaryPt: "Voucher de saldo oficial para contas PlayStation EUA no PS5 e PS4.",
    descriptionEn:
      "12-character PlayStation Network wallet voucher redeemable on US PSN accounts. Use for PlayStation Plus renewals, full games, and add-ons. Delivered immediately after blockchain confirmation.",
    descriptionPt:
      "Voucher de 12 caracteres para carteira PlayStation Network, resgatavel em contas PSN dos EUA. Valido para renovacao PlayStation Plus, jogos e complementos. Entrega imediata apos confirmacao.",
    region: "United States",
    denomination: "$50 USD",
    priceCents: 5100,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant after 1 confirmation",
    deliveryEstimatePt: "Imediato apos 1 confirmacao",
    featured: true,
    codePrefix: "PSN50",
  },
  {
    id: "prod_jetbrains_1y",
    slug: "jetbrains-toolbox-1-year-license",
    category: "software_licenses",
    titleEn: "JetBrains All Products Pack (1 Year Voucher)",
    titlePt: "JetBrains All Products Pack (Voucher 1 Ano)",
    summaryEn: "Official single-user 1-year subscription redemption voucher for IDEs.",
    summaryPt: "Voucher oficial de assinatura individual de 1 ano para IDEs JetBrains.",
    descriptionEn:
      "Redemption key for a 1-year individual JetBrains All Products Pack subscription covering IntelliJ IDEA Ultimate, WebStorm, PyCharm Pro, GoLand, and Rider. Redeemed directly on your own JetBrains account.",
    descriptionPt:
      "Chave de resgate para 1 ano do pacote individual JetBrains All Products Pack, incluindo IntelliJ IDEA Ultimate, WebStorm, PyCharm Pro, GoLand e Rider. Resgatavel diretamente na sua propria conta JetBrains.",
    region: "Global",
    denomination: "12 Months",
    priceCents: 28900,
    fulfillmentMode: "manual_queue",
    deliveryEstimateEn: "Manual dispatch within 2 hours",
    deliveryEstimatePt: "Envio manual em ate 2 horas",
    featured: true,
  },
  {
    id: "prod_digitalocean_50",
    slug: "digitalocean-50-cloud-credit-voucher",
    category: "topup_vouchers",
    titleEn: "DigitalOcean $50 Cloud Credit Voucher",
    titlePt: "Voucher de Credito DigitalOcean $50",
    summaryEn: "Prepaid infrastructure credit code for Droplets, Postgres, and Spaces.",
    summaryPt: "Codigo de credito pre-pago para Droplets, Postgres e Spaces.",
    descriptionEn:
      "Valid prepaid promo/credit voucher for eligible DigitalOcean billing accounts. Check eligibility on your billing page before purchase; non-transferable once redeemed.",
    descriptionPt:
      "Voucher de credito pre-pago valido para contas de faturamento elegiveis na DigitalOcean. Verifique a elegibilidade na sua pagina de cobranca antes da compra.",
    region: "Global",
    denomination: "$50 Credit",
    priceCents: 5200,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant after 1 confirmation",
    deliveryEstimatePt: "Imediato apos 1 confirmacao",
    featured: false,
    codePrefix: "DOC50",
  },
  {
    id: "prod_mullvad_6m",
    slug: "mullvad-vpn-6-month-voucher",
    category: "software_licenses",
    titleEn: "Mullvad VPN 6-Month Voucher",
    titlePt: "Voucher Mullvad VPN 6 Meses",
    summaryEn: "Prepaid time voucher redeemable on your existing Mullvad account number.",
    summaryPt: "Voucher de tempo pre-pago resgatavel no seu numero de conta Mullvad.",
    descriptionEn:
      "Official 6-month (180-day) Mullvad VPN time voucher. Apply directly inside mullvad.net/account using your own anonymous account number. Delivered instantly from verified code stock.",
    descriptionPt:
      "Voucher oficial de 6 meses (180 dias) para Mullvad VPN. Aplique diretamente em mullvad.net/account usando seu proprio numero de conta. Entrega imediata do estoque verificado.",
    region: "Global",
    denomination: "6 Months",
    priceCents: 3300,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant after 1 confirmation",
    deliveryEstimatePt: "Imediato apos 1 confirmacao",
    featured: true,
    codePrefix: "MLV6M",
  },
  {
    id: "prod_nintendo_35",
    slug: "nintendo-eshop-us-35-card",
    category: "gift_cards",
    titleEn: "Nintendo eShop US $35 Card",
    titlePt: "Cartao Nintendo eShop EUA $35",
    summaryEn: "Digital wallet code for Nintendo Switch US eShop purchases.",
    summaryPt: "Codigo digital de saldo para compras na Nintendo eShop dos EUA.",
    descriptionEn:
      "Official 16-character Nintendo eShop digital card for US region Nintendo accounts. Delivered immediately into your order receipt after confirmed USDT payment.",
    descriptionPt:
      "Cartao digital oficial de 16 caracteres da Nintendo eShop para contas Nintendo dos EUA. Entregue imediatamente no recibo do pedido apos confirmacao em USDT.",
    region: "United States",
    denomination: "$35 USD",
    priceCents: 3600,
    fulfillmentMode: "instant_code",
    deliveryEstimateEn: "Instant after 1 confirmation",
    deliveryEstimatePt: "Imediato apos 1 confirmacao",
    featured: false,
    codePrefix: "NES35",
  },
  {
    id: "prod_notion_plus_1y",
    slug: "notion-plus-1-year-gift-voucher",
    category: "topup_vouchers",
    titleEn: "Notion Plus Workspace Gift Credit (1 Year)",
    titlePt: "Credito Presente Notion Plus Workspace (1 Ano)",
    summaryEn: "Workspace billing credit voucher dispatched to your verified workspace email.",
    summaryPt: "Voucher de credito de cobranca enviado para o e-mail do seu workspace.",
    descriptionEn:
      "Authorized Notion Plus annual billing credit voucher applied to your own Notion workspace. Dispatched manually by our fulfillment desk within 2 hours of USDT confirmation.",
    descriptionPt:
      "Voucher de credito anual autorizado para o plano Notion Plus aplicado ao seu proprio workspace Notion. Enviado manualmente pela nossa equipe em ate 2 horas apos confirmacao em USDT.",
    region: "Global",
    denomination: "12 Months",
    priceCents: 12000,
    fulfillmentMode: "manual_queue",
    deliveryEstimateEn: "Manual dispatch within 2 hours",
    deliveryEstimatePt: "Envio manual em ate 2 horas",
    featured: false,
  },
];

async function seed() {
  for (const item of SEED_PRODUCTS) {
    await db
      .insert(products)
      .values({
        id: item.id,
        slug: item.slug,
        category: item.category,
        titleEn: item.titleEn,
        titlePt: item.titlePt,
        summaryEn: item.summaryEn,
        summaryPt: item.summaryPt,
        descriptionEn: item.descriptionEn,
        descriptionPt: item.descriptionPt,
        region: item.region,
        denomination: item.denomination,
        priceCents: item.priceCents,
        fulfillmentMode: item.fulfillmentMode,
        deliveryEstimateEn: item.deliveryEstimateEn,
        deliveryEstimatePt: item.deliveryEstimatePt,
        active: true,
        featured: item.featured,
      })
      .onConflictDoUpdate({
        target: products.id,
        set: {
          titleEn: item.titleEn,
          titlePt: item.titlePt,
          summaryEn: item.summaryEn,
          summaryPt: item.summaryPt,
          descriptionEn: item.descriptionEn,
          descriptionPt: item.descriptionPt,
          priceCents: item.priceCents,
          fulfillmentMode: item.fulfillmentMode,
          deliveryEstimateEn: item.deliveryEstimateEn,
          deliveryEstimatePt: item.deliveryEstimatePt,
          featured: item.featured,
        },
      });

    if (item.fulfillmentMode === "instant_code" && item.codePrefix) {
      const existingCount = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(codeInventory)
        .where(eq(codeInventory.productId, item.id));

      const current = existingCount[0]?.count ?? 0;
      const toCreate = Math.max(0, 8 - current);
      for (let i = 0; i < toCreate; i++) {
        const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
        await db.insert(codeInventory).values({
          id: crypto.randomUUID(),
          productId: item.id,
          codeValue: `DEMO-${item.codePrefix}-${suffix.slice(0, 4)}-${suffix.slice(4, 8)}`,
          status: "available",
        });
      }
    }
  }

  console.log("Seed complete: 8 products and synthetic demo codes ready.");
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
