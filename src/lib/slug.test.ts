import { describe, expect, it } from "vitest";
import { slugify, uniqueSlug } from "./slug";

describe("slugs", () => {
  it("makes clean web-address names", () => {
    expect(slugify("Café del Mar Resort!")).toBe("cafe-del-mar-resort");
    expect(slugify("  Garden & Events  Place ")).toBe("garden-events-place");
    expect(slugify("!!!")).toBe("");
  });

  it("adds a number when the name is taken", async () => {
    const taken = new Set(["beach", "beach-2"]);
    expect(await uniqueSlug("Beach", async (s) => taken.has(s))).toBe("beach-3");
    expect(await uniqueSlug("Lake", async (s) => taken.has(s))).toBe("lake");
    expect(await uniqueSlug("???", async () => false)).toBe("property");
  });
});
