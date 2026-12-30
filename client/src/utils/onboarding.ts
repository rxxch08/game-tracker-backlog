import type { EntryStatus } from "../api/types.js";

export const ONBOARDING_STEPS = [
  "Add your games",
  "Set your weekly play time",
  "Get the date you'll finish",
] as const;

export const CALCULATION_EXPLANATION = [
  "Games in Backlog or Playing count toward your date. Completed and Dropped games do not.",
  "For each game, we subtract your hours played from its playtime to get remaining hours.",
  "If a game's playtime is unknown, we use 10 h by default.",
  "We add the remaining hours and divide by your weekly hours.",
  "We round up to whole days and add them to today.",
] as const;

export const SEARCH_PURPOSE =
  "Search RAWG for games to add to your backlog, or jump to cards already in your list.";

export const ROULETTE_PURPOSE =
  "Suggests a Backlog or Playing game for your available hours and platform, with games you're already playing first.";

export const STATUS_CHANGE_MESSAGES: Record<EntryStatus, string> = {
  backlog: "Backlog. Counts toward your date.",
  playing: "Playing. Counts toward your date. Start date set if missing.",
  completed: "Completed. No longer counts toward your date.",
  dropped: "Dropped. No longer counts toward your date.",
};
