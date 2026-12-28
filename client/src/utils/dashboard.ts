import type { ClearDateResponse } from "../api/types.js";
import { formatClearDate } from "./numbers.js";

export const clearDateHeadline = (data: ClearDateResponse | null): {
  text: string;
  empty: boolean;
} => {
  if (!data) return { text: "—", empty: false };
  if (data.clearDate) return { text: formatClearDate(data.clearDate), empty: false };
  if (data.gameCount === 0) return { text: "Add a game to get your date", empty: true };
  return { text: "All clear", empty: false };
};
