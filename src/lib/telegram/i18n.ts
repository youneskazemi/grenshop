import {
  type AppLocale,
  isAppLocale,
  LOCALE_META,
  normalizeAppLocale,
} from "@/i18n/routing";
import type { StorefrontCollectionId } from "@/lib/product-catalog-meta";
import type { BotCommand } from "@/lib/telegram/api";

export type BotLocale = AppLocale;
export const isBotLocale = isAppLocale;
export const normalizeBotLocale = normalizeAppLocale;

export const SUPPORTED_BOT_LOCALES: ReadonlyArray<{
  code: BotLocale;
  label: string;
}> = LOCALE_META.map((m) => ({
  code: m.code,
  label: `${m.flagEmoji} ${m.nativeLabel}`,
}));

export const COLLECTION_ICONS: Record<StorefrontCollectionId, string> = {
  ai_tools: "🤖",
  ai_media: "🎬",
  design_editing: "🎨",
  vpn_security: "🛡",
  streaming: "🎵",
  software_office: "🔑",
  cloud_accounts: "☁️",
  gift_cards: "🎁",
};

interface BotDictionary {
  replyShop: string;
  replySearch: string;
  replyWallet: string;
  replyOrders: string;
  replyLang: string;
  replySupport: string;
  collections: Record<StorefrontCollectionId, string>;
  homeTitle: string;
  homeSubtitle: string;
  homeWalletLine: (bal: string) => string;
  homeCatalogLine: (count: number) => string;
  btnBrowseShop: string;
  btnFeatured: string;
  btnSearch: string;
  btnWallet: string;
  btnOrders: string;
  btnOpenWebsite: string;
  btnBack: string;
  btnBackHome: string;
  btnRefresh: string;
  btnCancel: string;
  shopTitle: string;
  shopSubtitle: string;
  featuredTitle: string;
  searchPrompt: string;
  searchTitle: (q: string, count: number) => string;
  searchEmpty: (q: string) => string;
  allBrands: string;
  pageLabel: (page: number, total: number) => string;
  prevBtn: string;
  nextBtn: string;
  instantBadge: string;
  manualBadge: string;
  inStockLabel: (count: number) => string;
  outOfStockLabel: string;
  manualStockLabel: string;
  priceLabel: string;
  deliveryLabel: string;
  stockLabel: string;
  formatLabel: string;
  warrantyLabel: string;
  durationLabel: string;
  quotaLabel: string;
  devicesLabel: string;
  vpnWarning: string;
  apiEndpointLabel: string;
  btnBuyNow: string;
  btnNotifyRestock: string;
  btnCancelNotify: string;
  notifySubscribedToast: string;
  notifyUnsubscribedToast: string;
  btnAlertsOn: string;
  btnAlertsOff: string;
  alertsEnabledToast: string;
  alertsDisabledToast: string;
  alertsStatusText: (enabled: boolean) => string;
  btnSiblingPlans: (count: number) => string;
  btnViewWeb: string;
  siblingPlansTitle: (brand: string) => string;
  productNotFound: string;
  productOutOfStock: string;
  checkoutQtyPrompt: (title: string, unitPrice: string) => string;
  checkoutMonthsPrompt: (title: string, unitPrice: string) => string;
  monthOption: (m: number, price: string) => string;
  checkoutTargetEmailPrompt: (title: string) => string;
  btnUseEmail: (email: string) => string;
  invalidEmail: string;
  checkoutAccountsPrompt: (title: string, count: number) => string;
  invalidAccountsCount: (count: number) => string;
  duplicateAccounts: string;
  checkoutSummaryTitle: string;
  checkoutSummaryQty: (qty: number, months?: number) => string;
  checkoutSummaryTargetEmail: (email: string) => string;
  checkoutSummaryAccounts: (accounts: string[]) => string;
  checkoutSummaryTotal: (total: string) => string;
  checkoutSummaryWallet: (bal: string) => string;
  btnPayWallet: (total: string) => string;
  btnPayCrypto: string;
  btnTopupFirst: (shortfall: string) => string;
  chooseNetworkTitle: (total: string) => string;
  noCryptoMethodsMsg: string;
  orderConfirmedTitle: (orderNum: string) => string;
  orderDeliveredTitle: (orderNum: string) => string;
  orderPaidWaiting: (orderNum: string) => string;
  remainingBalance: (bal: string) => string;
  cryptoInvoiceCaption: (p: {
    orderNumber: string;
    title: string;
    payAmount: string;
    currency: string;
    network: string;
    payAddress: string;
    expiresMinutes: number;
  }) => string;
  btnCheckStatus: string;
  btnOpenCheckout: string;
  btnRevealCode: string;
  btnSimPaid: string;
  cancelledMsg: string;
  sessionExpired: string;
  walletTitle: string;
  walletBalanceLine: (bal: string) => string;
  walletRecentTitle: string;
  walletNoTx: string;
  btnTopupUsdt: string;
  topupAmountPrompt: string;
  invalidTopupAmount: string;
  topupNetworkPrompt: (amount: string) => string;
  topupInvoiceCaption: (p: {
    ref: string;
    payAmount: string;
    currency: string;
    network: string;
    payAddress: string;
    expiresMinutes: number;
  }) => string;
  topupConfirmedMsg: (ref: string, bal: string) => string;
  ordersTitle: string;
  ordersEmpty: string;
  orderDetailTitle: (orderNum: string) => string;
  orderNotFound: string;
  deliveredPayloadTitle: (orderNum: string) => string;
  noPayloadYet: string;
  langPrompt: string;
  langSaved: string;
  helpText: (appUrl: string, supportUsername: string) => string;
  btnContactSupport: (supportUsername: string) => string;
  adminDenied: string;
  adminTitle: string;
  adminPendingTitle: string;
  adminNoPending: string;
  adminSyncDone: (imported: number, deactivated: number) => string;
  btnAdminRefresh: string;
  btnAdminSync: string;
  btnAdminQueue: string;
  btnAdminRetry: string;
  btnAdminCheckSupplier: string;
  paymentStates: Record<string, string>;
  fulfillmentStates: Record<string, string>;
}

