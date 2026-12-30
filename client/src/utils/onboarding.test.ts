import { describe, expect, it } from "vitest";
import {
  CALCULATION_EXPLANATION,
  ONBOARDING_STEPS,
  ROULETTE_PURPOSE,
  SEARCH_PURPOSE,
  STATUS_CHANGE_MESSAGES,
} from "./onboarding.js";

describe("onboarding copy", () => {
  it("keeps the three onboarding steps exact and in order", () => {
    expect(ONBOARDING_STEPS).toEqual([
      "Add your games",
      "Set your weekly play time",
      "Get the date you'll finish",
    ]);
  });

  it("covers every entry status with its date effect", () => {
    expect(Object.keys(STATUS_CHANGE_MESSAGES).sort()).toEqual(
      ["backlog", "completed", "dropped", "playing"].sort(),
    );
    expect(STATUS_CHANGE_MESSAGES).toEqual({
      backlog: "Backlog. Counts toward your date.",
      playing: "Playing. Counts toward your date. Start date set if missing.",
      completed: "Completed. No longer counts toward your date.",
      dropped: "Dropped. No longer counts toward your date.",
    });
  });

  it("explains the clear date with the server rules", () => {
    const explanation = CALCULATION_EXPLANATION.join(" ");
    expect(explanation).toContain("Backlog or Playing");
    expect(explanation).toContain("10 h");
    expect(explanation).toContain("weekly hours");
    expect(explanation).toContain("whole days");
  });

  it("provides one sentence purpose notes for search and roulette", () => {
    for (const sentence of [SEARCH_PURPOSE, ROULETTE_PURPOSE]) {
      expect(sentence.endsWith(".")).toBe(true);
      expect(sentence.split(". ").length).toBe(1);
    }
  });
});
