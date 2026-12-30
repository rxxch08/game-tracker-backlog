import { describe, expect, it } from "vitest";
import { clearDateHeadline, clearDateSummary, playtimeEstimateLabel } from "./dashboard.js";

describe("clearDateHeadline", () => {
  const base = {
    clearDate: null,
    remainingHours: 0,
    weeklyHours: 10,
    gameCount: 0,
    estimatedGameCount: 0,
  } satisfies import("../api/types.js").ClearDateResponse;

  it("prompts to add a game when there is no game and no date", () => {
    expect(clearDateHeadline(base)).toEqual({
      text: "Add a game to get your date",
      empty: true,
    });
  });

  it("shows All clear when games exist but nothing remains", () => {
    expect(clearDateHeadline({ ...base, gameCount: 3 })).toEqual({
      text: "All clear",
      empty: false,
    });
  });

  it("formats a real clear date", () => {
    expect(clearDateHeadline({ ...base, clearDate: "2026-11-10", gameCount: 5 })).toEqual({
      text: "November 10, 2026",
      empty: false,
    });
    expect(clearDateHeadline(null)).toEqual({ text: "—", empty: false });
  });

  it("explains the remaining hours and weekly pace", () => {
    expect(clearDateSummary({ ...base, remainingHours: 14, weeklyHours: 4, gameCount: 2 })).toBe(
      "14 h left at 4 h per week",
    );
    expect(clearDateSummary(null)).toBe("—");
  });

  it("explains how games without playtime data are counted", () => {
    expect(
      playtimeEstimateLabel({ ...base, estimatedGameCount: 1, gameCount: 2, remainingHours: 14 }),
    ).toBe("1 of 2, counted as 10 h each");
    expect(playtimeEstimateLabel(null)).toBe("—");
  });
});
