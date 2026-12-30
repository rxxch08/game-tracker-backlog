import type {
  ClearDateResponse,
  CreateEntryInput,
  EntriesResponse,
  Entry,
  EntryStatus,
  ErrorBody,
  FieldErrors,
  LoginInput,
  RegisterInput,
  RouletteResponse,
  SearchGamesResponse,
  SessionResponse,
  UpdateEntryInput,
  User,
} from "./types.js";

export class ApiError extends Error {
  readonly status: number;
  readonly details: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

let accessToken: string | null = null;
let refreshPromise: Promise<SessionResponse> | null = null;
let refreshFailure: ApiError | null = null;
const sessionLostListeners = new Set<() => void>();

export const getAccessToken = () => accessToken;

export const onSessionLost = (listener: () => void) => {
  sessionLostListeners.add(listener);
  return () => {
    sessionLostListeners.delete(listener);
  };
};

const clearSession = () => {
  accessToken = null;
};

const setSession = (session: SessionResponse) => {
  accessToken = session.accessToken;
  refreshFailure = null;
};

const notifySessionLost = () => {
  for (const listener of sessionLostListeners) {
    listener();
  }
};

const isRefreshExempt = (path: string) =>
  path === "/api/auth/refresh" ||
  path === "/api/auth/login" ||
  path === "/api/auth/register" ||
  path === "/api/auth/logout";

const parseBody = async <T>(response: Response): Promise<T> => {
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }

  if (!response.ok) {
    const errorBody = (body && typeof body === "object" ? body : {}) as ErrorBody;
    throw new ApiError(
      typeof errorBody.error === "string" ? errorBody.error : `Request failed (${response.status})`,
      response.status,
      errorBody.details,
    );
  }

  return body as T;
};

const request = async <T>(
  path: string,
  init: RequestInit = {},
  allowRefresh = true,
): Promise<T> => {
  const headers = new Headers(init.headers);
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, { ...init, headers, credentials: "include" });

  if (response.status === 401 && !isRefreshExempt(path)) {
    if (allowRefresh) {
      await refreshSession();
      return request<T>(path, init, false);
    }
    clearSession();
    notifySessionLost();
  }

  return parseBody<T>(response);
};

export const refreshSession = (): Promise<SessionResponse> => {
  if (refreshFailure) {
    return Promise.reject(refreshFailure);
  }
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
    });
    const session = await parseBody<SessionResponse>(response);
    if (!session.accessToken || !session.user) {
      throw new ApiError("Invalid session response", response.status);
    }
    setSession(session);
    return session;
  })()
    .catch((err: unknown) => {
      clearSession();
      refreshFailure =
        err instanceof ApiError ? err : new ApiError("Unable to restore session", 0, err);
      notifySessionLost();
      throw refreshFailure;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

export const login = async (input: LoginInput): Promise<User> => {
  const session = await request<SessionResponse>(
    "/api/auth/login",
    { method: "POST", body: JSON.stringify(input) },
    false,
  );
  setSession(session);
  return session.user;
};

export const register = async (input: RegisterInput): Promise<User> => {
  const session = await request<SessionResponse>(
    "/api/auth/register",
    { method: "POST", body: JSON.stringify(input) },
    false,
  );
  setSession(session);
  return session.user;
};

export const logout = async (): Promise<void> => {
  try {
    await request<void>("/api/auth/logout", { method: "POST" }, false);
  } finally {
    clearSession();
    refreshFailure = null;
  }
};

export const restoreSession = (): Promise<SessionResponse> => refreshSession();

export const getMe = (): Promise<{ user: User }> => request<{ user: User }>("/api/auth/me");

export const getClearDate = (): Promise<ClearDateResponse> =>
  request<ClearDateResponse>("/api/stats/clear-date");

export const updateMe = (input: { weeklyHours: number }): Promise<{ user: User }> =>
  request<{ user: User }>("/api/users/me", {
    method: "PATCH",
    body: JSON.stringify(input),
  });

export const searchGames = (query: string, page = 1): Promise<SearchGamesResponse> =>
  request<SearchGamesResponse>(
    `/api/games/search?q=${encodeURIComponent(query)}&page=${page}`,
  );

export const createEntry = (input: CreateEntryInput): Promise<{ entry: Entry }> =>
  request<{ entry: Entry }>("/api/entries", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const listEntries = (
  query: { status?: EntryStatus | "all"; page?: number; limit?: number } = {},
): Promise<EntriesResponse> => {
  const params = new URLSearchParams();
  if (query.status && query.status !== "all") params.set("status", query.status);
  params.set("page", String(query.page ?? 1));
  params.set("limit", String(query.limit ?? 20));
  return request<EntriesResponse>(`/api/entries?${params.toString()}`);
};

export const getEntry = (id: string): Promise<{ entry: Entry }> =>
  request<{ entry: Entry }>(`/api/entries/${encodeURIComponent(id)}`);

export const updateEntry = (id: string, input: UpdateEntryInput): Promise<{ entry: Entry }> =>
  request<{ entry: Entry }>(`/api/entries/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });

export const deleteEntry = async (id: string): Promise<void> => {
  await request<void>(`/api/entries/${encodeURIComponent(id)}`, { method: "DELETE" });
};

export const getRoulette = (query: {
  hours: number;
  platform?: string;
}): Promise<RouletteResponse> => {
  const params = new URLSearchParams({ hours: String(query.hours) });
  if (query.platform) params.set("platform", query.platform);
  return request<RouletteResponse>(`/api/roulette?${params.toString()}`);
};

export const apiErrorMessage = (err: unknown): string =>
  err instanceof ApiError ? err.message : "Network error, please try again";

export const apiErrorDetails = (err: unknown): unknown =>
  err instanceof ApiError ? err.details : undefined;

export const apiErrorFieldErrors = (err: unknown): FieldErrors => {
  const details = apiErrorDetails(err);
  if (!details || typeof details !== "object" || !("fieldErrors" in details)) return {};
  const fieldErrors = (details as { fieldErrors?: unknown }).fieldErrors;
  if (!fieldErrors || typeof fieldErrors !== "object") return {};

  const result: FieldErrors = {};
  for (const [field, messages] of Object.entries(fieldErrors)) {
    if (Array.isArray(messages) && typeof messages[0] === "string") {
      result[field] = messages as string[];
    }
  }
  return result;
};