const EN: BotDictionary = {
  replyShop: "🛍 Shop",
  replySearch: "🔎 Search",
  replyWallet: "💰 Wallet",
  replyOrders: "📦 My Orders",
  replyLang: "🌐 Language",
  replySupport: "💬 Support",
  collections: {
    ai_tools: "AI & API Credits",
    ai_media: "AI Video & Voice",
    design_editing: "Design & Editing",
    vpn_security: "VPN & Security",
    streaming: "Streaming & Music",
    software_office: "Software & Office",
    cloud_accounts: "Cloud & Accounts",
    gift_cards: "Gift Cards & Vouchers",
  },
  homeTitle: "GrenShop — Your Digital World, Simplified.",
  homeSubtitle:
    "Authorized gift cards, AI & software licenses, and prepaid vouchers settled in USDT with automated delivery.",
  homeWalletLine: (bal) => `💰 Wallet balance: <b>${bal}</b>`,
  homeCatalogLine: (count) => `🛍 Active catalog: <b>${count}</b> products ready`,
  btnBrowseShop: "🛍 Browse Categories",
  btnFeatured: "⭐ Featured",
  btnSearch: "🔎 Search",
  btnWallet: "💰 Wallet",
  btnOrders: "📦 My Orders",
  btnOpenWebsite: "🌐 Open Website",
  btnBack: "← Back",
  btnBackHome: "🏠 Home",
  btnRefresh: "🔄 Refresh",
  btnCancel: "❌ Cancel",
  shopTitle: "🛍 <b>Browse Categories</b>",
  shopSubtitle: "Choose a category below to explore live stock and prices:",
  featuredTitle: "⭐ <b>Featured Products</b>",
  searchPrompt:
    "🔎 Send a keyword to search (e.g. <code>Claude</code>, <code>ChatGPT</code>, <code>Canva</code>, <code>Netflix</code>, <code>NordVPN</code>):\n\nSend /cancel to cancel.",
  searchTitle: (q, count) => `🔎 Results for <b>${q}</b> (${count})`,
  searchEmpty: (q) => `No active products matched <b>${q}</b>. Try another keyword:`,
  allBrands: "All brands",
  pageLabel: (p, t) => `Page ${p}/${t}`,
  prevBtn: "◀ Prev",
  nextBtn: "Next ▶",
  instantBadge: "⚡ Instant",
  manualBadge: "🕒 Manual Queue",
  inStockLabel: (c) => `${c} in stock`,
  outOfStockLabel: "Out of stock",
  manualStockLabel: "Fulfilled to order",
  priceLabel: "Price",
  deliveryLabel: "Delivery",
  stockLabel: "Stock",
  formatLabel: "Format",
  warrantyLabel: "Warranty",
  durationLabel: "Duration",
  quotaLabel: "Spec / Quota",
  devicesLabel: "Devices",
  vpnWarning: "⚠️ Requires VPN during activation. Read notes carefully.",
  apiEndpointLabel: "API Base URL",
  btnBuyNow: "🛒 Buy Now",
  btnNotifyRestock: "🔔 Notify Me When Back in Stock",
  btnCancelNotify: "🔕 Cancel Restock Alert",
  notifySubscribedToast: "✅ You'll get a DM as soon as this item is back in stock!",
  notifyUnsubscribedToast: "🔕 Restock alert cancelled.",
  btnAlertsOn: "🔔 Stock Alerts: ON",
  btnAlertsOff: "🔕 Stock Alerts: OFF",
  alertsEnabledToast: "🔔 Live stock & restock alerts enabled in this chat!",
  alertsDisabledToast: "🔕 Live stock alerts muted. Re-enable anytime with /alerts.",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>In-Bot Stock Alerts: ON</b>\n\nYou will receive live restock, back-in-stock, and new product notifications right here in this chat."
      : "🔕 <b>In-Bot Stock Alerts: OFF</b>\n\nLive broadcast notifications are paused. Tap below anytime to turn them back on.",
  btnSiblingPlans: (c) => `📋 Other Plans (${c})`,
  btnViewWeb: "🌐 View on Site",
  siblingPlansTitle: (b) => `📋 <b>Other plans for ${b}</b>`,
  productNotFound: "This product is no longer available.",
  productOutOfStock: "This product is currently out of stock.",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nUnit price: <b>${unitPrice}</b>\n\nSelect quantity:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nBase price: <b>${unitPrice}/month</b>\n\nSelect subscription duration:`,
  monthOption: (m, price) => `${m} ${m === 1 ? "month" : "months"} (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\nSend the <b>target email address</b> that should receive this slot invitation (or tap your saved email below).\n\nSend /cancel to cancel.`,
  btnUseEmail: (email) => `📧 Use ${email}`,
  invalidEmail: "Please send a valid email address (e.g. you@example.com):",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\nSend <b>${count}</b> unique account identifier(s) to upgrade (one per line or comma-separated).\n\nSend /cancel to cancel.`,
  invalidAccountsCount: (count) =>
    `Please send exactly <b>${count}</b> account identifier(s) (one per line):`,
  duplicateAccounts:
    "Duplicate account identifiers are not allowed. Please send unique accounts:",
  checkoutSummaryTitle: "🧾 <b>Confirm Your Order</b>",
  checkoutSummaryQty: (qty, months) =>
    months
      ? `Quantity: <b>${qty}</b> · Duration: <b>${months} mo</b>`
      : `Quantity: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `Target email: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) =>
    `Accounts: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `Total: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `Your wallet: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 Pay ${t} from Wallet`,
  btnPayCrypto: "🪙 Pay with Crypto (On-Chain)",
  btnTopupFirst: (shortfall) => `➕ Top Up Wallet (short ${shortfall})`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>Select Crypto Token & Network</b>\nOrder total: <b>${t}</b>\n\n⚠️ Always send the exact token & network selected.`,
  noCryptoMethodsMsg:
    "⚠️ No crypto payment networks are currently active. Please pay with your Wallet balance or contact support.",
  orderConfirmedTitle: (num) => `✅ <b>Order ${num} Confirmed</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>Order ${num} Delivered</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>Order ${num} Paid — Processing</b>\nYour order has been submitted and is awaiting dispatch.`,
  remainingBalance: (bal) => `Remaining wallet balance: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>Order ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 Send exact: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Network: <b>${network}</b>`,
      `📬 Address: <code>${payAddress}</code>`,
      `⏱ Window: ~${expiresMinutes} min`,
      ``,
      `⚠️ Send only <b>${currency}</b> on <b>${network}</b>. Tap the amount or address to copy.`,
    ].join("\n"),
  btnCheckStatus: "🔄 Check Status",
  btnOpenCheckout: "🌐 Open Checkout Page",
  btnRevealCode: "🔑 View Delivered Code",
  btnSimPaid: "🧪 Sandbox: Confirm Payment",
  cancelledMsg: "Cancelled. Returned to main menu.",
  sessionExpired: "Session expired. Please select the product again.",
  walletTitle: "💰 <b>Your GrenShop Wallet</b>",
  walletBalanceLine: (bal) => `Available balance: <b>${bal}</b>`,
  walletRecentTitle: "Recent activity:",
  walletNoTx: "No wallet transactions yet.",
  btnTopupUsdt: "➕ Top Up with USDT",
  topupAmountPrompt:
    "💵 <b>Top Up Wallet with USDT</b>\nChoose a quick amount or type any amount in USD (between <code>1</code> and <code>10000</code>):\n\nSend /cancel to cancel.",
  invalidTopupAmount:
    "Please enter a valid amount between 1 and 10000 (e.g. <code>25</code>):",
  topupNetworkPrompt: (amt) =>
    `🌐 <b>Select Crypto Token & Network for ${amt} Top-Up</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>Wallet Top-Up ${ref}</b>`,
      ``,
      `💵 Send exact: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Network: <b>${network}</b>`,
      `📬 Address: <code>${payAddress}</code>`,
      `⏱ Window: ~${expiresMinutes} min`,
      ``,
      `⚠️ Send only <b>${currency}</b> on <b>${network}</b>. Balance credits automatically once confirmed.`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ Top-up <b>${ref}</b> confirmed!\nNew balance: <b>${bal}</b>`,
  ordersTitle: "📦 <b>Your Orders & Code Vault</b>",
  ordersEmpty:
    "You have no orders yet. Tap 🛍 Shop to browse digital products!",
  orderDetailTitle: (num) => `🧾 <b>Order ${num}</b>`,
  orderNotFound: "Order not found.",
  deliveredPayloadTitle: (num) => `🔑 <b>Delivered Content — ${num}</b>`,
  noPayloadYet: "Delivered content is not ready yet.",
  langPrompt: "🌐 <b>Select Language / Escolha o Idioma</b>",
  langSaved: "✅ Language set to <b>English</b>.",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>GrenShop Support & USDT Guide</b>`,
      ``,
      `👤 <b>Live Support:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>Match token & network:</b> Always send the exact token on the selected network shown on your invoice.`,
      `2️⃣ <b>Send exact amount:</b> Cover exchange withdrawal fees so the net amount matches the invoice.`,
      `3️⃣ <b>Instant Wallet Checkout:</b> Top up your GrenShop wallet once and check out in one tap with zero per-order chain wait.`,
      `4️⃣ <b>Delivery & Refunds:</b> Delivered codes are final unless verified invalid; unpaid expired invoices cancel cleanly.`,
      ``,
      `🌐 Website: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 Contact @${supportUsername}`,
  adminDenied: "⛔ Admin access required.",
  adminTitle: "🛠 <b>GrenShop Admin Panel</b>",
  adminPendingTitle: "📋 <b>Pending Manual / Supplier Orders</b>",
  adminNoPending: "✅ No orders waiting in manual queue.",
  adminSyncDone: (imp, deact) =>
    `✅ Synced: ${imp} product(s), ${deact} deactivated.`,
  btnAdminRefresh: "🔄 Refresh Balance",
  btnAdminSync: "🔁 Sync Canboso",
  btnAdminQueue: "📋 Pending Queue",
  btnAdminRetry: "🔁 Retry Canboso",
  btnAdminCheckSupplier: "🔍 Check Supplier",
  paymentStates: {
    pending: "⏳ Awaiting payment",
    confirming: "🔄 Confirming on chain",
    confirmed: "✅ Payment confirmed",
    underpaid: "⚠️ Underpaid",
    overpaid: "✅ Overpaid (confirmed)",
    expired: "❌ Expired",
    failed: "❌ Failed",
    refunded: "↩️ Refunded to wallet",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ Waiting for payment",
    fulfilled: "🎉 Fulfilled",
    manual_pending: "🕒 Processing / Queue",
    failed: "❌ Failed",
  },
};

const PT: BotDictionary = {
  replyShop: "🛍 Loja",
  replySearch: "🔎 Buscar",
  replyWallet: "💰 Carteira",
  replyOrders: "📦 Meus Pedidos",
  replyLang: "🌐 Idioma",
  replySupport: "💬 Suporte",
  collections: {
    ai_tools: "IA e Creditos API",
    ai_media: "IA Video e Voz",
    design_editing: "Design e Edicao",
    vpn_security: "VPN e Seguranca",
    streaming: "Streaming e Musica",
    software_office: "Software e Office",
    cloud_accounts: "Nuvem e Contas",
    gift_cards: "Cartoes e Vouchers",
  },
  homeTitle: "GrenShop — Seu Mundo Digital, Simplificado.",
  homeSubtitle:
    "Cartoes digitais, licencas de IA e software e vouchers pagos em USDT com entrega automatizada.",
  homeWalletLine: (bal) => `💰 Saldo da carteira: <b>${bal}</b>`,
  homeCatalogLine: (count) =>
    `🛍 Catalogo ativo: <b>${count}</b> produtos disponiveis`,
  btnBrowseShop: "🛍 Ver Categorias",
  btnFeatured: "⭐ Destaques",
  btnSearch: "🔎 Buscar",
  btnWallet: "💰 Carteira",
  btnOrders: "📦 Meus Pedidos",
  btnOpenWebsite: "🌐 Abrir Site",
  btnBack: "← Voltar",
  btnBackHome: "🏠 Inicio",
  btnRefresh: "🔄 Atualizar",
  btnCancel: "❌ Cancelar",
  shopTitle: "🛍 <b>Categorias da Loja</b>",
  shopSubtitle: "Escolha uma categoria para ver estoque e precos ao vivo:",
  featuredTitle: "⭐ <b>Produtos em Destaque</b>",
  searchPrompt:
    "🔎 Envie uma palavra-chave para buscar (ex: <code>Claude</code>, <code>ChatGPT</code>, <code>Canva</code>, <code>Netflix</code>):\n\nEnvie /cancel para cancelar.",
  searchTitle: (q, count) => `🔎 Resultados para <b>${q}</b> (${count})`,
  searchEmpty: (q) =>
    `Nenhum produto ativo encontrado para <b>${q}</b>. Tente outro termo:`,
  allBrands: "Todas as marcas",
  pageLabel: (p, t) => `Pagina ${p}/${t}`,
  prevBtn: "◀ Anterior",
  nextBtn: "Proxima ▶",
  instantBadge: "⚡ Imediato",
  manualBadge: "🕒 Fila Manual",
  inStockLabel: (c) => `${c} em estoque`,
  outOfStockLabel: "Esgotado",
  manualStockLabel: "Sob encomenda",
  priceLabel: "Preco",
  deliveryLabel: "Entrega",
  stockLabel: "Estoque",
  formatLabel: "Formato",
  warrantyLabel: "Garantia",
  durationLabel: "Duracao",
  quotaLabel: "Cota / Spec",
  devicesLabel: "Dispositivos",
  vpnWarning: "⚠️ Requer VPN na ativacao. Leia os detalhes antes de comprar.",
  apiEndpointLabel: "URL Base da API",
  btnBuyNow: "🛒 Comprar Agora",
  btnNotifyRestock: "🔔 Avisar Quando Voltar",
  btnCancelNotify: "🔕 Cancelar Aviso",
  notifySubscribedToast: "✅ Avisaremos voce por mensagem assim que voltar ao estoque!",
  notifyUnsubscribedToast: "🔕 Aviso de estoque cancelado.",
  btnAlertsOn: "🔔 Alertas de Estoque: ON",
  btnAlertsOff: "🔕 Alertas de Estoque: OFF",
  alertsEnabledToast: "🔔 Alertas de estoque ativados neste chat!",
  alertsDisabledToast: "🔕 Alertas silenciados. Reative quando quiser com /alerts.",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>Alertas de Estoque no Bot: ON</b>\n\nVoce recebera avisos de reposicao, volta ao estoque e novos produtos direto aqui neste chat."
      : "🔕 <b>Alertas de Estoque no Bot: OFF</b>\n\nOs avisos automaticos estao pausados. Toque abaixo quando quiser reativar.",
  btnSiblingPlans: (c) => `📋 Outros Planos (${c})`,
  btnViewWeb: "🌐 Ver no Site",
  siblingPlansTitle: (b) => `📋 <b>Outros planos para ${b}</b>`,
  productNotFound: "Este produto nao esta mais disponivel.",
  productOutOfStock: "Este produto esta sem estoque no momento.",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nPreco unitario: <b>${unitPrice}</b>\n\nEscolha a quantidade:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nPreco base: <b>${unitPrice}/mes</b>\n\nEscolha a duracao:`,
  monthOption: (m, price) => `${m} ${m === 1 ? "mes" : "meses"} (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\nEnvie o <b>e-mail de destino</b> que recebera o convite do slot (ou toque no seu e-mail abaixo).\n\nEnvie /cancel para cancelar.`,
  btnUseEmail: (email) => `📧 Usar ${email}`,
  invalidEmail: "Envie um e-mail valido (ex: voce@exemplo.com):",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\nEnvie <b>${count}</b> identificador(es) unico(s) para upgrade (um por linha ou separados por virgula).\n\nEnvie /cancel para cancelar.`,
  invalidAccountsCount: (count) =>
    `Envie exatamente <b>${count}</b> identificador(es) de conta (um por linha):`,
  duplicateAccounts:
    "Identificadores duplicados nao sao permitidos. Envie contas unicas:",
  checkoutSummaryTitle: "🧾 <b>Confirmar Pedido</b>",
  checkoutSummaryQty: (qty, months) =>
    months
      ? `Quantidade: <b>${qty}</b> · Duracao: <b>${months} meses</b>`
      : `Quantidade: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `E-mail de destino: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) =>
    `Contas: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `Total: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `Sua carteira: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 Pagar ${t} com Carteira`,
  btnPayCrypto: "🪙 Pagar com Cripto (Rede)",
  btnTopupFirst: (shortfall) => `➕ Carregar Carteira (falta ${shortfall})`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>Escolha o Token e a Rede</b>\nTotal do pedido: <b>${t}</b>\n\n⚠️ Envie sempre exatamente o token e a rede selecionados.`,
  noCryptoMethodsMsg:
    "⚠️ Nenhuma rede cripto esta ativa no momento. Pague com saldo da carteira ou fale com o suporte.",
  orderConfirmedTitle: (num) => `✅ <b>Pedido ${num} Confirmado</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>Pedido ${num} Entregue</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>Pedido ${num} Pago — Processando</b>\nSeu pedido foi enviado e esta aguardando conclusao.`,
  remainingBalance: (bal) => `Saldo restante da carteira: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>Pedido ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 Envie exato: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Rede: <b>${network}</b>`,
      `📬 Endereco: <code>${payAddress}</code>`,
      `⏱ Prazo: ~${expiresMinutes} min`,
      ``,
      `⚠️ Envie apenas <b>${currency}</b> na rede <b>${network}</b>. Toque para copiar.`,
    ].join("\n"),
  btnCheckStatus: "🔄 Atualizar Status",
  btnOpenCheckout: "🌐 Abrir Pagina do Pedido",
  btnRevealCode: "🔑 Ver Codigo Entregue",
  btnSimPaid: "🧪 Sandbox: Confirmar Pagamento",
  cancelledMsg: "Cancelado. Voltando ao menu principal.",
  sessionExpired: "Sessao expirada. Selecione o produto novamente.",
  walletTitle: "💰 <b>Sua Carteira GrenShop</b>",
  walletBalanceLine: (bal) => `Saldo disponivel: <b>${bal}</b>`,
  walletRecentTitle: "Movimentacoes recentes:",
  walletNoTx: "Nenhuma movimentacao ainda.",
  btnTopupUsdt: "➕ Carregar com USDT",
  topupAmountPrompt:
    "💵 <b>Carregar Carteira com USDT</b>\nEscolha um valor ou digite qualquer valor em USD (entre <code>1</code> e <code>10000</code>):\n\nEnvie /cancel para cancelar.",
  invalidTopupAmount:
    "Informe um valor valido entre 1 e 10000 (ex: <code>25</code>):",
  topupNetworkPrompt: (amt) =>
    `🌐 <b>Escolha o Token e a Rede para recarga de ${amt}</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>Recarga de Carteira ${ref}</b>`,
      ``,
      `💵 Envie exato: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Rede: <b>${network}</b>`,
      `📬 Endereco: <code>${payAddress}</code>`,
      `⏱ Prazo: ~${expiresMinutes} min`,
      ``,
      `⚠️ Envie apenas <b>${currency}</b> na rede <b>${network}</b>. O credito e automatico apos confirmacao.`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ Recarga <b>${ref}</b> confirmada!\nNovo saldo: <b>${bal}</b>`,
  ordersTitle: "📦 <b>Seus Pedidos e Cofre</b>",
  ordersEmpty: "Voce ainda nao tem pedidos. Toque em 🛍 Loja para explorar!",
  orderDetailTitle: (num) => `🧾 <b>Pedido ${num}</b>`,
  orderNotFound: "Pedido nao encontrado.",
  deliveredPayloadTitle: (num) => `🔑 <b>Conteudo Entregue — ${num}</b>`,
  noPayloadYet: "O conteudo entregue ainda nao esta pronto.",
  langPrompt: "🌐 <b>Select Language / Escolha o Idioma</b>",
  langSaved: "✅ Idioma alterado para <b>Portugues (BR)</b>.",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>Suporte e Guia USDT GrenShop</b>`,
      ``,
      `👤 <b>Suporte ao Vivo:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>Confira token e rede:</b> Envie exatamente o token na rede exibida na sua fatura.`,
      `2️⃣ <b>Valor exato:</b> Considere taxas da corretora para chegar o valor exato da fatura.`,
      `3️⃣ <b>Carteira Instantanea:</b> Carregue seu saldo uma vez e compre em 1 clique sem esperar confirmacao por pedido.`,
      `4️⃣ <b>Entrega e Reembolso:</b> Codigos entregues sao finais, salvo erro comprovado na origem.`,
      ``,
      `🌐 Site: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 Falar com @${supportUsername}`,
  adminDenied: "⛔ Acesso restrito a administradores.",
  adminTitle: "🛠 <b>Painel Admin GrenShop</b>",
  adminPendingTitle: "📋 <b>Pedidos Pendentes (Fila Manual / Fornecedor)</b>",
  adminNoPending: "✅ Nenhum pedido aguardando na fila.",
  adminSyncDone: (imp, deact) =>
    `✅ Sincronizado: ${imp} produto(s), ${deact} desativado(s).`,
  btnAdminRefresh: "🔄 Atualizar Saldo",
  btnAdminSync: "🔁 Sincronizar Canboso",
  btnAdminQueue: "📋 Ver Fila Pendente",
  btnAdminRetry: "🔁 Tentar Canboso",
  btnAdminCheckSupplier: "🔍 Checar Fornecedor",
  paymentStates: {
    pending: "⏳ Aguardando pagamento",
    confirming: "🔄 Confirmando na rede",
    confirmed: "✅ Pagamento confirmado",
    underpaid: "⚠️ Pago a menor",
    overpaid: "✅ Pago a maior (confirmado)",
    expired: "❌ Expirado",
    failed: "❌ Falhou",
    refunded: "↩️ Reembolsado na carteira",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ Aguardando pagamento",
    fulfilled: "🎉 Entregue",
    manual_pending: "🕒 Processando / Fila",
    failed: "❌ Falhou",
  },
};

