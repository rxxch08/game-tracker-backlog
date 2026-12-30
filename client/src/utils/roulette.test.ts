import { describe, expect, it } from "vitest";
import { rouletteRemainingLabel, rouletteSessionNote, rouletteStatusLabel } from "./roulette.js";

describe("roulette result labels", () => {
  it("formats a readable status label for Backlog and Playing", () => {
    expect(rouletteStatusLabel("backlog")).toBe("Backlog");
    expect(rouletteStatusLabel("playing")).toBe("Playing");
  });

  it("formats remaining hours with estimated suffix only for estimates", () => {
    expect(rouletteRemainingLabel(10, false)).toBe("About 10 h left");
    expect(rouletteRemainingLabel(10, true)).toBe("About 10 h left (estimated)");
    expect(rouletteRemainingLabel(12.5, false)).toBe("About 12.5 h left");
  });

  it("warns when remaining time exceeds the session hours from the draw", () => {
    expect(rouletteSessionNote(30, 2)).toBe("Longer than your 2 h session");
    expect(rouletteSessionNote(3, 1.5)).toBe("Longer than your 1.5 h session");
    expect(rouletteSessionNote(2, 2)).toBeNull();
    expect(rouletteSessionNote(1.5, 2)).toBeNull();
    expect(rouletteSessionNote(5, null)).toBeNull();
  });
});
