import { describe, expect, it } from "vitest";
import { hasMorePages, remainingItems } from "./pagination.js";

describe("pagination helpers", () => {
  it("detects remaining pages from total, page and limit", () => {
    expect(hasMorePages(1, 20, 45)).toBe(true);
    expect(remainingItems(1, 20, 45)).toBe(25);
    expect(hasMorePages(2, 20, 45)).toBe(true);
    expect(remainingItems(2, 20, 45)).toBe(5);
    expect(hasMorePages(3, 20, 45)).toBe(false);
    expect(remainingItems(3, 20, 45)).toBe(0);
    expect(hasMorePages(1, 0, 10)).toBe(false);
  });
});