export function getBotDict(locale: BotLocale): BotDictionary {
  return BOT_DICTS[locale] ?? EN;
}

const VI: BotDictionary = {
  replyShop: "🛍 Cửa hàng",
  replySearch: "🔎 Tìm kiếm",
  replyWallet: "💰 Ví",
  replyOrders: "📦 Đơn hàng",
  replyLang: "🌐 Ngôn ngữ",
  replySupport: "💬 Hỗ trợ",
  collections: {
    ai_tools: "AI & API Credits",
    ai_media: "AI Video & Giọng nói",
    design_editing: "Thiết kế & Chỉnh sửa",
    vpn_security: "VPN & Bảo mật",
    streaming: "Phim & Âm nhạc",
    software_office: "Phần mềm & Office",
    cloud_accounts: "Đám mây & Tài khoản",
    gift_cards: "Thẻ quà tặng & Voucher",
  },
  homeTitle: "GrenShop — Thế giới số của bạn, đơn giản hơn.",
  homeSubtitle:
    "Thẻ quà tặng chính hãng, bản quyền AI & phần mềm và voucher trả trước thanh toán USDT giao tự động.",
  homeWalletLine: (bal) => `💰 Số dư ví: <b>${bal}</b>`,
  homeCatalogLine: (count) => `🛍 Danh mục hoạt động: <b>${count}</b> sản phẩm sẵn sàng`,
  btnBrowseShop: "🛍 Xem danh mục",
  btnFeatured: "⭐ Nổi bật",
  btnSearch: "🔎 Tìm kiếm",
  btnWallet: "💰 Ví",
  btnOrders: "📦 Đơn hàng",
  btnOpenWebsite: "🌐 Mở Website",
  btnBack: "← Quay lại",
  btnBackHome: "🏠 Trang chủ",
  btnRefresh: "🔄 Làm mới",
  btnCancel: "❌ Hủy",
  shopTitle: "🛍 <b>Danh mục sản phẩm</b>",
  shopSubtitle: "Chọn danh mục bên dưới để xem tồn kho và giá trực tiếp:",
  featuredTitle: "⭐ <b>Sản phẩm nổi bật</b>",
  searchPrompt:
    "🔎 Gửi từ khóa tìm kiếm (vd: <code>Claude</code>, <code>ChatGPT</code>, <code>Canva</code>, <code>Netflix</code>):\n\nGửi /cancel để hủy.",
  searchTitle: (q, count) => `🔎 Kết quả cho <b>${q}</b> (${count})`,
  searchEmpty: (q) => `Không có sản phẩm nào khớp với <b>${q}</b>. Thử từ khóa khác:`,
  allBrands: "Tất cả thương hiệu",
  pageLabel: (p, t) => `Trang ${p}/${t}`,
  prevBtn: "◀ Trước",
  nextBtn: "Tiếp ▶",
  instantBadge: "⚡ Tức thì",
  manualBadge: "🕒 Thủ công",
  inStockLabel: (c) => `Còn ${c}`,
  outOfStockLabel: "Hết hàng",
  manualStockLabel: "Xử lý theo đơn",
  priceLabel: "Giá",
  deliveryLabel: "Giao hàng",
  stockLabel: "Tồn kho",
  formatLabel: "Định dạng",
  warrantyLabel: "Bảo hành",
  durationLabel: "Thời hạn",
  quotaLabel: "Thông số / Hạn mức",
  devicesLabel: "Thiết bị",
  vpnWarning: "⚠️ Cần VPN khi kích hoạt. Vui lòng đọc kỹ ghi chú.",
  apiEndpointLabel: "URL gốc API",
  btnBuyNow: "🛒 Mua ngay",
  btnNotifyRestock: "🔔 Báo khi có hàng lại",
  btnCancelNotify: "🔕 Hủy thông báo có hàng",
  notifySubscribedToast: "✅ Bạn sẽ nhận tin nhắn ngay khi sản phẩm có hàng lại!",
  notifyUnsubscribedToast: "🔕 Đã hủy thông báo có hàng lại.",
  btnAlertsOn: "🔔 Thông báo kho: BẬT",
  btnAlertsOff: "🔕 Thông báo kho: TẮT",
  alertsEnabledToast: "🔔 Đã bật thông báo nhập hàng trực tiếp trong bot!",
  alertsDisabledToast: "🔕 Đã tắt thông báo kho. Bật lại bất cứ lúc nào bằng /alerts.",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>Thông báo kho trong Bot: BẬT</b>\n\nBạn sẽ nhận thông báo khi hàng về lại, bổ sung kho và sản phẩm mới ngay tại đây."
      : "🔕 <b>Thông báo kho trong Bot: TẮT</b>\n\nThông báo tự động đang tạm dừng. Chạm bên dưới để bật lại.",
  btnSiblingPlans: (c) => `📋 Gói khác (${c})`,
  btnViewWeb: "🌐 Xem trên Web",
  siblingPlansTitle: (b) => `📋 <b>Các gói khác của ${b}</b>`,
  productNotFound: "Sản phẩm này không còn khả dụng.",
  productOutOfStock: "Sản phẩm này hiện đã hết hàng.",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nĐơn giá: <b>${unitPrice}</b>\n\nChọn số lượng:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nGiá cơ bản: <b>${unitPrice}/tháng</b>\n\nChọn thời hạn gói:`,
  monthOption: (m, price) => `${m} tháng (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\nGửi <b>email đích</b> nhận lời mời slot (hoặc chọn email đã lưu bên dưới).\n\nGửi /cancel để hủy.`,
  btnUseEmail: (email) => `📧 Dùng ${email}`,
  invalidEmail: "Vui lòng gửi địa chỉ email hợp lệ (vd: you@example.com):",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\nGửi <b>${count}</b> tài khoản cần nâng cấp (mỗi dòng 1 hoặc cách nhau bởi dấu phẩy).\n\nGửi /cancel để hủy.`,
  invalidAccountsCount: (count) =>
    `Vui lòng gửi chính xác <b>${count}</b> tài khoản (mỗi dòng 1 mục):`,
  duplicateAccounts: "Không được trùng lặp tài khoản. Vui lòng gửi các tài khoản khác nhau:",
  checkoutSummaryTitle: "🧾 <b>Xác nhận đơn hàng</b>",
  checkoutSummaryQty: (qty, months) =>
    months
      ? `Số lượng: <b>${qty}</b> · Thời hạn: <b>${months} tháng</b>`
      : `Số lượng: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `Email đích: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) => `Tài khoản: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `Tổng cộng: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `Ví của bạn: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 Thanh toán ${t} bằng Ví`,
  btnPayCrypto: "🪙 Thanh toán Crypto (On-Chain)",
  btnTopupFirst: (shortfall) => `➕ Nạp Ví (còn thiếu ${shortfall})`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>Chọn Token & Mạng Crypto</b>\nTổng đơn hàng: <b>${t}</b>\n\n⚠️ Luôn gửi đúng token và mạng đã chọn.`,
  noCryptoMethodsMsg:
    "⚠️ Hiện chưa bật mạng thanh toán crypto nào. Vui lòng trả bằng Ví hoặc liên hệ hỗ trợ.",
  orderConfirmedTitle: (num) => `✅ <b>Đơn ${num} đã xác nhận</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>Đơn ${num} đã giao</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>Đơn ${num} đã thanh toán — Đang xử lý</b>\nĐơn hàng đã được gửi và đang chờ bàn giao.`,
  remainingBalance: (bal) => `Số dư ví còn lại: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>Đơn hàng ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 Gửi chính xác: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Mạng: <b>${network}</b>`,
      `📬 Địa chỉ: <code>${payAddress}</code>`,
      `⏱ Thời hạn: ~${expiresMinutes} phút`,
      ``,
      `⚠️ Chỉ gửi <b>${currency}</b> trên mạng <b>${network}</b>. Chạm để sao chép.`,
    ].join("\n"),
  btnCheckStatus: "🔄 Kiểm tra trạng thái",
  btnOpenCheckout: "🌐 Mở trang hóa đơn",
  btnRevealCode: "🔑 Xem mã đã giao",
  btnSimPaid: "🧪 Sandbox: Xác nhận thanh toán",
  cancelledMsg: "Đã hủy. Quay lại menu chính.",
  sessionExpired: "Phiên đã hết hạn. Vui lòng chọn lại sản phẩm.",
  walletTitle: "💰 <b>Ví GrenShop của bạn</b>",
  walletBalanceLine: (bal) => `Số dư khả dụng: <b>${bal}</b>`,
  walletRecentTitle: "Hoạt động gần đây:",
  walletNoTx: "Chưa có giao dịch ví nào.",
  btnTopupUsdt: "➕ Nạp bằng USDT",
  topupAmountPrompt:
    "💵 <b>Nạp Ví bằng USDT</b>\nChọn mức nhanh hoặc nhập số tiền USD (từ <code>1</code> đến <code>10000</code>):\n\nGửi /cancel để hủy.",
  invalidTopupAmount: "Nhập số tiền hợp lệ từ 1 đến 10000 (vd: <code>25</code>):",
  topupNetworkPrompt: (amt) => `🌐 <b>Chọn Token & Mạng để nạp ${amt}</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>Nạp Ví ${ref}</b>`,
      ``,
      `💵 Gửi chính xác: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Mạng: <b>${network}</b>`,
      `📬 Địa chỉ: <code>${payAddress}</code>`,
      `⏱ Thời hạn: ~${expiresMinutes} phút`,
      ``,
      `⚠️ Chỉ gửi <b>${currency}</b> trên mạng <b>${network}</b>. Tự động cộng sau khi xác nhận.`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ Nạp tiền <b>${ref}</b> thành công!\nSố dư mới: <b>${bal}</b>`,
  ordersTitle: "📦 <b>Đơn hàng & Kho mã số</b>",
  ordersEmpty: "Bạn chưa có đơn hàng nào. Chạm 🛍 Cửa hàng để khám phá!",
  orderDetailTitle: (num) => `🧾 <b>Đơn hàng ${num}</b>`,
  orderNotFound: "Không tìm thấy đơn hàng.",
  deliveredPayloadTitle: (num) => `🔑 <b>Nội dung đã giao — ${num}</b>`,
  noPayloadYet: "Nội dung giao hàng chưa sẵn sàng.",
  langPrompt: "🌐 <b>Chọn ngôn ngữ / Select Language</b>",
  langSaved: "✅ Đã chuyển ngôn ngữ sang <b>Tiếng Việt</b>.",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>Hỗ trợ GrenShop & Hướng dẫn USDT</b>`,
      ``,
      `👤 <b>Hỗ trợ trực tiếp:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>Đúng token & mạng:</b> Luôn gửi đúng token và mạng hiển thị trên hóa đơn.`,
      `2️⃣ <b>Đúng số tiền:</b> Tính cả phí rút sàn để số nhận khớp với hóa đơn.`,
      `3️⃣ <b>Ví thanh toán tức thì:</b> Nạp một lần và thanh toán 1 chạm không cần chờ xác nhận từng đơn.`,
      `4️⃣ <b>Giao hàng & Hoàn tiền:</b> Mã đã giao là cuối cùng trừ khi xác minh lỗi; hóa đơn hết hạn tự hủy không mất phí.`,
      ``,
      `🌐 Website: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 Nhắn @${supportUsername}`,
  adminDenied: "⛔ Yêu cầu quyền quản trị.",
  adminTitle: "🛠 <b>Bảng điều khiển Admin GrenShop</b>",
  adminPendingTitle: "📋 <b>Đơn hàng chờ xử lý</b>",
  adminNoPending: "✅ Không có đơn nào đang chờ.",
  adminSyncDone: (imp, deact) =>
    `✅ Đã đồng bộ: ${imp} sản phẩm, ${deact} đã ẩn.`,
  btnAdminRefresh: "🔄 Cập nhật số dư",
  btnAdminSync: "🔁 Đồng bộ Canboso",
  btnAdminQueue: "📋 Hàng đợi",
  btnAdminRetry: "🔁 Thử lại Canboso",
  btnAdminCheckSupplier: "🔍 Kiểm tra nhà cung cấp",
  paymentStates: {
    pending: "⏳ Chờ thanh toán",
    confirming: "🔄 Đang xác nhận",
    confirmed: "✅ Đã xác nhận",
    underpaid: "⚠️ Thiếu tiền",
    overpaid: "✅ Dư tiền (đã xác nhận)",
    expired: "❌ Hết hạn",
    failed: "❌ Thất bại",
    refunded: "↩️ Đã hoàn về ví",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ Chờ thanh toán",
    fulfilled: "🎉 Đã giao",
    manual_pending: "🕒 Đang xử lý",
    failed: "❌ Thất bại",
  },
};

const ZH: BotDictionary = {
  replyShop: "🛍 商店",
  replySearch: "🔎 搜索",
  replyWallet: "💰 钱包",
  replyOrders: "📦 我的订单",
  replyLang: "🌐 语言",
  replySupport: "💬 客服",
  collections: {
    ai_tools: "AI 与 API 额度",
    ai_media: "AI 视频与语音",
    design_editing: "设计与剪辑",
    vpn_security: "VPN 与安全",
    streaming: "流媒体与音乐",
    software_office: "软件与办公",
    cloud_accounts: "云服务与账号",
    gift_cards: "礼品卡与代金券",
  },
  homeTitle: "GrenShop — 化繁为简的数字世界。",
  homeSubtitle: "正规礼品卡、AI 与软件授权及预付卡密，USDT 结算，自动交付。",
  homeWalletLine: (bal) => `💰 钱包余额: <b>${bal}</b>`,
  homeCatalogLine: (count) => `🛍 在线商品: <b>${count}</b> 件可购买`,
  btnBrowseShop: "🛍 浏览分类",
  btnFeatured: "⭐ 精选推荐",
  btnSearch: "🔎 搜索",
  btnWallet: "💰 钱包",
  btnOrders: "📦 我的订单",
  btnOpenWebsite: "🌐 打开官网",
  btnBack: "← 返回",
  btnBackHome: "🏠 首页",
  btnRefresh: "🔄 刷新",
  btnCancel: "❌ 取消",
  shopTitle: "🛍 <b>商品分类</b>",
  shopSubtitle: "选择下方分类查看实时库存与价格：",
  featuredTitle: "⭐ <b>精选商品</b>",
  searchPrompt:
    "🔎 发送关键词进行搜索（如 <code>Claude</code>、<code>ChatGPT</code>、<code>Canva</code>、<code>Netflix</code>）：\n\n发送 /cancel 取消。",
  searchTitle: (q, count) => `🔎 <b>${q}</b> 的搜索结果 (${count})`,
  searchEmpty: (q) => `未找到与 <b>${q}</b> 相关的商品，请尝试其他关键词：`,
  allBrands: "全部品牌",
  pageLabel: (p, t) => `第 ${p}/${t} 页`,
  prevBtn: "◀ 上一页",
  nextBtn: "下一页 ▶",
  instantBadge: "⚡ 秒发",
  manualBadge: "🕒 人工",
  inStockLabel: (c) => `库存 ${c}`,
  outOfStockLabel: "已售罄",
  manualStockLabel: "按单处理",
  priceLabel: "价格",
  deliveryLabel: "交付",
  stockLabel: "库存",
  formatLabel: "格式",
  warrantyLabel: "质保",
  durationLabel: "时长",
  quotaLabel: "额度 / 规格",
  devicesLabel: "设备数",
  vpnWarning: "⚠️ 激活时需要使用 VPN，请仔细阅读说明。",
  apiEndpointLabel: "API 接口地址",
  btnBuyNow: "🛒 立即购买",
  btnNotifyRestock: "🔔 到货通知我",
  btnCancelNotify: "🔕 取消到货通知",
  notifySubscribedToast: "✅ 该商品补货后我们将第一时间私信通知您！",
  notifyUnsubscribedToast: "🔕 已取消补货提醒。",
  btnAlertsOn: "🔔 库存提醒: 开启",
  btnAlertsOff: "🔕 库存提醒: 关闭",
  alertsEnabledToast: "🔔 已开启机器人实时补货与新品通知！",
  alertsDisabledToast: "🔕 已暂停库存提醒。可随时发送 /alerts 重新开启。",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>机器人库存提醒: 已开启</b>\n\n有商品补货、重新上架或新品上线时，您将直接在此收到通知。"
      : "🔕 <b>机器人库存提醒: 已关闭</b>\n\n自动播报已暂停。点击下方可随时恢复。",
  btnSiblingPlans: (c) => `📋 其他套餐 (${c})`,
  btnViewWeb: "🌐 网页查看",
  siblingPlansTitle: (b) => `📋 <b>${b} 的其他套餐</b>`,
  productNotFound: "该商品已下架或不可用。",
  productOutOfStock: "该商品当前已售罄。",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\n单价: <b>${unitPrice}</b>\n\n请选择购买数量:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\n基础单价: <b>${unitPrice}/月</b>\n\n请选择订阅时长:`,
  monthOption: (m, price) => `${m} 个月 (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\n请发送接收席位邀请的<b>目标邮箱</b>（或点击下方已保存邮箱）。\n\n发送 /cancel 取消。`,
  btnUseEmail: (email) => `📧 使用 ${email}`,
  invalidEmail: "请发送有效的邮箱地址（如 you@example.com）:",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\n请发送 <b>${count}</b> 个待升级账号（每行一个或用逗号分隔）。\n\n发送 /cancel 取消。`,
  invalidAccountsCount: (count) =>
    `请准确发送 <b>${count}</b> 个账号（每行一个）:`,
  duplicateAccounts: "不允许重复账号，请发送互不相同的账号:",
  checkoutSummaryTitle: "🧾 <b>确认您的订单</b>",
  checkoutSummaryQty: (qty, months) =>
    months ? `数量: <b>${qty}</b> · 时长: <b>${months} 个月</b>` : `数量: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `目标邮箱: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) => `账号列表: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `总计: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `您的钱包: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 使用钱包支付 ${t}`,
  btnPayCrypto: "🪙 加密货币付款（链上）",
  btnTopupFirst: (shortfall) => `➕ 充值钱包（还差 ${shortfall}）`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>选择币种与网络</b>\n订单总额: <b>${t}</b>\n\n⚠️ 请务必转入所选的精确币种与网络。`,
  noCryptoMethodsMsg: "⚠️ 暂无启用的加密货币网络，请使用钱包余额或联系客服。",
  orderConfirmedTitle: (num) => `✅ <b>订单 ${num} 已确认</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>订单 ${num} 已交付</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>订单 ${num} 已付款 — 处理中</b>\n订单已提交，正在等待发货。`,
  remainingBalance: (bal) => `钱包剩余余额: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>订单 ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 精确转账: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 网络: <b>${network}</b>`,
      `📬 地址: <code>${payAddress}</code>`,
      `⏱ 限时: ~${expiresMinutes} 分钟`,
      ``,
      `⚠️ 请仅在 <b>${network}</b> 网络转入 <b>${currency}</b>。点击金额或地址可复制。`,
    ].join("\n"),
  btnCheckStatus: "🔄 刷新状态",
  btnOpenCheckout: "🌐 打开付款页面",
  btnRevealCode: "🔑 查看交付卡密",
  btnSimPaid: "🧪 Sandbox: 模拟已付款",
  cancelledMsg: "已取消，返回主菜单。",
  sessionExpired: "会话已过期，请重新选择商品。",
  walletTitle: "💰 <b>您的 GrenShop 钱包</b>",
  walletBalanceLine: (bal) => `可用余额: <b>${bal}</b>`,
  walletRecentTitle: "最近流水:",
  walletNoTx: "暂无钱包交易记录。",
  btnTopupUsdt: "➕ 使用 USDT 充值",
  topupAmountPrompt:
    "💵 <b>USDT 钱包充值</b>\n选择快捷金额或输入 USD 金额（<code>1</code> 到 <code>10000</code>）:\n\n发送 /cancel 取消。",
  invalidTopupAmount: "请输入 1 到 10000 之间的有效金额（如 <code>25</code>）:",
  topupNetworkPrompt: (amt) => `🌐 <b>选择充值 ${amt} 的币种与网络</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>钱包充值 ${ref}</b>`,
      ``,
      `💵 精确转账: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 网络: <b>${network}</b>`,
      `📬 地址: <code>${payAddress}</code>`,
      `⏱ 限时: ~${expiresMinutes} 分钟`,
      ``,
      `⚠️ 请仅在 <b>${network}</b> 转入 <b>${currency}</b>。确认后自动入账。`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ 充值 <b>${ref}</b> 已确认！\n新余额: <b>${bal}</b>`,
  ordersTitle: "📦 <b>您的订单与卡密库</b>",
  ordersEmpty: "暂无订单。点击 🛍 商店 浏览数字商品！",
  orderDetailTitle: (num) => `🧾 <b>订单 ${num}</b>`,
  orderNotFound: "未找到该订单。",
  deliveredPayloadTitle: (num) => `🔑 <b>交付内容 — ${num}</b>`,
  noPayloadYet: "交付内容尚未就绪。",
  langPrompt: "🌐 <b>选择语言 / Select Language</b>",
  langSaved: "✅ 语言已切换为 <b>中文</b>。",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>GrenShop 客服与 USDT 指南</b>`,
      ``,
      `👤 <b>在线客服:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>核对币种与网络:</b> 务必按账单显示的币种和链转账。`,
      `2️⃣ <b>精确金额:</b> 请计算提币手续费，确保实际到账与账单一致。`,
      `3️⃣ <b>钱包秒付:</b> 提前充值钱包，下单零等待一键成交。`,
      `4️⃣ <b>交付与退款:</b> 已交付卡密除经核实无效外不退不换；超时未付账单自动取消。`,
      ``,
      `🌐 官网: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 联系 @${supportUsername}`,
  adminDenied: "⛔ 需要管理员权限。",
  adminTitle: "🛠 <b>GrenShop 管理面板</b>",
  adminPendingTitle: "📋 <b>待处理订单</b>",
  adminNoPending: "✅ 暂无待处理订单。",
  adminSyncDone: (imp, deact) => `✅ 已同步: ${imp} 个商品，${deact} 个已下架。`,
  btnAdminRefresh: "🔄 刷新余额",
  btnAdminSync: "🔁 同步 Canboso",
  btnAdminQueue: "📋 待处理队列",
  btnAdminRetry: "🔁 重试 Canboso",
  btnAdminCheckSupplier: "🔍 查询供应商",
  paymentStates: {
    pending: "⏳ 等待付款",
    confirming: "🔄 链上确认中",
    confirmed: "✅ 已确认付款",
    underpaid: "⚠️ 金额不足",
    overpaid: "✅ 超额付款",
    expired: "❌ 已过期",
    failed: "❌ 失败",
    refunded: "↩️ 已退回钱包",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ 等待付款",
    fulfilled: "🎉 已交付",
    manual_pending: "🕒 处理中",
    failed: "❌ 失败",
  },
};

