import type { StorefrontCollectionId } from "@/lib/product-catalog-meta";
import type { BotCommand } from "@/lib/telegram/api";

export type BotLocale = "en" | "pt-BR";

export const SUPPORTED_BOT_LOCALES: ReadonlyArray<{
  code: BotLocale;
  label: string;
}> = [
  { code: "en", label: "🇺🇸 English" },
  { code: "pt-BR", label: "🇧🇷 Português (BR)" },
];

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
  return locale === "pt-BR" ? PT : EN;
}

export function getBotCommands(locale: BotLocale): BotCommand[] {
  if (locale === "pt-BR") {
    return [
      { command: "start", description: "Menu inicial e saldo" },
      { command: "shop", description: "Explorar categorias e produtos" },
      { command: "search", description: "Buscar produtos no catalogo" },
      { command: "wallet", description: "Saldo e recarga em USDT" },
      { command: "orders", description: "Meus pedidos e codigos" },
      { command: "alerts", description: "Ativar ou silenciar alertas de estoque" },
      { command: "lang", description: "Alterar idioma (EN / PT-BR)" },
      { command: "help", description: "Guia de pagamento USDT e suporte" },
      { command: "cancel", description: "Cancelar acao atual" },
    ];
  }
  return [
    { command: "start", description: "Home menu & wallet balance" },
    { command: "shop", description: "Browse product categories" },
    { command: "search", description: "Search digital products" },
    { command: "wallet", description: "USDT wallet balance & top-up" },
    { command: "orders", description: "Your orders & code vault" },
    { command: "alerts", description: "Toggle live in-bot stock alerts" },
    { command: "lang", description: "Switch language (EN / PT-BR)" },
    { command: "help", description: "USDT payment guide & support" },
    { command: "cancel", description: "Cancel current step" },
  ];
}
