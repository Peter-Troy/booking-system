import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { parseMoney } from "@/lib/money";
import { cleanCellText, cleanMoneyText, dateOrderFor, decodeCsv, isAmbiguousDate, mapHeaders, parseCsv, parseImportDate, parseImportTime } from "./parse";

const cells = (text: string) => parseCsv(text).map((r) => r.cells);

describe("reading CSV files", () => {
  it("handles quotes, commas and line breaks inside quotes, and Windows line ends", () => {
    expect(cells('Name,Notes\r\n"Cruz, Ana","Says ""hi""\nLate arrival"\r\n')).toEqual([
      ["Name", "Notes"],
      ["Cruz, Ana", 'Says "hi"\nLate arrival'],
    ]);
  });

  it("detects semicolons and tabs", () => {
    expect(cells("Unit;Total\n101;1500")).toEqual([["Unit", "Total"], ["101", "1500"]]);
    expect(cells("Unit\tTotal\n101\t1,500")).toEqual([["Unit", "Total"], ["101", "1,500"]]);
  });

  it("skips empty rows but keeps the row numbers shown in the spreadsheet", () => {
    expect(parseCsv("Unit,Total\n101,1\n,\n\n102,2").map((r) => r.line)).toEqual([1, 2, 5]);
  });

  it("reads back what the app itself writes", () => {
    const rows = [["Phone", "Notes"], ["+63 917 123 4567", "-"]];
    expect(cells(toCsv(rows)).map((r) => r.map(cleanCellText))).toEqual(rows);
    expect(cleanCellText("'t Hooft")).toBe("'t Hooft");
  });

  it("keeps accents from files not saved as UTF-8", () => {
    expect(decodeCsv(new TextEncoder().encode("Peña"))).toBe("Peña");
    expect(decodeCsv(new Uint8Array([0x50, 0x65, 0xf1, 0x61]))).toBe("Peña"); // Excel's plain "CSV" format
    expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x50, 0x00, 0xf1, 0x00]))).toBe("Pñ");
  });

  it("matches column titles loosely and reports unknown or repeated ones", () => {
    const { columns, unknown, duplicate } = mapHeaders(["Check-in date", "ROOM NO.", "Guest", "Pax", "Colour", "Room"]);
    expect(columns).toEqual({ startDate: 0, unit: 1, guestName: 2, guests: 3 });
    expect(unknown).toEqual(["Colour"]);
    expect(duplicate).toEqual(["Room"]);
  });
});

describe("dates and times", () => {
  it("reads dates in the business's order and refuses impossible ones", () => {
    expect(dateOrderFor("en-US")).toBe("MDY");
    expect(dateOrderFor("en-GB")).toBe("DMY");
    expect(parseImportDate("2026-12-20", "MDY")).toBe("2026-12-20");
    expect(parseImportDate("12/20/2026", "MDY")).toBe("2026-12-20");
    expect(parseImportDate("20/12/2026", "DMY")).toBe("2026-12-20");
    expect(parseImportDate("20/12/2026", "MDY")).toBeNull();
    expect(parseImportDate("2027-02-30", "MDY")).toBeNull();
    expect(parseImportDate("20 Dec", "MDY")).toBeNull();
  });

  it("knows which dates could be read two ways", () => {
    expect(isAmbiguousDate("05/06/2027")).toBe(true);
    expect(isAmbiguousDate("05/05/2027")).toBe(false);
    expect(isAmbiguousDate("12/20/2026")).toBe(false);
    expect(isAmbiguousDate("2027-05-06")).toBe(false);
  });

  it("reads times with or without AM/PM and seconds", () => {
    expect(parseImportTime("14:00")).toBe(840);
    expect(parseImportTime("2 PM")).toBe(840);
    expect(parseImportTime("2:30pm")).toBe(870);
    expect(parseImportTime("12:00 AM")).toBe(0);
    expect(parseImportTime("2:00:00 PM")).toBe(840); // Google Sheets
    expect(parseImportTime("14")).toBeNull();
    expect(parseImportTime("25:00")).toBeNull();
    expect(parseImportTime("13 PM")).toBeNull();
  });
});

describe("money as typed", () => {
  const read = (text: string) => parseMoney(cleanMoneyText(text), 2);

  it("ignores currency names, symbols and thousands commas", () => {
    for (const text of ["1500", "1,500", "1,500.00", "₱1,500", "PHP 1,500.00", "Php. 1500", "1500 PHP", "$ 1 500", "R$1500"]) {
      expect([text, read(text)]).toEqual([text, 150000n]);
    }
    expect(read("1,50,000")).toBe(15000000n); // Indian grouping
  });

  it("refuses anything it could misread instead of guessing", () => {
    for (const text of ["1500,50", "1.500,00", "25k", "1500 + 500", "1500/2000", "-500", "(500)", "half", "1,5"]) {
      expect([text, read(text)]).toEqual([text, null]);
    }
  });
});
