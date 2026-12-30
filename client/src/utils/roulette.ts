import type { EntryStatus } from "../api/types.js";
import { formatHours } from "./numbers.js";

export const rouletteStatusLabel = (status: EntryStatus): string =>
  status === "playing" ? "Playing" : "Backlog";

export const rouletteRemainingLabel = (remainingHours: number, isEstimate: boolean): string =>
  `About ${formatHours(remainingHours)} left${isEstimate ? " (estimated)" : ""}`;

export const rouletteSessionNote = (
  remainingHours: number,
  sessionHours: number | null,
): string | null =>
  sessionHours !== null && remainingHours > sessionHours
    ? `Longer than your ${formatHours(sessionHours)} session`
    : null;
