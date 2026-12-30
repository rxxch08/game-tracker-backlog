import type { EntryStatus, UpdateEntryInput } from "../api/types.js";

export type TimerSession = {
  entryId: string;
  gameName: string;
  startedAt: number | null;
  accumulatedMs: number;
};

export type PendingSession = {
  entryId: string;
  gameName: string;
  durationMs: number;
};

export type TimerState = {
  active: TimerSession | null;
  pending: PendingSession | null;
};

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const MIN_SESSION_MS = 6 * 60 * 1000;
export const MAX_HOURS_PLAYED = 99999.9;
export const TIMER_STORAGE_PREFIX = "backlog-clear:timer:";

export const storageKey = (userId: string): string => `${TIMER_STORAGE_PREFIX}${userId}`;

export const emptyTimerState = (): TimerState => ({ active: null, pending: null });

export const formatClock = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
};

export const durationToParts = (ms: number): { hours: number; minutes: number } => ({
  hours: Math.floor(ms / 3_600_000),
  minutes: Math.floor((ms % 3_600_000) / 60_000),
});

export const partsToDurationMs = (hours: number, minutes: number): number =>
  (hours * 60 + minutes) * 60_000;

export const describeDurationPrompt = (ms: number): string => {
  const { hours, minutes } = durationToParts(ms);
  return hours > 0 ? `Add ${hours} h ${minutes} min?` : `Add ${minutes} min?`;
};

export const parseParts = (
  rawHours: string,
  rawMinutes: string,
): { hours: number; minutes: number } | null => {
  if (!/^\d+$/.test(rawHours.trim()) || !/^\d+$/.test(rawMinutes.trim())) return null;
  const hours = Number(rawHours.trim());
  const minutes = Number(rawMinutes.trim());
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours > 99999 || minutes > 59) return null;
  if (hours === 0 && minutes === 0) return null;
  return { hours, minutes };
};

export const roundToServerPrecision = (hours: number): number => {
  if (!Number.isFinite(hours) || hours <= 0) return 0;
  return Math.min(MAX_HOURS_PLAYED, Math.round(hours * 10) / 10);
};

export const canSaveDuration = (durationMs: number): boolean =>
  Number.isFinite(durationMs) && durationMs >= MIN_SESSION_MS;

export const buildSessionPatch = (
  currentHoursPlayed: number,
  durationMs: number,
  status: EntryStatus,
  switchToPlaying: boolean,
): UpdateEntryInput => {
  const hoursPlayed = roundToServerPrecision(currentHoursPlayed + durationMs / 3_600_000);
  return switchToPlaying && status === "backlog"
    ? { hoursPlayed, status: "playing" }
    : { hoursPlayed };
};

export const elapsedMs = (session: TimerSession, now: number): number =>
  Math.max(0, session.accumulatedMs + (session.startedAt === null ? 0 : now - session.startedAt));

export const startSession = (
  state: TimerState,
  entryId: string,
  gameName: string,
  now: number,
): TimerState => {
  if (state.active || state.pending) return state;
  return {
    active: { entryId, gameName, startedAt: now, accumulatedMs: 0 },
    pending: null,
  };
};

export const pauseSession = (state: TimerState, now: number): TimerState => {
  const { active } = state;
  if (!active || active.startedAt === null) return state;
  return {
    ...state,
    active: { ...active, accumulatedMs: elapsedMs(active, now), startedAt: null },
  };
};

export const resumeSession = (state: TimerState, now: number): TimerState => {
  const { active } = state;
  if (!active || active.startedAt !== null) return state;
  return { ...state, active: { ...active, startedAt: now } };
};

export const stopSession = (state: TimerState, now: number): TimerState => {
  const { active } = state;
  if (!active) return state;
  const durationMs = elapsedMs(active, now);
  if (!canSaveDuration(durationMs)) {
    return { active: null, pending: null };
  }
  return {
    active: null,
    pending: {
      entryId: active.entryId,
      gameName: active.gameName,
      durationMs,
    },
  };
};

export const discardPending = (state: TimerState): TimerState => ({ ...state, pending: null });

export const clearForEntry = (state: TimerState, entryId: string): TimerState => ({
  active: state.active?.entryId === entryId ? null : state.active,
  pending: state.pending?.entryId === entryId ? null : state.pending,
});

const isTimerSession = (value: unknown): value is TimerSession => {
  if (!value || typeof value !== "object") return false;
  const session = value as Record<string, unknown>;
  return (
    typeof session.entryId === "string" &&
    typeof session.gameName === "string" &&
    (session.startedAt === null || typeof session.startedAt === "number") &&
    typeof session.accumulatedMs === "number" &&
    Number.isFinite(session.accumulatedMs) &&
    session.accumulatedMs >= 0
  );
};

const isPendingSession = (value: unknown): value is PendingSession => {
  if (!value || typeof value !== "object") return false;
  const session = value as Record<string, unknown>;
  return (
    typeof session.entryId === "string" &&
    typeof session.gameName === "string" &&
    typeof session.durationMs === "number" &&
    canSaveDuration(session.durationMs)
  );
};

export const loadTimerState = (
  userId: string,
  storage: StorageLike | undefined = typeof localStorage === "undefined"
    ? undefined
    : localStorage,
): TimerState => {
  if (!storage) return emptyTimerState();
  try {
    const raw = storage.getItem(storageKey(userId));
    if (!raw) return emptyTimerState();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return emptyTimerState();
    return {
      active: isTimerSession(parsed.active) ? parsed.active : null,
      pending: isPendingSession(parsed.pending) ? parsed.pending : null,
    };
  } catch {
    return emptyTimerState();
  }
};

export const saveTimerState = (
  userId: string,
  state: TimerState,
  storage: StorageLike | undefined = typeof localStorage === "undefined"
    ? undefined
    : localStorage,
): void => {
  if (!storage) return;
  if (!state.active && !state.pending) {
    storage.removeItem(storageKey(userId));
    return;
  }
  storage.setItem(storageKey(userId), JSON.stringify(state));
};
