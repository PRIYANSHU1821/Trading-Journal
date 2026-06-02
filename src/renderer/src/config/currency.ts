export type CurrencyConfig = {
  symbol: string;
  code: string;
  locale: string;
  showInrEquivalent: boolean;
  format: (amount: number) => string;
};

const INR_CONFIG: CurrencyConfig = {
  symbol: "₹",
  code: "INR",
  locale: "en-IN",
  showInrEquivalent: false,
  format: (n) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2
    }).format(n)
};

const USD_CONFIG: CurrencyConfig = {
  symbol: "$",
  code: "USD",
  locale: "en-US",
  showInrEquivalent: false,
  format: (n) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2
    }).format(n)
};

export function getCurrencyConfig(
  accountType: string,
  symbol?: string,
  forexSegment?: "NSE_CURRENCY" | "INTERNATIONAL"
): CurrencyConfig {
  const type = accountType.trim().toUpperCase();
  void symbol;
  void forexSegment;

  if (type === "STOCKS" || type === "OPTIONS" || type === "FUTURES") return INR_CONFIG;
  if (type === "CRYPTO") return { ...USD_CONFIG, showInrEquivalent: true };

  return USD_CONFIG;
}

export function formatCompactCurrency(amount: number, config: CurrencyConfig): string {
  if (config.code === "INR") {
    const abs = Math.abs(amount);
    if (abs >= 10000000) return `${config.symbol} ${(amount / 10000000).toFixed(1)}Cr`;
    if (abs >= 100000) return `${config.symbol} ${(amount / 100000).toFixed(1)}L`;
    return config.format(amount);
  }
  return config.format(amount);
}