const RU: BotDictionary = {
  replyShop: "🛍 Магазин",
  replySearch: "🔎 Поиск",
  replyWallet: "💰 Кошелёк",
  replyOrders: "📦 Мои заказы",
  replyLang: "🌐 Язык",
  replySupport: "💬 Поддержка",
  collections: {
    ai_tools: "ИИ и API-кредиты",
    ai_media: "ИИ-видео и голос",
    design_editing: "Дизайн и монтаж",
    vpn_security: "VPN и защита",
    streaming: "Стриминг и музыка",
    software_office: "Софт и Office",
    cloud_accounts: "Облако и аккаунты",
    gift_cards: "Подарочные карты",
  },
  homeTitle: "GrenShop — Ваш цифровой мир, проще.",
  homeSubtitle:
    "Подарочные карты, лицензии ИИ и ПО, ваучеры с оплатой в USDT и автоматической доставкой.",
  homeWalletLine: (bal) => `💰 Баланс кошелька: <b>${bal}</b>`,
  homeCatalogLine: (count) => `🛍 В каталоге: <b>${count}</b> активных товаров`,
  btnBrowseShop: "🛍 Категории",
  btnFeatured: "⭐ Популярное",
  btnSearch: "🔎 Поиск",
  btnWallet: "💰 Кошелёк",
  btnOrders: "📦 Мои заказы",
  btnOpenWebsite: "🌐 Открыть сайт",
  btnBack: "← Назад",
  btnBackHome: "🏠 Главная",
  btnRefresh: "🔄 Обновить",
  btnCancel: "❌ Отмена",
  shopTitle: "🛍 <b>Категории магазина</b>",
  shopSubtitle: "Выберите категорию для просмотра наличия и цен:",
  featuredTitle: "⭐ <b>Рекомендуемые товары</b>",
  searchPrompt:
    "🔎 Введите слово для поиска (напр. <code>Claude</code>, <code>ChatGPT</code>, <code>Canva</code>):\n\nОтправьте /cancel для отмены.",
  searchTitle: (q, count) => `🔎 Результаты по <b>${q}</b> (${count})`,
  searchEmpty: (q) => `По запросу <b>${q}</b> ничего не найдено. Попробуйте другой запрос:`,
  allBrands: "Все бренды",
  pageLabel: (p, t) => `Стр. ${p}/${t}`,
  prevBtn: "◀ Назад",
  nextBtn: "Вперёд ▶",
  instantBadge: "⚡ Авто",
  manualBadge: "🕒 Очередь",
  inStockLabel: (c) => `В наличии: ${c}`,
  outOfStockLabel: "Нет в наличии",
  manualStockLabel: "Под заказ",
  priceLabel: "Цена",
  deliveryLabel: "Доставка",
  stockLabel: "Остаток",
  formatLabel: "Формат",
  warrantyLabel: "Гарантия",
  durationLabel: "Срок",
  quotaLabel: "Квота / Спец.",
  devicesLabel: "Устройства",
  vpnWarning: "⚠️ При активации требуется VPN. Внимательно прочтите описание.",
  apiEndpointLabel: "API Base URL",
  btnBuyNow: "🛒 Купить сейчас",
  btnNotifyRestock: "🔔 Уведомить о появлении",
  btnCancelNotify: "🔕 Отменить уведомление",
  notifySubscribedToast: "✅ Мы напишем вам, как только товар появится в наличии!",
  notifyUnsubscribedToast: "🔕 Уведомление о поступлении отменено.",
  btnAlertsOn: "🔔 Оповещения: ВКЛ",
  btnAlertsOff: "🔕 Оповещения: ВЫКЛ",
  alertsEnabledToast: "🔔 Уведомления о пополнении остатков включены!",
  alertsDisabledToast: "🔕 Уведомления отключены. Включите в любой момент: /alerts.",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>Оповещения о товарах: ВКЛ</b>\n\nВы будете получать уведомления о пополнениях и новинках прямо здесь."
      : "🔕 <b>Оповещения о товарах: ВЫКЛ</b>\n\nРассылка остатков на паузе. Нажмите ниже для включения.",
  btnSiblingPlans: (c) => `📋 Другие тарифы (${c})`,
  btnViewWeb: "🌐 На сайте",
  siblingPlansTitle: (b) => `📋 <b>Другие тарифы ${b}</b>`,
  productNotFound: "Этот товар больше недоступен.",
  productOutOfStock: "Товар временно закончился.",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nЦена за шт.: <b>${unitPrice}</b>\n\nВыберите количество:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nБазовая цена: <b>${unitPrice}/мес</b>\n\nВыберите длительность:`,
  monthOption: (m, price) => `${m} мес. (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\nОтправьте <b>целевой email</b> для приглашения (или нажмите на сохранённый email ниже).\n\n/cancel — отмена.`,
  btnUseEmail: (email) => `📧 Использовать ${email}`,
  invalidEmail: "Отправьте корректный email (напр. you@example.com):",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\nОтправьте <b>${count}</b> аккаунтов для апгрейда (по одному на строке или через запятую).\n\n/cancel — отмена.`,
  invalidAccountsCount: (count) =>
    `Отправьте ровно <b>${count}</b> аккаунт(ов) (по одному в строке):`,
  duplicateAccounts: "Повторяющиеся аккаунты запрещены. Отправьте уникальные:",
  checkoutSummaryTitle: "🧾 <b>Подтверждение заказа</b>",
  checkoutSummaryQty: (qty, months) =>
    months ? `Кол-во: <b>${qty}</b> · Срок: <b>${months} мес.</b>` : `Кол-во: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `Целевой email: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) => `Аккаунты: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `Итого: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `Ваш кошелёк: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 Оплатить ${t} с кошелька`,
  btnPayCrypto: "🪙 Оплатить криптовалютой",
  btnTopupFirst: (shortfall) => `➕ Пополнить кошелёк (+${shortfall})`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>Выберите токен и сеть</b>\nК оплате: <b>${t}</b>\n\n⚠️ Отправляйте только выбранный токен и сеть.`,
  noCryptoMethodsMsg: "⚠️ Нет активных криптосетей. Используйте кошелёк или напишите в поддержку.",
  orderConfirmedTitle: (num) => `✅ <b>Заказ ${num} подтверждён</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>Заказ ${num} доставлен</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>Заказ ${num} оплачен — в обработке</b>\nЗаказ передан и скоро будет выполнен.`,
  remainingBalance: (bal) => `Остаток кошелька: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>Заказ ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 Точная сумма: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Сеть: <b>${network}</b>`,
      `📬 Адрес: <code>${payAddress}</code>`,
      `⏱ Время: ~${expiresMinutes} мин`,
      ``,
      `⚠️ Отправляйте только <b>${currency}</b> в сети <b>${network}</b>. Нажмите для копирования.`,
    ].join("\n"),
  btnCheckStatus: "🔄 Проверить статус",
  btnOpenCheckout: "🌐 Открыть счёт",
  btnRevealCode: "🔑 Показать код",
  btnSimPaid: "🧪 Sandbox: Подтвердить",
  cancelledMsg: "Отменено. Возврат в главное меню.",
  sessionExpired: "Сессия истекла. Выберите товар заново.",
  walletTitle: "💰 <b>Ваш кошелёк GrenShop</b>",
  walletBalanceLine: (bal) => `Доступный баланс: <b>${bal}</b>`,
  walletRecentTitle: "Последние операции:",
  walletNoTx: "Транзакций пока нет.",
  btnTopupUsdt: "➕ Пополнить в USDT",
  topupAmountPrompt:
    "💵 <b>Пополнение кошелька USDT</b>\nВыберите сумму или введите свою в USD (<code>1</code>–<code>10000</code>):\n\n/cancel — отмена.",
  invalidTopupAmount: "Введите сумму от 1 до 10000 (напр. <code>25</code>):",
  topupNetworkPrompt: (amt) => `🌐 <b>Выберите токен и сеть для пополнения ${amt}</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>Пополнение ${ref}</b>`,
      ``,
      `💵 Точная сумма: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 Сеть: <b>${network}</b>`,
      `📬 Адрес: <code>${payAddress}</code>`,
      `⏱ Время: ~${expiresMinutes} мин`,
      ``,
      `⚠️ Отправляйте только <b>${currency}</b> в сети <b>${network}</b>. Зачисление автоматическое.`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ Пополнение <b>${ref}</b> подтверждено!\nНовый баланс: <b>${bal}</b>`,
  ordersTitle: "📦 <b>Ваши заказы и коды</b>",
  ordersEmpty: "У вас пока нет заказов. Откройте 🛍 Магазин!",
  orderDetailTitle: (num) => `🧾 <b>Заказ ${num}</b>`,
  orderNotFound: "Заказ не найден.",
  deliveredPayloadTitle: (num) => `🔑 <b>Данные заказа — ${num}</b>`,
  noPayloadYet: "Выданные данные ещё не готовы.",
  langPrompt: "🌐 <b>Выберите язык / Select Language</b>",
  langSaved: "✅ Язык изменён на <b>Русский</b>.",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>Поддержка GrenShop и гид USDT</b>`,
      ``,
      `👤 <b>Поддержка:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>Токен и сеть:</b> Всегда проверяйте совпадение сети.`,
      `2️⃣ <b>Точная сумма:</b> Учитывайте комиссию вывода биржи.`,
      `3️⃣ <b>Кошелёк:</b> Пополните раз и оплачивайте заказы в 1 нажатие.`,
      `4️⃣ <b>Возвраты:</b> Выданные коды окончательны, кроме подтверждённого брака.`,
      ``,
      `🌐 Сайт: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 Написать @${supportUsername}`,
  adminDenied: "⛔ Требуются права администратора.",
  adminTitle: "🛠 <b>Админ-панель GrenShop</b>",
  adminPendingTitle: "📋 <b>Очередь заказов</b>",
  adminNoPending: "✅ Нет заказов в ожидании.",
  adminSyncDone: (imp, deact) =>
    `✅ Синхронизировано: ${imp} товар(ов), скрыто: ${deact}.`,
  btnAdminRefresh: "🔄 Обновить баланс",
  btnAdminSync: "🔁 Синхронизировать Canboso",
  btnAdminQueue: "📋 Очередь",
  btnAdminRetry: "🔁 Повтор Canboso",
  btnAdminCheckSupplier: "🔍 Проверить статус",
  paymentStates: {
    pending: "⏳ Ожидает оплаты",
    confirming: "🔄 Подтверждается",
    confirmed: "✅ Оплачено",
    underpaid: "⚠️ Недоплата",
    overpaid: "✅ Переплата",
    expired: "❌ Истёк",
    failed: "❌ Ошибка",
    refunded: "↩️ Возврат в кошелёк",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ Ожидает оплаты",
    fulfilled: "🎉 Доставлен",
    manual_pending: "🕒 В обработке",
    failed: "❌ Ошибка",
  },
};

const KO: BotDictionary = {
  replyShop: "🛍 상점",
  replySearch: "🔎 검색",
  replyWallet: "💰 지갑",
  replyOrders: "📦 내 주문",
  replyLang: "🌐 언어",
  replySupport: "💬 고객지원",
  collections: {
    ai_tools: "AI & API 크레딧",
    ai_media: "AI 영상 & 음성",
    design_editing: "디자인 & 편집",
    vpn_security: "VPN & 보안",
    streaming: "스트리밍 & 음악",
    software_office: "소프트웨어 & 오피스",
    cloud_accounts: "클라우드 & 계정",
    gift_cards: "기프트카드 & 바우처",
  },
  homeTitle: "GrenShop — 더 간편해진 디지털 세상.",
  homeSubtitle: "정품 기프트카드, AI·소프트웨어 라이선스 및 바우처를 USDT로 자동 구매하세요.",
  homeWalletLine: (bal) => `💰 지갑 잔액: <b>${bal}</b>`,
  homeCatalogLine: (count) => `🛍 활성 상품: <b>${count}</b>개 구매 가능`,
  btnBrowseShop: "🛍 카테고리 보기",
  btnFeatured: "⭐ 추천 상품",
  btnSearch: "🔎 검색",
  btnWallet: "💰 지갑",
  btnOrders: "📦 내 주문",
  btnOpenWebsite: "🌐 웹사이트 열기",
  btnBack: "← 뒤로",
  btnBackHome: "🏠 홈",
  btnRefresh: "🔄 새로고침",
  btnCancel: "❌ 취소",
  shopTitle: "🛍 <b>카테고리 선택</b>",
  shopSubtitle: "아래 카테고리를 선택해 실시간 재고와 가격을 확인하세요:",
  featuredTitle: "⭐ <b>추천 상품</b>",
  searchPrompt:
    "🔎 검색할 키워드를 입력하세요 (예: <code>Claude</code>, <code>ChatGPT</code>, <code>Canva</code>):\n\n취소하려면 /cancel 을 입력하세요.",
  searchTitle: (q, count) => `🔎 <b>${q}</b> 검색 결과 (${count})`,
  searchEmpty: (q) => `<b>${q}</b>에 일치하는 상품이 없습니다. 다른 검색어를 입력하세요:`,
  allBrands: "전체 브랜드",
  pageLabel: (p, t) => `${p}/${t} 페이지`,
  prevBtn: "◀ 이전",
  nextBtn: "다음 ▶",
  instantBadge: "⚡ 즉시",
  manualBadge: "🕒 수동",
  inStockLabel: (c) => `재고 ${c}`,
  outOfStockLabel: "품절",
  manualStockLabel: "주문 후 처리",
  priceLabel: "가격",
  deliveryLabel: "배송",
  stockLabel: "재고",
  formatLabel: "형식",
  warrantyLabel: "보증",
  durationLabel: "기간",
  quotaLabel: "할당량 / 사양",
  devicesLabel: "기기 수",
  vpnWarning: "⚠️ 활성화 시 VPN이 필요합니다. 설명을 꼼꼼히 읽어주세요.",
  apiEndpointLabel: "API 기본 URL",
  btnBuyNow: "🛒 바로 구매",
  btnNotifyRestock: "🔔 재입고 알림 받기",
  btnCancelNotify: "🔕 재입고 알림 취소",
  notifySubscribedToast: "✅ 재입고되는 즉시 메시지로 알려드립니다!",
  notifyUnsubscribedToast: "🔕 재입고 알림이 취소되었습니다.",
  btnAlertsOn: "🔔 재고 알림: 켜짐",
  btnAlertsOff: "🔕 재고 알림: 꺼짐",
  alertsEnabledToast: "🔔 봇 내 실시간 재고 알림이 켜졌습니다!",
  alertsDisabledToast: "🔕 재고 알림이 꺼졌습니다. /alerts 로 언제든 다시 켤 수 있습니다.",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>실시간 재고 알림: ON</b>\n\n재입고 및 신상품 소식을 이 채팅에서 바로 받아보실 수 있습니다."
      : "🔕 <b>실시간 재고 알림: OFF</b>\n\n알림이 일시 중지되었습니다. 아래 버튼을 눌러 다시 켜세요.",
  btnSiblingPlans: (c) => `📋 다른 플랜 (${c})`,
  btnViewWeb: "🌐 사이트에서 보기",
  siblingPlansTitle: (b) => `📋 <b>${b}의 다른 플랜</b>`,
  productNotFound: "이 상품은 더 이상 판매하지 않습니다.",
  productOutOfStock: "현재 품절된 상품입니다.",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\n개당 가격: <b>${unitPrice}</b>\n\n수량을 선택하세요:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\n기본 가격: <b>${unitPrice}/월</b>\n\n구독 기간을 선택하세요:`,
  monthOption: (m, price) => `${m}개월 (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\n초대를 받을 <b>대상 이메일</b>을 보내세요 (또는 아래 저장된 이메일을 탭하세요).\n\n취소: /cancel`,
  btnUseEmail: (email) => `📧 ${email} 사용`,
  invalidEmail: "유효한 이메일 주소를 입력하세요 (예: you@example.com):",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\n업그레이드할 계정 <b>${count}</b>개를 입력하세요 (줄바꿈 또는 쉼표 구분).\n\n취소: /cancel`,
  invalidAccountsCount: (count) =>
    `정확히 <b>${count}</b>개의 계정을 입력하세요 (한 줄에 하나):`,
  duplicateAccounts: "중복된 계정은 허용되지 않습니다. 서로 다른 계정을 입력하세요:",
  checkoutSummaryTitle: "🧾 <b>주문 확인</b>",
  checkoutSummaryQty: (qty, months) =>
    months ? `수량: <b>${qty}</b> · 기간: <b>${months}개월</b>` : `수량: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `대상 이메일: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) => `계정: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `합계: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `내 지갑: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 지갑에서 ${t} 결제`,
  btnPayCrypto: "🪙 암호화폐 결제 (온체인)",
  btnTopupFirst: (shortfall) => `➕ 지갑 충전 (${shortfall} 부족)`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>토큰 및 네트워크 선택</b>\n총액: <b>${t}</b>\n\n⚠️ 반드시 선택한 토큰과 네트워크로만 전송하세요.`,
  noCryptoMethodsMsg: "⚠️ 현재 활성화된 암호화폐 네트워크가 없습니다. 지갑 잔액을 사용하거나 문의하세요.",
  orderConfirmedTitle: (num) => `✅ <b>주문 ${num} 확인됨</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>주문 ${num} 배송 완료</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>주문 ${num} 결제 완료 — 처리 중</b>\n주문이 접수되어 배송 대기 중입니다.`,
  remainingBalance: (bal) => `남은 지갑 잔액: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>주문 ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 정확한 송금액: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 네트워크: <b>${network}</b>`,
      `📬 주소: <code>${payAddress}</code>`,
      `⏱ 제한 시간: ~${expiresMinutes}분`,
      ``,
      `⚠️ 반드시 <b>${network}</b>의 <b>${currency}</b>만 전송하세요. 탭하여 복사합니다.`,
    ].join("\n"),
  btnCheckStatus: "🔄 상태 확인",
  btnOpenCheckout: "🌐 결제 페이지 열기",
  btnRevealCode: "🔑 배송된 코드 보기",
  btnSimPaid: "🧪 Sandbox: 결제 확인",
  cancelledMsg: "취소되었습니다. 메인 메뉴로 돌아갑니다.",
  sessionExpired: "세션이 만료되었습니다. 상품을 다시 선택해 주세요.",
  walletTitle: "💰 <b>내 GrenShop 지갑</b>",
  walletBalanceLine: (bal) => `사용 가능 잔액: <b>${bal}</b>`,
  walletRecentTitle: "최근 활동:",
  walletNoTx: "아직 지갑 거래가 없습니다.",
  btnTopupUsdt: "➕ USDT로 충전",
  topupAmountPrompt:
    "💵 <b>USDT 지갑 충전</b>\n금액을 선택하거나 USD 금액을 입력하세요 (<code>1</code>~<code>10000</code>):\n\n취소: /cancel",
  invalidTopupAmount: "1~10000 사이의 유효한 금액을 입력하세요 (예: <code>25</code>):",
  topupNetworkPrompt: (amt) => `🌐 <b>${amt} 충전을 위한 토큰 및 네트워크 선택</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>지갑 충전 ${ref}</b>`,
      ``,
      `💵 정확한 송금액: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 네트워크: <b>${network}</b>`,
      `📬 주소: <code>${payAddress}</code>`,
      `⏱ 제한 시간: ~${expiresMinutes}분`,
      ``,
      `⚠️ <b>${network}</b>의 <b>${currency}</b>만 전송하세요. 확인 후 자동 충전됩니다.`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ 충전 <b>${ref}</b> 확인 완료!\n새 잔액: <b>${bal}</b>`,
  ordersTitle: "📦 <b>주문 내역 및 코드 보관함</b>",
  ordersEmpty: "주문 내역이 없습니다. 🛍 상점을 눌러 둘러보세요!",
  orderDetailTitle: (num) => `🧾 <b>주문 ${num}</b>`,
  orderNotFound: "주문을 찾을 수 없습니다.",
  deliveredPayloadTitle: (num) => `🔑 <b>발송 내역 — ${num}</b>`,
  noPayloadYet: "아직 배송 내용이 준비되지 않았습니다.",
  langPrompt: "🌐 <b>언어 선택 / Select Language</b>",
  langSaved: "✅ 언어가 <b>한국어</b>로 설정되었습니다.",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>GrenShop 고객지원 & USDT 가이드</b>`,
      ``,
      `👤 <b>실시간 지원:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>토큰 및 네트워크 일치:</b> 인보이스에 표시된 체인으로 전송하세요.`,
      `2️⃣ <b>정확한 금액:</b> 출금 수수료를 감안해 실수령액을 맞춰주세요.`,
      `3️⃣ <b>즉시 지갑 결제:</b> 미리 충전하면 대기 없이 1탭 결제됩니다.`,
      `4️⃣ <b>배송 및 환불:</b> 확인된 코드는 무효 입증 시 외 최종 판매입니다.`,
      ``,
      `🌐 웹사이트: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 @${supportUsername} 문의`,
  adminDenied: "⛔ 관리자 권한이 필요합니다.",
  adminTitle: "🛠 <b>GrenShop 관리자 패널</b>",
  adminPendingTitle: "📋 <b>대기 중인 주문</b>",
  adminNoPending: "✅ 대기 중인 주문이 없습니다.",
  adminSyncDone: (imp, deact) => `✅ 동기화 완료: ${imp}개, 비활성화 ${deact}개.`,
  btnAdminRefresh: "🔄 잔액 새로고침",
  btnAdminSync: "🔁 Canboso 동기화",
  btnAdminQueue: "📋 대기열",
  btnAdminRetry: "🔁 Canboso 재시도",
  btnAdminCheckSupplier: "🔍 공급자 확인",
  paymentStates: {
    pending: "⏳ 결제 대기",
    confirming: "🔄 온체인 확인 중",
    confirmed: "✅ 결제 확인됨",
    underpaid: "⚠️ 과소 입금",
    overpaid: "✅ 과다 입금",
    expired: "❌ 만료됨",
    failed: "❌ 실패",
    refunded: "↩️ 지갑 환불됨",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ 결제 대기",
    fulfilled: "🎉 배송 완료",
    manual_pending: "🕒 처리 중",
    failed: "❌ 실패",
  },
};

