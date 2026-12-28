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
