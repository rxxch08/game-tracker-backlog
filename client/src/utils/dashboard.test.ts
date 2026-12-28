import { describe, expect, it } from "vitest";
import { clearDateHeadline } from "./dashboard.js";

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
});
