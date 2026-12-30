import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildSessionPatch,
  canSaveDuration,
  clearForEntry,
  describeDurationPrompt,
  discardPending,
  elapsedMs,
  formatClock,
  loadTimerState,
  MIN_SESSION_MS,
  pauseSession,
  resumeSession,
  saveTimerState,
  startSession,
  stopSession,
  storageKey,
} from "./sessionTimer.js";

const createStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
};

describe("session timer logic", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats hh:mm:ss and the confirmation prompt", () => {
    expect(formatClock(0)).toBe("00:00:00");
    expect(formatClock(5_100_000)).toBe("01:25:00");
    expect(formatClock(36_661_000)).toBe("10:11:01");
    expect(describeDurationPrompt(5_100_000)).toBe("Add 1 h 25 min?");
    expect(describeDurationPrompt(25 * 60_000)).toBe("Add 25 min?");
  });

  it("computes elapsed time from timestamps across reloads and background tabs", () => {
    const start = Date.now();
    let state = startSession(
      { active: null, pending: null },
      "42",
      "Hollow Knight",
      start,
    );

    vi.advanceTimersByTime(30 * 60_000);
    const storage = createStorage();
    saveTimerState("u1", state, storage);

    vi.advanceTimersByTime(90 * 60_000);
    state = loadTimerState("u1", storage);
    expect(elapsedMs(state.active!, Date.now())).toBe(2 * 3_600_000);

    state = pauseSession(state, Date.now());
    vi.advanceTimersByTime(60 * 60_000);
    expect(elapsedMs(state.active!, Date.now())).toBe(2 * 3_600_000);

    state = resumeSession(state, Date.now());
    vi.advanceTimersByTime(10 * 60_000);
    expect(elapsedMs(state.active!, Date.now())).toBe(2 * 3_600_000 + 600_000);
  });

  it("allows only one active timer and requires resolving a pending session", () => {
    const now = Date.now();
    const state = startSession({ active: null, pending: null }, "1", "A", now);
    expect(startSession(state, "2", "B", now + 1000)).toBe(state);

    const stopped = stopSession(state, now + 10 * 60_000);
    expect(stopped.active).toBeNull();
    expect(stopped.pending?.entryId).toBe("1");
    expect(startSession(stopped, "2", "B", now + 700_000)).toBe(stopped);

    expect(discardPending(stopped).pending).toBeNull();
    expect(clearForEntry(stopped, "1")).toEqual({ active: null, pending: null });
    expect(clearForEntry(stopped, "2")).toEqual(stopped);
  });

  it("discards sessions under 6 minutes at stop without blocking other timers", () => {
    const now = Date.now();
    for (const durationMs of [0, 30_000, 5 * 60_000, 6 * 60_000 - 1]) {
      const running = startSession({ active: null, pending: null }, "1", "A", now);
      const stopped = stopSession(running, now + durationMs);
      expect(stopped).toEqual({ active: null, pending: null });

      const other = startSession(stopped, "2", "B", now + durationMs + 1000);
      expect(other.active?.entryId).toBe("2");
      expect(other.pending).toBeNull();
    }

    const running = startSession({ active: null, pending: null }, "1", "A", now);
    const exactBoundary = stopSession(running, now + MIN_SESSION_MS);
    expect(exactBoundary.pending).toEqual({ entryId: "1", gameName: "A", durationMs: MIN_SESSION_MS });

    const pausedShort = pauseSession(running, now + 2 * 60_000);
    expect(stopSession(pausedShort, now + 60 * 60_000)).toEqual({ active: null, pending: null });
  });

  it("drops stored pending sessions under 6 minutes when loading from localStorage", () => {
    const storage = createStorage();
    const shortPending = { entryId: "1", gameName: "Short", durationMs: 2 * 60_000 };
    storage.map.set(storageKey("u1"), JSON.stringify({ active: null, pending: shortPending }));

    const loaded = loadTimerState("u1", storage);
    expect(loaded).toEqual({ active: null, pending: null });
    expect(startSession(loaded, "2", "Other", Date.now()).active?.entryId).toBe("2");

    const activeSession = { entryId: "3", gameName: "Active", startedAt: Date.now(), accumulatedMs: 0 };
    storage.map.set(
      storageKey("u1"),
      JSON.stringify({ active: activeSession, pending: { ...shortPending, durationMs: 0 } }),
    );
    expect(loadTimerState("u1", storage)).toEqual({ active: activeSession, pending: null });

    storage.map.set(
      storageKey("u1"),
      JSON.stringify({
        active: null,
        pending: { entryId: "4", gameName: "Long", durationMs: MIN_SESSION_MS },
      }),
    );
    expect(loadTimerState("u1", storage).pending?.durationMs).toBe(MIN_SESSION_MS);
  });

  it("enforces the 6-minute threshold and rounds to server precision", () => {
    expect(canSaveDuration(5 * 60_000 + 59_000)).toBe(false);
    expect(canSaveDuration(6 * 60_000)).toBe(true);

    expect(buildSessionPatch(0, 85 * 60_000, "backlog", false)).toEqual({ hoursPlayed: 1.4 });
    expect(buildSessionPatch(10, 6 * 60_000, "backlog", true)).toEqual({
      hoursPlayed: 10.1,
      status: "playing",
    });
    expect(buildSessionPatch(10, 6 * 60_000, "playing", true)).toEqual({ hoursPlayed: 10.1 });
    expect(buildSessionPatch(99_999.9, 3_600_000, "playing", false)).toEqual({
      hoursPlayed: 99_999.9,
    });
  });

  it("stores timer state per user without tokens and ignores corrupted data", () => {
    const storage = createStorage();
    const state = startSession({ active: null, pending: null }, "42", "Game", Date.now());
    saveTimerState("u1", state, storage);
    expect(storageKey("u1")).toBe("backlog-clear:timer:u1");
    expect([...storage.map.keys()]).toEqual(["backlog-clear:timer:u1"]);
    expect(storage.map.get("backlog-clear:timer:u1")).not.toContain("token");
    expect(loadTimerState("u2", storage)).toEqual({ active: null, pending: null });
    expect(loadTimerState("u1", storage)).toEqual(state);

    saveTimerState("u1", { active: null, pending: null }, storage);
    expect(storage.map.size).toBe(0);

    storage.map.set("backlog-clear:timer:u1", "{broken");
    expect(loadTimerState("u1", storage)).toEqual({ active: null, pending: null });
  });
});
