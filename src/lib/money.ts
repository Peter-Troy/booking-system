// Money is kept as BigInt in the currency's smallest unit (e.g. cents),
// so there are no rounding errors and large currencies never overflow.

/** How many decimals a currency uses (USD 2, JPY 0). */
export function currencyDecimals(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

export function isValidCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: code });
    return true;
  } catch {
    return false;
  }
}

/**
 * Turns typed text into an amount in the smallest unit.
 * "1,500.50" → 150050n (2 decimals). Commas and spaces are ignored; "." is the decimal mark.
 * Returns null for empty, negative, or badly formatted input.
 */
export function parseMoney(input: string, decimals: number): bigint | null {
  const cleaned = input.replace(/[\s,]/g, "");
  if (cleaned === "") return null;
  const pattern = decimals > 0 ? new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`) : /^\d+$/;
  if (!pattern.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  const paddedFraction = (fraction + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(paddedFraction || "0");
}

/** Amount as plain text for a form field: 150050n → "1500.50". */
export function moneyToInput(amount: bigint, decimals: number): string {
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  const base = 10n ** BigInt(decimals);
  const whole = absolute / base;
  const fraction = absolute % base;
  const text = decimals > 0 ? `${whole}.${fraction.toString().padStart(decimals, "0")}` : `${whole}`;
  return negative ? `-${text}` : text;
}

/** Amount for display, e.g. "$1,500.50" or "₱1,500.50". */
export function formatMoney(amount: bigint, currency: string, locale: string): string {
  const decimals = currencyDecimals(currency);
  const exact = moneyToInput(amount, decimals) as `${number}`;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(exact);
  } catch {
    return `${currency} ${exact}`;
  }
}

/** "12.5" → 1250n basis points (12.5%). Up to 2 decimals, 0–100%. */
export function parsePercent(input: string): bigint | null {
  const value = parseMoney(input, 2);
  if (value === null || value > 10000n) return null;
  return value;
}

/** 1250n basis points → "12.5%". */
export function formatPercent(basisPoints: bigint): string {
  const text = moneyToInput(basisPoints, 2).replace(/\.?0+$/, "");
  return `${text}%`;
}
