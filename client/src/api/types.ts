export type User = {
  id: string;
  username: string;
  email: string;
  displayName: string | null;
  bio: string | null;
  weeklyHours: number;
  isPublic: boolean;
  xp: number;
  createdAt: string;
};

export type SessionResponse = {
  user: User;
  accessToken: string;
};

export type LoginInput = {
  identifier: string;
  password: string;
};

export type RegisterInput = {
  username: string;
  email: string;
  password: string;
};

export type EntryStatus = "backlog" | "playing" | "completed" | "dropped";

export type GameData = {
  rawgId: number;
  slug: string;
  name: string;
  coverUrl: string | null;
  released: string | null;
  rating: number | null;
  metacritic: number | null;
  playtimeHours: number | null;
  genres: string[];
  platforms: string[];
};

export type SearchGame = GameData & { entryId: string | null };

export type SearchGamesResponse = {
  results: SearchGame[];
  total: number;
  page: number;
  hasNext: boolean;
};

export type Entry = {
  id: string;
  status: EntryStatus;
  rating: number | null;
  hoursPlayed: number;
  review: string | null;
  platform: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  game: GameData;
};

export type EntriesResponse = {
  entries: Entry[];
  total: number;
  page: number;
  limit: number;
};

export type CreateEntryInput = {
  rawgId: number;
  status?: EntryStatus;
  platform?: string;
};

export type UpdateEntryInput = Partial<{
  status: EntryStatus;
  rating: number | null;
  hoursPlayed: number;
  review: string | null;
  platform: string | null;
  startedAt: string | null;
  completedAt: string | null;
}>;

export type RouletteResponse = {
  entry: Entry;
  remainingHours: number;
  isEstimate: boolean;
};

export type ClearDateResponse = {
  clearDate: string | null;
  remainingHours: number;
  weeklyHours: number;
  gameCount: number;
  estimatedGameCount: number;
};

export type FieldErrors = Record<string, string[] | undefined>;

export type ErrorBody = {
  error?: string;
  details?: unknown;
};
