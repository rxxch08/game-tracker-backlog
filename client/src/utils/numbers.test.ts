import { describe, expect, it } from "vitest";
import { describeNumberLimits, formatClearDate, formatHours, parseNumberInput } from "./numbers.js";

describe("number helpers", () => {
  it("parses valid numbers and enforces limits and decimals", () => {
    expect(parseNumberInput("12.5", { min: 0, max: 168, exclusiveMin: true })).toBe(12.5);
    expect(parseNumberInput("0", { min: 0, max: 168, exclusiveMin: true })).toBeNull();
    expect(parseNumberInput("168.01", { min: 0, max: 168, exclusiveMin: true })).toBeNull();
    expect(parseNumberInput("1.234", { min: 0, max: 100 })).toBeNull();
    expect(parseNumberInput("-2", { min: 0, max: 100 })).toBeNull();
    expect(parseNumberInput("25", { min: 0, max: 24, exclusiveMin: true })).toBeNull();
    expect(parseNumberInput("abc", { min: 0, max: 100 })).toBeNull();
    expect(parseNumberInput("", { min: 0, max: 100 })).toBeNull();
  });

  it("formats hours and clear dates without timezone shifts", () => {
    expect(formatHours(12.5)).toBe("12.5 h");
    expect(formatHours(10)).toBe("10 h");
    expect(formatClearDate("2026-11-10")).toBe("November 10, 2026");
    expect(formatClearDate("bad-date")).toBe("bad-date");
  });

  it("describes limits for validation messages", () => {
    expect(describeNumberLimits({ min: 0, max: 168, exclusiveMin: true })).toContain("greater than 0");
    expect(describeNumberLimits({ min: 0, max: 99999.9 })).toContain("at least 0");
  });
});
