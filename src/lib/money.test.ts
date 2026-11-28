import { describe, expect, it } from "vitest";
import {
  currencyDecimals,
  formatMoney,
  formatPercent,
  isValidCurrency,
  moneyToInput,
  parseMoney,
  parsePercent,
} from "./money";

describe("parseMoney", () => {
  it("reads amounts into the smallest unit", () => {
    expect(parseMoney("1500", 2)).toBe(150000n);
    expect(parseMoney("1,500.5", 2)).toBe(150050n);
    expect(parseMoney("1 500.55", 2)).toBe(150055n);
    expect(parseMoney("0.01", 2)).toBe(1n);
    expect(parseMoney("2500", 0)).toBe(2500n);
  });

  it("handles amounts far beyond 32-bit limits", () => {
    expect(parseMoney("50000000000", 2)).toBe(5000000000000n);
  });

  it("rejects bad input", () => {
    expect(parseMoney("", 2)).toBeNull();
    expect(parseMoney("-5", 2)).toBeNull();
    expect(parseMoney("1.234", 2)).toBeNull();
    expect(parseMoney("12.5", 0)).toBeNull();
    expect(parseMoney("abc", 2)).toBeNull();
    expect(parseMoney("1.2.3", 2)).toBeNull();
  });
});

describe("moneyToInput", () => {
  it("round-trips with parseMoney", () => {
    for (const text of ["0.00", "0.05", "1500.50", "99999999.99"]) {
      expect(moneyToInput(parseMoney(text, 2)!, 2)).toBe(text);
    }
    expect(moneyToInput(2500n, 0)).toBe("2500");
  });
});

describe("formatMoney", () => {
  it("formats with the currency symbol and grouping", () => {
    expect(formatMoney(150050n, "USD", "en-US")).toBe("$1,500.50");
    expect(formatMoney(2500n, "JPY", "en-US")).toBe("¥2,500");
  });

  it("stays exact for very large amounts", () => {
    expect(formatMoney(123456789012345678n, "USD", "en-US")).toBe("$1,234,567,890,123,456.78");
  });
});

describe("currencies", () => {
  it("knows how many decimals a currency uses", () => {
    expect(currencyDecimals("USD")).toBe(2);
    expect(currencyDecimals("JPY")).toBe(0);
  });

  it("validates currency codes", () => {
    expect(isValidCurrency("PHP")).toBe(true);
    expect(isValidCurrency("usd")).toBe(false);
    expect(isValidCurrency("XYZQ")).toBe(false);
  });
});

describe("percent", () => {
  it("reads and formats percentages as basis points", () => {
    expect(parsePercent("12")).toBe(1200n);
    expect(parsePercent("12.5")).toBe(1250n);
    expect(parsePercent("100")).toBe(10000n);
    expect(parsePercent("100.01")).toBeNull();
    expect(formatPercent(1250n)).toBe("12.5%");
    expect(formatPercent(1200n)).toBe("12%");
    expect(formatPercent(5n)).toBe("0.05%");
  });
});