const FA: BotDictionary = {
  replyShop: "🛍 فروشگاه",
  replySearch: "🔎 جستجو",
  replyWallet: "💰 کیف‌پول",
  replyOrders: "📦 سفارش‌ها",
  replyLang: "🌐 زبان",
  replySupport: "💬 پشتیبانی",
  collections: {
    ai_tools: "هوش مصنوعی و API",
    ai_media: "ویدیو و صدای AI",
    design_editing: "طراحی و تدوین",
    vpn_security: "VPN و امنیت",
    streaming: "استریمینگ و موسیقی",
    software_office: "نرم‌افزار و آفیس",
    cloud_accounts: "ابری و اکانت‌ها",
    gift_cards: "گیفت‌کارت و ووچر",
  },
  homeTitle: "GrenShop — دنیای دیجیتال شما، ساده‌تر.",
  homeSubtitle:
    "گیفت‌کارت‌ها، لایسنس‌های هوش مصنوعی و نرم‌افزار با تسویه USDT و تحویل خودکار.",
  homeWalletLine: (bal) => `💰 موجودی کیف‌پول: <b>${bal}</b>`,
  homeCatalogLine: (count) => `🛍 کاتالوگ فعال: <b>${count}</b> محصول آماده خرید`,
  btnBrowseShop: "🛍 دسته‌بندی‌ها",
  btnFeatured: "⭐ محصولات برگزیده",
  btnSearch: "🔎 جستجو",
  btnWallet: "💰 کیف‌پول",
  btnOrders: "📦 سفارش‌های من",
  btnOpenWebsite: "🌐 باز کردن وب‌سایت",
  btnBack: "← بازگشت",
  btnBackHome: "🏠 صفحه اصلی",
  btnRefresh: "🔄 به‌روزرسانی",
  btnCancel: "❌ لغو",
  shopTitle: "🛍 <b>دسته‌بندی محصولات</b>",
  shopSubtitle: "یک دسته را انتخاب کنید تا موجودی و قیمت زنده را ببینید:",
  featuredTitle: "⭐ <b>محصولات برگزیده</b>",
  searchPrompt:
    "🔎 یک کلمه کلیدی بفرستید (مثلاً <code>Claude</code>، <code>ChatGPT</code>، <code>Canva</code>):\n\nبرای لغو /cancel را بفرستید.",
  searchTitle: (q, count) => `🔎 نتایج برای <b>${q}</b> (${count})`,
  searchEmpty: (q) => `محصولی مطابق <b>${q}</b> یافت نشد. عبارت دیگری بفرستید:`,
  allBrands: "همه برندها",
  pageLabel: (p, t) => `صفحه ${p}/${t}`,
  prevBtn: "◀ قبلی",
  nextBtn: "بعدی ▶",
  instantBadge: "⚡ آنی",
  manualBadge: "🕒 دستی",
  inStockLabel: (c) => `${c} موجود`,
  outOfStockLabel: "ناموجود",
  manualStockLabel: "سفارشی",
  priceLabel: "قیمت",
  deliveryLabel: "تحویل",
  stockLabel: "موجودی",
  formatLabel: "فرمت",
  warrantyLabel: "گارانتی",
  durationLabel: "مدت",
  quotaLabel: "سهمیه / مشخصات",
  devicesLabel: "دستگاه‌ها",
  vpnWarning: "⚠️ هنگام فعال‌سازی نیاز به VPN دارد. توضیحات را با دقت بخوانید.",
  apiEndpointLabel: "آدرس API",
  btnBuyNow: "🛒 خرید فوری",
  btnNotifyRestock: "🔔 اطلاع‌رسانی هنگام موجود شدن",
  btnCancelNotify: "🔕 لغو اطلاع‌رسانی",
  notifySubscribedToast: "✅ به‌محض موجود شدن این محصول به شما پیام می‌دهیم!",
  notifyUnsubscribedToast: "🔕 اعلان موجودی لغو شد.",
  btnAlertsOn: "🔔 اعلان‌های موجودی: روشن",
  btnAlertsOff: "🔕 اعلان‌های موجودی: خاموش",
  alertsEnabledToast: "🔔 اعلان‌های زنده موجودی در همین چت فعال شد!",
  alertsDisabledToast: "🔕 اعلان‌های موجودی متوقف شد. با /alerts دوباره فعال کنید.",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>اعلان‌های موجودی در ربات: روشن</b>\n\nبا شارژ مجدد یا افزوده شدن محصول جدید، همینجا مطلع خواهید شد."
      : "🔕 <b>اعلان‌های موجودی در ربات: خاموش</b>\n\nاعلان‌های خودکار متوقف شده‌اند. برای فعال‌سازی دکمه زیر را بزنید.",
  btnSiblingPlans: (c) => `📋 پلن‌های دیگر (${c})`,
  btnViewWeb: "🌐 مشاهده در سایت",
  siblingPlansTitle: (b) => `📋 <b>سایر پلن‌های ${b}</b>`,
  productNotFound: "این محصول دیگر در دسترس نیست.",
  productOutOfStock: "این محصول در حال حاضر ناموجود است.",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nقیمت واحد: <b>${unitPrice}</b>\n\nتعداد را انتخاب کنید:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nقیمت پایه: <b>${unitPrice}/ماه</b>\n\nمدت اشتراک را انتخاب کنید:`,
  monthOption: (m, price) => `${m} ماه (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\n<b>ایمیل مقصد</b> برای دریافت دعوت‌نامه اسلات را ارسال کنید (یا ایمیل ذخیره‌شده زیر را لمس کنید).\n\nلغو: /cancel`,
  btnUseEmail: (email) => `📧 استفاده از ${email}`,
  invalidEmail: "لطفاً یک ایمیل معتبر ارسال کنید (مثلاً you@example.com):",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\n<b>${count}</b> اکانت برای ارتقا ارسال کنید (در هر خط یکی یا با ویرگول).\n\nلغو: /cancel`,
  invalidAccountsCount: (count) =>
    `لطفاً دقیقاً <b>${count}</b> شناسه اکانت ارسال کنید (هر خط یکی):`,
  duplicateAccounts: "شناسه‌های تکراری مجاز نیستند. اکانت‌های یکتا بفرستید:",
  checkoutSummaryTitle: "🧾 <b>تایید سفارش</b>",
  checkoutSummaryQty: (qty, months) =>
    months ? `تعداد: <b>${qty}</b> · مدت: <b>${months} ماه</b>` : `تعداد: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `ایمیل مقصد: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) => `اکانت‌ها: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `مجموع: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `کیف‌پول شما: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 پرداخت ${t} با کیف‌پول`,
  btnPayCrypto: "🪙 پرداخت با رمزارز (آن‌چین)",
  btnTopupFirst: (shortfall) => `➕ شارژ کیف‌پول (${shortfall} کمبود)`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>انتخاب توکن و شبکه</b>\nمبلغ سفارش: <b>${t}</b>\n\n⚠️ همیشه دقیقاً همان توکن و شبکه انتخابی را ارسال کنید.`,
  noCryptoMethodsMsg: "⚠️ شبکه پرداخت رمزارزی فعالی نیست. از کیف‌پول استفاده کنید یا به پشتیبانی پیام دهید.",
  orderConfirmedTitle: (num) => `✅ <b>سفارش ${num} تایید شد</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>سفارش ${num} تحویل داده شد</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>سفارش ${num} پرداخت شد — در حال پردازش</b>\nسفارش ثبت شده و در انتظار تحویل است.`,
  remainingBalance: (bal) => `موجودی باقی‌مانده: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>سفارش ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 مبلغ دقیق: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 شبکه: <b>${network}</b>`,
      `📬 آدرس: <code>${payAddress}</code>`,
      `⏱ مهلت: ~${expiresMinutes} دقیقه`,
      ``,
      `⚠️ فقط <b>${currency}</b> روی شبکه <b>${network}</b> بفرستید. برای کپی لمس کنید.`,
    ].join("\n"),
  btnCheckStatus: "🔄 بررسی وضعیت",
  btnOpenCheckout: "🌐 باز کردن صفحه پرداخت",
  btnRevealCode: "🔑 مشاهده کد تحویلی",
  btnSimPaid: "🧪 Sandbox: تایید پرداخت",
  cancelledMsg: "لغو شد. بازگشت به منوی اصلی.",
  sessionExpired: "نشست منقضی شد. لطفاً محصول را دوباره انتخاب کنید.",
  walletTitle: "💰 <b>کیف‌پول GrenShop شما</b>",
  walletBalanceLine: (bal) => `موجودی قابل استفاده: <b>${bal}</b>`,
  walletRecentTitle: "تراکنش‌های اخیر:",
  walletNoTx: "هنوز تراکنشی در کیف‌پول نیست.",
  btnTopupUsdt: "➕ شارژ با USDT",
  topupAmountPrompt:
    "💵 <b>شارژ کیف‌پول با USDT</b>\nیک مبلغ آماده انتخاب کنید یا عدد دلخواه به دلار بفرستید (بین <code>1</code> تا <code>10000</code>):\n\nلغو: /cancel",
  invalidTopupAmount: "مبلغی بین 1 تا 10000 بفرستید (مثلاً <code>25</code>):",
  topupNetworkPrompt: (amt) => `🌐 <b>انتخاب توکن و شبکه برای شارژ ${amt}</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>شارژ کیف‌پول ${ref}</b>`,
      ``,
      `💵 مبلغ دقیق: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 شبکه: <b>${network}</b>`,
      `📬 آدرس: <code>${payAddress}</code>`,
      `⏱ مهلت: ~${expiresMinutes} دقیقه`,
      ``,
      `⚠️ فقط <b>${currency}</b> روی شبکه <b>${network}</b> بفرستید. پس از تایید خودکار شارژ می‌شود.`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ شارژ <b>${ref}</b> تایید شد!\nموجودی جدید: <b>${bal}</b>`,
  ordersTitle: "📦 <b>سفارش‌ها و مخزن کدها</b>",
  ordersEmpty: "هنوز سفارشی ندارید. روی 🛍 فروشگاه بزنید!",
  orderDetailTitle: (num) => `🧾 <b>سفارش ${num}</b>`,
  orderNotFound: "سفارش یافت نشد.",
  deliveredPayloadTitle: (num) => `🔑 <b>محتوای تحویلی — ${num}</b>`,
  noPayloadYet: "محتوای تحویلی هنوز آماده نیست.",
  langPrompt: "🌐 <b>انتخاب زبان / Select Language</b>",
  langSaved: "✅ زبان ربات به <b>فارسی</b> تغییر یافت.",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>پشتیبانی GrenShop و راهنمای USDT</b>`,
      ``,
      `👤 <b>پشتیبانی آنلاین:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>تطبیق شبکه:</b> همیشه توکن و شبکه دقیق فاکتور را بفرستید.`,
      `2️⃣ <b>مبلغ دقیق:</b> کارمزد صرافی را لحاظ کنید تا مبلغ کامل برسد.`,
      `3️⃣ <b>خرید آنی با کیف‌پول:</b> یک‌بار شارژ کنید و بدون انتظار بخرید.`,
      `4️⃣ <b>تحویل و بازپرداخت:</b> کدهای تحویل‌شده نهایی هستند مگر خرابی از مبدا.`,
      ``,
      `🌐 وب‌سایت: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 پیام به @${supportUsername}`,
  adminDenied: "⛔ دسترسی مدیر لازم است.",
  adminTitle: "🛠 <b>پنل مدیریت GrenShop</b>",
  adminPendingTitle: "📋 <b>سفارش‌های در انتظار</b>",
  adminNoPending: "✅ سفارشی در صف انتظار نیست.",
  adminSyncDone: (imp, deact) => `✅ همگام‌سازی: ${imp} محصول، ${deact} غیرفعال.`,
  btnAdminRefresh: "🔄 به‌روزرسانی موجودی",
  btnAdminSync: "🔁 همگام‌سازی Canboso",
  btnAdminQueue: "📋 صف انتظار",
  btnAdminRetry: "🔁 تلاش مجدد Canboso",
  btnAdminCheckSupplier: "🔍 بررسی تامین‌کننده",
  paymentStates: {
    pending: "⏳ در انتظار پرداخت",
    confirming: "🔄 در حال تایید",
    confirmed: "✅ پرداخت تایید شد",
    underpaid: "⚠️ کم‌پرداخت",
    overpaid: "✅ مازاد پرداخت",
    expired: "❌ منقضی",
    failed: "❌ ناموفق",
    refunded: "↩️ برگشت به کیف‌پول",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ در انتظار پرداخت",
    fulfilled: "🎉 تحویل شد",
    manual_pending: "🕒 در حال پردازش",
    failed: "❌ ناموفق",
  },
};

const HI: BotDictionary = {
  replyShop: "🛍 दुकान",
  replySearch: "🔎 खोजें",
  replyWallet: "💰 वॉलेट",
  replyOrders: "📦 मेरे ऑर्डर",
  replyLang: "🌐 भाषा",
  replySupport: "💬 सपोर्ट",
  collections: {
    ai_tools: "AI और API क्रेडिट्स",
    ai_media: "AI वीडियो और वॉइस",
    design_editing: "डिज़ाइन और एडिटिंग",
    vpn_security: "VPN और सुरक्षा",
    streaming: "स्ट्रीमिंग और संगीत",
    software_office: "सॉफ्टवेयर और ऑफिस",
    cloud_accounts: "क्लाउड और खाते",
    gift_cards: "गिफ्ट कार्ड और वाउचर",
  },
  homeTitle: "GrenShop — आपकी डिजिटल दुनिया, अब सरल।",
  homeSubtitle:
    "ऑटोमेटेड डिलीवरी के साथ USDT में सेटल किए गए गिफ्ट कार्ड, AI व सॉफ्टवेयर लाइसेंस।",
  homeWalletLine: (bal) => `💰 वॉलेट बैलेंस: <b>${bal}</b>`,
  homeCatalogLine: (count) => `🛍 लाइव कैटलॉग: <b>${count}</b> उत्पाद उपलब्ध`,
  btnBrowseShop: "🛍 श्रेणियां देखें",
  btnFeatured: "⭐ फीचर्ड",
  btnSearch: "🔎 खोजें",
  btnWallet: "💰 वॉलेट",
  btnOrders: "📦 मेरे ऑर्डर",
  btnOpenWebsite: "🌐 वेबसाइट खोलें",
  btnBack: "← पीछे",
  btnBackHome: "🏠 होम",
  btnRefresh: "🔄 रीफ्रेश",
  btnCancel: "❌ रद्द करें",
  shopTitle: "🛍 <b>श्रेणियां चुनें</b>",
  shopSubtitle: "लाइव स्टॉक और कीमतें देखने के लिए नीचे एक श्रेणी चुनें:",
  featuredTitle: "⭐ <b>फीचर्ड उत्पाद</b>",
  searchPrompt:
    "🔎 खोजने के लिए कीवर्ड भेजें (उदा. <code>Claude</code>, <code>ChatGPT</code>, <code>Canva</code>):\n\nरद्द करने के लिए /cancel भेजें।",
  searchTitle: (q, count) => `🔎 <b>${q}</b> के परिणाम (${count})`,
  searchEmpty: (q) => `<b>${q}</b> के लिए कोई उत्पाद नहीं मिला। दूसरा शब्द आज़माएं:`,
  allBrands: "सभी ब्रांड",
  pageLabel: (p, t) => `पेज ${p}/${t}`,
  prevBtn: "◀ पिछला",
  nextBtn: "अगला ▶",
  instantBadge: "⚡ तुरंत",
  manualBadge: "🕒 मैनुअल",
  inStockLabel: (c) => `${c} स्टॉक में`,
  outOfStockLabel: "स्टॉक समाप्त",
  manualStockLabel: "ऑर्डर पर",
  priceLabel: "कीमत",
  deliveryLabel: "डिलीवरी",
  stockLabel: "स्टॉक",
  formatLabel: "फ़ॉर्मैट",
  warrantyLabel: "वारंटी",
  durationLabel: "अवधि",
  quotaLabel: "कोटा / स्पेक्स",
  devicesLabel: "डिवाइस",
  vpnWarning: "⚠️ सक्रियण के लिए VPN आवश्यक है। विवरण ध्यान से पढ़ें।",
  apiEndpointLabel: "API बेस URL",
  btnBuyNow: "🛒 अभी खरीदें",
  btnNotifyRestock: "🔔 स्टॉक आने पर सूचित करें",
  btnCancelNotify: "🔕 अलर्ट रद्द करें",
  notifySubscribedToast: "✅ स्टॉक आते ही आपको सीधा संदेश मिलेगा!",
  notifyUnsubscribedToast: "🔕 रीस्टॉक अलर्ट रद्द कर दिया गया।",
  btnAlertsOn: "🔔 स्टॉक अलर्ट: चालू",
  btnAlertsOff: "🔕 स्टॉक अलर्ट: बंद",
  alertsEnabledToast: "🔔 इस चैट में लाइव स्टॉक अलर्ट चालू हो गए हैं!",
  alertsDisabledToast: "🔕 स्टॉक अलर्ट रोके गए। कभी भी /alerts से चालू करें।",
  alertsStatusText: (enabled) =>
    enabled
      ? "🔔 <b>इन-बॉट स्टॉक अलर्ट: चालू</b>\n\nस्टॉक बढ़ने या नए उत्पाद आने पर आपको यहीं सूचना मिलेगी।"
      : "🔕 <b>इन-बॉट स्टॉक अलर्ट: बंद</b>\n\nलाइव प्रसारण रुका हुआ है। चालू करने के लिए नीचे टैप करें।",
  btnSiblingPlans: (c) => `📋 अन्य प्लान (${c})`,
  btnViewWeb: "🌐 साइट पर देखें",
  siblingPlansTitle: (b) => `📋 <b>${b} के अन्य प्लान</b>`,
  productNotFound: "यह उत्पाद अब उपलब्ध नहीं है।",
  productOutOfStock: "यह उत्पाद अभी स्टॉक में नहीं है।",
  checkoutQtyPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nयूनिट कीमत: <b>${unitPrice}</b>\n\nमात्रा चुनें:`,
  checkoutMonthsPrompt: (title, unitPrice) =>
    `🛒 <b>${title}</b>\nआधार कीमत: <b>${unitPrice}/माह</b>\n\nसदस्यता अवधि चुनें:`,
  monthOption: (m, price) => `${m} माह (${price})`,
  checkoutTargetEmailPrompt: (title) =>
    `📧 <b>${title}</b>\n\nस्लॉट आमंत्रण प्राप्त करने के लिए <b>लक्ष्य ईमेल</b> भेजें (या नीचे सहेजा गया ईमेल चुनें)।\n\nरद्द: /cancel`,
  btnUseEmail: (email) => `📧 ${email} उपयोग करें`,
  invalidEmail: "कृपया मान्य ईमेल पता भेजें (उदा. you@example.com):",
  checkoutAccountsPrompt: (title, count) =>
    `🔑 <b>${title}</b>\n\nअपग्रेड के लिए <b>${count}</b> खाते भेजें (प्रति पंक्ति एक या अल्पविराम से अलग)।\n\nरद्द: /cancel`,
  invalidAccountsCount: (count) =>
    `कृपया ठीक <b>${count}</b> खाते भेजें (प्रति पंक्ति एक):`,
  duplicateAccounts: "डुप्लिकेट खाते स्वीकार्य नहीं हैं। अलग-अलग खाते भेजें:",
  checkoutSummaryTitle: "🧾 <b>ऑर्डर की पुष्टि करें</b>",
  checkoutSummaryQty: (qty, months) =>
    months ? `मात्रा: <b>${qty}</b> · अवधि: <b>${months} माह</b>` : `मात्रा: <b>${qty}</b>`,
  checkoutSummaryTargetEmail: (e) => `लक्ष्य ईमेल: <code>${e}</code>`,
  checkoutSummaryAccounts: (accs) => `खाते: <code>${accs.join(", ")}</code>`,
  checkoutSummaryTotal: (t) => `कुल: <b>${t}</b>`,
  checkoutSummaryWallet: (bal) => `आपका वॉलेट: <b>${bal}</b>`,
  btnPayWallet: (t) => `💳 वॉलेट से ${t} भुगतान करें`,
  btnPayCrypto: "🪙 क्रिप्टो से भुगतान (ऑन-चेन)",
  btnTopupFirst: (shortfall) => `➕ वॉलेट टॉप अप (${shortfall} कम)`,
  chooseNetworkTitle: (t) =>
    `🪙 <b>क्रिप्टो टोकन और नेटवर्क चुनें</b>\nकुल राशि: <b>${t}</b>\n\n⚠️ हमेशा चयनित सटीक टोकन और नेटवर्क ही भेजें।`,
  noCryptoMethodsMsg: "⚠️ कोई क्रिप्टो नेटवर्क सक्रिय नहीं है। वॉलेट से भुगतान करें या सपोर्ट से संपर्क करें।",
  orderConfirmedTitle: (num) => `✅ <b>ऑर्डर ${num} पुष्ट</b>`,
  orderDeliveredTitle: (num) => `🎉 <b>ऑर्डर ${num} डिलीवर हुआ</b>`,
  orderPaidWaiting: (num) =>
    `⏳ <b>ऑर्डर ${num} भुगतान हुआ — प्रोसेसिंग</b>\nआपका ऑर्डर सबमिट हो गया है और डिलीवरी की प्रतीक्षा में है।`,
  remainingBalance: (bal) => `शेष वॉलेट बैलेंस: <b>${bal}</b>`,
  cryptoInvoiceCaption: ({
    orderNumber,
    title,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `🧾 <b>ऑर्डर ${orderNumber}</b>`,
      `📦 ${title}`,
      ``,
      `💵 सटीक भेजें: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 नेटवर्क: <b>${network}</b>`,
      `📬 पता: <code>${payAddress}</code>`,
      `⏱ समय: ~${expiresMinutes} मिनट`,
      ``,
      `⚠️ केवल <b>${network}</b> पर <b>${currency}</b> भेजें। कॉपी करने के लिए टैप करें।`,
    ].join("\n"),
  btnCheckStatus: "🔄 स्थिति जांचें",
  btnOpenCheckout: "🌐 चेकआउट पेज खोलें",
  btnRevealCode: "🔑 डिलीवर कोड देखें",
  btnSimPaid: "🧪 Sandbox: भुगतान पुष्टि करें",
  cancelledMsg: "रद्द किया गया। मुख्य मेनू पर लौट आए।",
  sessionExpired: "सत्र समाप्त। कृपया उत्पाद पुनः चुनें।",
  walletTitle: "💰 <b>आपका GrenShop वॉलेट</b>",
  walletBalanceLine: (bal) => `उपलब्ध बैलेंस: <b>${bal}</b>`,
  walletRecentTitle: "हाल की गतिविधि:",
  walletNoTx: "अभी कोई वॉलेट लेनदेन नहीं।",
  btnTopupUsdt: "➕ USDT से टॉप अप करें",
  topupAmountPrompt:
    "💵 <b>USDT से वॉलेट टॉप अप</b>\nराशि चुनें या USD में राशि लिखें (<code>1</code> से <code>10000</code>):\n\nरद्द: /cancel",
  invalidTopupAmount: "1 से 10000 के बीच की संख्या भेजें (उदा. <code>25</code>):",
  topupNetworkPrompt: (amt) => `🌐 <b>${amt} टॉप-अप के लिए टोकन व नेटवर्क चुनें</b>`,
  topupInvoiceCaption: ({
    ref,
    payAmount,
    currency,
    network,
    payAddress,
    expiresMinutes,
  }) =>
    [
      `💰 <b>वॉलेट टॉप-अप ${ref}</b>`,
      ``,
      `💵 सटीक भेजें: <code>${payAmount}</code> <b>${currency}</b>`,
      `🌐 नेटवर्क: <b>${network}</b>`,
      `📬 पता: <code>${payAddress}</code>`,
      `⏱ समय: ~${expiresMinutes} मिनट`,
      ``,
      `⚠️ केवल <b>${network}</b> पर <b>${currency}</b> भेजें। पुष्टि पर स्वचालित क्रेडिट।`,
    ].join("\n"),
  topupConfirmedMsg: (ref, bal) =>
    `✅ टॉप-अप <b>${ref}</b> पुष्ट!\nनया बैलेंस: <b>${bal}</b>`,
  ordersTitle: "📦 <b>आपके ऑर्डर और कोड वॉल्ट</b>",
  ordersEmpty: "कोई ऑर्डर नहीं है। ब्राउज़ करने के लिए 🛍 दुकान दबाएं!",
  orderDetailTitle: (num) => `🧾 <b>ऑर्डर ${num}</b>`,
  orderNotFound: "ऑर्डर नहीं मिला।",
  deliveredPayloadTitle: (num) => `🔑 <b>डिलीवर सामग्री — ${num}</b>`,
  noPayloadYet: "डिलीवर सामग्री अभी तैयार नहीं है।",
  langPrompt: "🌐 <b>भाषा चुनें / Select Language</b>",
  langSaved: "✅ भाषा <b>हिन्दी</b> पर सेट हो गई।",
  helpText: (appUrl, supportUsername) =>
    [
      `💬 <b>GrenShop सपोर्ट और USDT गाइड</b>`,
      ``,
      `👤 <b>लाइव सपोर्ट:</b> @${supportUsername} (https://t.me/${supportUsername})`,
      ``,
      `1️⃣ <b>सटीक टोकन व नेटवर्क:</b> इनवॉइस पर दिखाए नेटवर्क पर ही भेजें।`,
      `2️⃣ <b>सटीक राशि:</b> एक्सचेंज शुल्क का ध्यान रखें।`,
      `3️⃣ <b>त्वरित वॉलेट:</b> एक बार टॉप-अप करें और बिना इंतज़ार भुगतान करें।`,
      `4️⃣ <b>रिफंड:</b> डिलीवर कोड अंतिम होते हैं जब तक अमान्य न साबित हों।`,
      ``,
      `🌐 वेबसाइट: ${appUrl}`,
    ].join("\n"),
  btnContactSupport: (supportUsername) => `💬 @${supportUsername} से संपर्क`,
  adminDenied: "⛔ एडमिन एक्सेस आवश्यक है।",
  adminTitle: "🛠 <b>GrenShop एडमिन पैनल</b>",
  adminPendingTitle: "📋 <b>लंबित ऑर्डर</b>",
  adminNoPending: "✅ कोई लंबित ऑर्डर नहीं।",
  adminSyncDone: (imp, deact) => `✅ सिंक पूर्ण: ${imp} उत्पाद, ${deact} छिपाए गए।`,
  btnAdminRefresh: "🔄 बैलेंस रीफ्रेश",
  btnAdminSync: "🔁 Canboso सिंक",
  btnAdminQueue: "📋 लंबित कतार",
  btnAdminRetry: "🔁 Canboso पुनः प्रयास",
  btnAdminCheckSupplier: "🔍 सप्लायर जांचें",
  paymentStates: {
    pending: "⏳ भुगतान प्रतीक्षित",
    confirming: "🔄 पुष्टि जारी",
    confirmed: "✅ भुगतान पुष्ट",
    underpaid: "⚠️ कम भुगतान",
    overpaid: "✅ अधिक भुगतान",
    expired: "❌ समाप्त",
    failed: "❌ विफल",
    refunded: "↩️ वॉलेट में रिफंड",
  },
  fulfillmentStates: {
    unfulfilled: "⏳ भुगतान प्रतीक्षित",
    fulfilled: "🎉 डिलीवर",
    manual_pending: "🕒 प्रोसेसिंग",
    failed: "❌ विफल",
  },
};

const BOT_DICTS: Record<BotLocale, BotDictionary> = {
  en: EN,
  "pt-BR": PT,
  vi: VI,
  zh: ZH,
  ru: RU,
  ko: KO,
  fa: FA,
  hi: HI,
};

export type ReplyButtonAction =
  | "shop"
  | "search"
  | "wallet"
  | "orders"
  | "lang"
  | "support";

export function matchReplyButton(text: string): ReplyButtonAction | null {
  const trimmed = text.trim();
  if (trimmed === "🌐 EN / PT-BR") return "lang";
  for (const dict of Object.values(BOT_DICTS)) {
    if (trimmed === dict.replyShop) return "shop";
    if (trimmed === dict.replySearch) return "search";
    if (trimmed === dict.replyWallet) return "wallet";
    if (trimmed === dict.replyOrders) return "orders";
    if (trimmed === dict.replyLang) return "lang";
    if (trimmed === dict.replySupport) return "support";
  }
  return null;
}

export function getBotCommands(locale: BotLocale): BotCommand[] {
  switch (locale) {
    case "pt-BR":
      return [
        { command: "start", description: "Menu inicial e saldo" },
        { command: "shop", description: "Explorar categorias e produtos" },
        { command: "search", description: "Buscar produtos no catalogo" },
        { command: "wallet", description: "Saldo e recarga em USDT" },
        { command: "orders", description: "Meus pedidos e codigos" },
        { command: "alerts", description: "Ativar ou silenciar alertas de estoque" },
        { command: "lang", description: "Alterar idioma" },
        { command: "help", description: "Guia de pagamento USDT e suporte" },
        { command: "cancel", description: "Cancelar acao atual" },
      ];
    case "vi":
      return [
        { command: "start", description: "Menu chính & số dư ví" },
        { command: "shop", description: "Xem danh mục & sản phẩm" },
        { command: "search", description: "Tìm sản phẩm" },
        { command: "wallet", description: "Số dư ví USDT & nạp tiền" },
        { command: "orders", description: "Đơn hàng & kho mã" },
        { command: "alerts", description: "Bật/tắt thông báo nhập hàng" },
        { command: "lang", description: "Đổi ngôn ngữ" },
        { command: "help", description: "Hướng dẫn USDT & hỗ trợ" },
        { command: "cancel", description: "Hủy thao tác hiện tại" },
      ];
    case "zh":
      return [
        { command: "start", description: "主菜单与钱包余额" },
        { command: "shop", description: "浏览商品分类" },
        { command: "search", description: "搜索数字商品" },
        { command: "wallet", description: "USDT 钱包与充值" },
        { command: "orders", description: "我的订单与卡密库" },
        { command: "alerts", description: "开启或关闭库存提醒" },
        { command: "lang", description: "切换语言" },
        { command: "help", description: "USDT 指南与客服" },
        { command: "cancel", description: "取消当前操作" },
      ];
    case "ru":
      return [
        { command: "start", description: "Главное меню и баланс" },
        { command: "shop", description: "Категории и товары" },
        { command: "search", description: "Поиск товаров" },
        { command: "wallet", description: "Кошелёк USDT и пополнение" },
        { command: "orders", description: "Заказы и коды" },
        { command: "alerts", description: "Оповещения о товарах" },
        { command: "lang", description: "Выбрать язык" },
        { command: "help", description: "Гид по USDT и поддержка" },
        { command: "cancel", description: "Отменить текущее действие" },
      ];
    case "ko":
      return [
        { command: "start", description: "홈 메뉴 및 지갑 잔액" },
        { command: "shop", description: "카테고리 둘러보기" },
        { command: "search", description: "상품 검색" },
        { command: "wallet", description: "USDT 지갑 및 충전" },
        { command: "orders", description: "주문 및 코드 보관함" },
        { command: "alerts", description: "실시간 재고 알림 설정" },
        { command: "lang", description: "언어 변경" },
        { command: "help", description: "USDT 가이드 및 고객지원" },
        { command: "cancel", description: "현재 작업 취소" },
      ];
    case "fa":
      return [
        { command: "start", description: "منوی اصلی و موجودی کیف‌پول" },
        { command: "shop", description: "مشاهده دسته‌بندی محصولات" },
        { command: "search", description: "جستجو در فروشگاه" },
        { command: "wallet", description: "موجودی و شارژ USDT" },
        { command: "orders", description: "سفارش‌ها و کدهای من" },
        { command: "alerts", description: "تنظیم اعلان‌های موجودی" },
        { command: "lang", description: "تغییر زبان" },
        { command: "help", description: "راهنمای USDT و پشتیبانی" },
        { command: "cancel", description: "لغو عملیات فعلی" },
      ];
    case "hi":
      return [
        { command: "start", description: "होम मेनू और वॉलेट बैलेंस" },
        { command: "shop", description: "उत्पाद श्रेणियां देखें" },
        { command: "search", description: "उत्पाद खोजें" },
        { command: "wallet", description: "USDT वॉलेट और टॉप-अप" },
        { command: "orders", description: "ऑर्डर और कोड वॉल्ट" },
        { command: "alerts", description: "लाइव स्टॉक अलर्ट बदलें" },
        { command: "lang", description: "भाषा बदलें" },
        { command: "help", description: "USDT गाइड और सपोर्ट" },
        { command: "cancel", description: "वर्तमान चरण रद्द करें" },
      ];
    case "en":
    default:
      return [
        { command: "start", description: "Home menu & wallet balance" },
        { command: "shop", description: "Browse product categories" },
        { command: "search", description: "Search digital products" },
        { command: "wallet", description: "USDT wallet balance & top-up" },
        { command: "orders", description: "Your orders & code vault" },
        { command: "alerts", description: "Toggle live in-bot stock alerts" },
        { command: "lang", description: "Switch language" },
        { command: "help", description: "USDT payment guide & support" },
        { command: "cancel", description: "Cancel current step" },
      ];
  }
}
