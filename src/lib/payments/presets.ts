export interface PaymentMethodDTO {
  id: string;
  token: string;
  network: string;
  label: string;
  networkHint: string;
  nowpaymentsCurrency: string;
  speedNote: string;
  feeNote: string;
  enabled: boolean;
  sortOrder: number;
}

export type PaymentMethodPreset = Omit<
  PaymentMethodDTO,
  "enabled" | "sortOrder"
>;

export const PAYMENT_METHOD_PRESETS: PaymentMethodPreset[] = [
  {
    id: "usdt_bep20",
    token: "USDT",
    network: "BEP20",
    label: "USDT BEP20",
    networkHint: "BNB Smart Chain",
    nowpaymentsCurrency: "usdtbsc",
    speedNote: "~1-3 min",
    feeNote: "Low (~$0.05 - $0.20)",
  },
  {
    id: "usdc_bep20",
    token: "USDC",
    network: "BEP20",
    label: "USDC BEP20",
    networkHint: "BNB Smart Chain",
    nowpaymentsCurrency: "usdcbsc",
    speedNote: "~1-3 min",
    feeNote: "Low (~$0.05 - $0.20)",
  },
  {
    id: "usdt_trc20",
    token: "USDT",
    network: "TRC20",
    label: "USDT TRC20",
    networkHint: "Tron",
    nowpaymentsCurrency: "usdttrc20",
    speedNote: "~1-3 min",
    feeNote: "Low (~$1.00)",
  },
  {
    id: "usdt_erc20",
    token: "USDT",
    network: "ERC20",
    label: "USDT ERC20",
    networkHint: "Ethereum",
    nowpaymentsCurrency: "usdterc20",
    speedNote: "~3-10 min",
    feeNote: "Variable gas",
  },
  {
    id: "usdc_erc20",
    token: "USDC",
    network: "ERC20",
    label: "USDC ERC20",
    networkHint: "Ethereum",
    nowpaymentsCurrency: "usdc",
    speedNote: "~3-10 min",
    feeNote: "Variable gas",
  },
  {
    id: "usdt_polygon",
    token: "USDT",
    network: "POLYGON",
    label: "USDT Polygon",
    networkHint: "Polygon PoS",
    nowpaymentsCurrency: "usdtmatic",
    speedNote: "~1-3 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "usdc_polygon",
    token: "USDC",
    network: "POLYGON",
    label: "USDC Polygon",
    networkHint: "Polygon PoS",
    nowpaymentsCurrency: "usdcmatic",
    speedNote: "~1-3 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "usdt_sol",
    token: "USDT",
    network: "SOL",
    label: "USDT Solana",
    networkHint: "Solana",
    nowpaymentsCurrency: "usdtsol",
    speedNote: "~1 min",
    feeNote: "Very low (<$0.02)",
  },
  {
    id: "usdc_sol",
    token: "USDC",
    network: "SOL",
    label: "USDC Solana",
    networkHint: "Solana",
    nowpaymentsCurrency: "usdcsol",
    speedNote: "~1 min",
    feeNote: "Very low (<$0.02)",
  },
  {
    id: "usdt_arbitrum",
    token: "USDT",
    network: "ARBITRUM",
    label: "USDT Arbitrum",
    networkHint: "Arbitrum One",
    nowpaymentsCurrency: "usdtarb",
    speedNote: "~1-2 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "usdc_arbitrum",
    token: "USDC",
    network: "ARBITRUM",
    label: "USDC Arbitrum",
    networkHint: "Arbitrum One",
    nowpaymentsCurrency: "usdcarb",
    speedNote: "~1-2 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "usdc_base",
    token: "USDC",
    network: "BASE",
    label: "USDC Base",
    networkHint: "Base",
    nowpaymentsCurrency: "usdcbase",
    speedNote: "~1-2 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "usdt_ton",
    token: "USDT",
    network: "TON",
    label: "USDT TON",
    networkHint: "TON Network",
    nowpaymentsCurrency: "usdtton",
    speedNote: "~1 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "ton_ton",
    token: "TON",
    network: "TON",
    label: "TON",
    networkHint: "TON Network",
    nowpaymentsCurrency: "ton",
    speedNote: "~1 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "bnb_bep20",
    token: "BNB",
    network: "BEP20",
    label: "BNB BEP20",
    networkHint: "BNB Smart Chain",
    nowpaymentsCurrency: "bnbbsc",
    speedNote: "~1-3 min",
    feeNote: "Low (~$0.05)",
  },
  {
    id: "ltc_ltc",
    token: "LTC",
    network: "LTC",
    label: "Litecoin (LTC)",
    networkHint: "Litecoin",
    nowpaymentsCurrency: "ltc",
    speedNote: "~5-10 min",
    feeNote: "Very low (<$0.05)",
  },
  {
    id: "trx_trc20",
    token: "TRX",
    network: "TRC20",
    label: "TRX (Tron)",
    networkHint: "Tron",
    nowpaymentsCurrency: "trx",
    speedNote: "~1-2 min",
    feeNote: "Very low",
  },
  {
    id: "btc_btc",
    token: "BTC",
    network: "BTC",
    label: "Bitcoin (BTC)",
    networkHint: "Bitcoin",
    nowpaymentsCurrency: "btc",
    speedNote: "~15-30 min",
    feeNote: "Variable",
  },
  {
    id: "eth_erc20",
    token: "ETH",
    network: "ERC20",
    label: "ETH (Ethereum)",
    networkHint: "Ethereum",
    nowpaymentsCurrency: "eth",
    speedNote: "~3-10 min",
    feeNote: "Variable gas",
  },
  {
    id: "sol_sol",
    token: "SOL",
    network: "SOL",
    label: "Solana (SOL)",
    networkHint: "Solana",
    nowpaymentsCurrency: "sol",
    speedNote: "~1 min",
    feeNote: "Very low (<$0.02)",
  },
];

export function formatNetworkDisplay(network: string): string {
  const upper = network.trim().toUpperCase();
  if (upper === "POLYGON") return "Polygon";
  if (upper === "ARBITRUM") return "Arbitrum";
  return upper;
}

export function formatMethodBadge(currency: string, network: string): string {
  const netUpper = network.trim().toUpperCase();
  if (netUpper === "WALLET") return "WALLET";
  const token = currency.trim().toUpperCase() || "USDT";
  return `${token} ${formatNetworkDisplay(netUpper)}`;
}
