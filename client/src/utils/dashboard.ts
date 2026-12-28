import type { ClearDateResponse } from "../api/types.js";
import { formatClearDate, formatHours } from "./numbers.js";

export const DEFAULT_PLAYTIME_HOURS = 10;

export const clearDateHeadline = (data: ClearDateResponse | null): {
  text: string;
  empty: boolean;
} => {
  if (!data) return { text: "—", empty: false };
  if (data.clearDate) return { text: formatClearDate(data.clearDate), empty: false };
  if (data.gameCount === 0) return { text: "Add a game to get your date", empty: true };
  return { text: "All clear", empty: false };
};

export const clearDateSummary = (data: ClearDateResponse | null): string =>
  data
    ? `${formatHours(data.remainingHours)} left at ${formatHours(data.weeklyHours)} per week`
    : "—";

export const playtimeEstimateLabel = (data: ClearDateResponse | null): string =>
  data
    ? `${data.estimatedGameCount} of ${data.gameCount}, counted as ${DEFAULT_PLAYTIME_HOURS} h each`
    : "—";
