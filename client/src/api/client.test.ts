import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = {
  id: "user-1",
  username: "player_one",
  email: "player@example.com",
  displayName: null,
  bio: null,
  weeklyHours: 10,
  isPublic: true,
  xp: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

type FetchHandler = (url: string, init?: RequestInit) => Response | Promise<Response>;

const stubFetch = (handler: FetchHandler) => {
  const fn = vi.fn(handler);
  vi.stubGlobal("fetch", fn);
  return fn;
};

const headerOf = (call: [RequestInfo | URL, RequestInit?] | undefined, name: string) => {
  const headers = call?.[1]?.headers;
  return headers instanceof Headers ? headers.get(name) : null;
};

describe("client API", () => {
  let api: typeof import("./client.js");

  beforeEach(async () => {
    vi.resetModules();
    api = await import("./client.js");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const login = async () => {
    stubFetch(() => json({ user, accessToken: "access-1" }));
    await api.login({ identifier: "player_one", password: "correct-horse" });
  };

  it("stores the access token only in memory and sends it as a Bearer header", async () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { setItem });
    vi.stubGlobal("sessionStorage", { setItem });
    const fetchMock = stubFetch(() => json({ user, accessToken: "access-1" }));

    await api.login({ identifier: "player_one", password: "correct-horse" });

    expect(api.getAccessToken()).toBe("access-1");
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({ credentials: "include" }),
    );

    stubFetch(() => json({ user }));
    await api.getMe();
    expect(headerOf(vi.mocked(fetch).mock.calls[0], "Authorization")).toBe("Bearer access-1");
  });

  it("refreshes on an expired access token and replays the request once", async () => {
    await login();
    const calls: string[] = [];
    let attempts = 0;
    stubFetch((url) => {
      calls.push(url);
      if (url === "/api/auth/refresh") {
        return json({ user, accessToken: "access-2" });
      }
      if (url === "/api/auth/me") {
        attempts += 1;
        if (attempts === 1) return json({ error: "Invalid or expired access token" }, 401);
        return json({ user });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    const result = await api.getMe();

    expect(result.user).toEqual(user);
    expect(calls).toEqual(["/api/auth/me", "/api/auth/refresh", "/api/auth/me"]);
    expect(api.getAccessToken()).toBe("access-2");
    expect(headerOf(vi.mocked(fetch).mock.calls[2], "Authorization")).toBe("Bearer access-2");
  });

  it("shares a single refresh across concurrent requests and StrictMode double restore", async () => {
    await login();
    let resolveRefresh!: (response: Response) => void;
    const refreshGate = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    let refreshCount = 0;
    stubFetch((url, init) => {
      if (url === "/api/auth/refresh") {
        refreshCount += 1;
        return refreshGate;
      }
      if (url === "/api/auth/me") {
        return headerOf([url, init], "Authorization") === "Bearer access-2"
          ? json({ user })
          : json({ error: "Invalid or expired access token" }, 401);
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    const requests = [api.getMe(), api.getMe(), api.getMe()];
    const restores = [api.restoreSession(), api.restoreSession()];
    expect(refreshCount).toBe(1);

    resolveRefresh(json({ user, accessToken: "access-2" }));
    const results = await Promise.all([...requests, ...restores]);

    expect(refreshCount).toBe(1);
    expect(results.slice(0, 3)).toEqual([{ user }, { user }, { user }]);
    expect(results.slice(3)).toEqual([
      { user, accessToken: "access-2" },
      { user, accessToken: "access-2" },
    ]);
  });

  it("does not loop when the replayed request is still 401", async () => {
    await login();
    let refreshCount = 0;
    let meAttempts = 0;
    stubFetch((url) => {
      if (url === "/api/auth/refresh") {
        refreshCount += 1;
        return json({ user, accessToken: "access-2" });
      }
      meAttempts += 1;
      return json({ error: "Invalid or expired access token" }, 401);
    });

    await expect(api.getMe()).rejects.toMatchObject({
      status: 401,
      message: "Invalid or expired access token",
    });

    expect(refreshCount).toBe(1);
    expect(meAttempts).toBe(2);
    expect(api.getAccessToken()).toBeNull();
  });

  it("notifies session loss once and avoids repeated refresh attempts after failure", async () => {
    await login();
    const onLost = vi.fn();
    api.onSessionLost(onLost);
    let refreshCount = 0;
    stubFetch((url) => {
      if (url === "/api/auth/refresh") {
        refreshCount += 1;
        return json({ error: "Missing refresh token" }, 401);
      }
      return json({ error: "Invalid or expired access token" }, 401);
    });

    await expect(api.getMe()).rejects.toBeInstanceOf(api.ApiError);
    await expect(api.getMe()).rejects.toBeInstanceOf(api.ApiError);

    expect(refreshCount).toBe(1);
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(api.getAccessToken()).toBeNull();
  });

  it("never refreshes on auth endpoints", async () => {
    let refreshCount = 0;
    stubFetch((url) => {
      if (url === "/api/auth/refresh") refreshCount += 1;
      if (url === "/api/auth/logout") return new Response(null, { status: 204 });
      return json({ error: "Invalid credentials" }, 401);
    });

    await expect(
      api.login({ identifier: "player_one", password: "wrong" }),
    ).rejects.toMatchObject({ status: 401, message: "Invalid credentials" });
    await expect(api.logout()).resolves.toBeUndefined();

    expect(refreshCount).toBe(0);
  });

  it("exposes server error messages and validation details", async () => {
    const details = { fieldErrors: { username: ["This username is already taken"] } };
    stubFetch(() => json({ error: "Invalid data", details }, 400));

    await expect(
      api.register({ username: "player_one", email: "player@example.com", password: "correct-horse" }),
    ).rejects.toMatchObject({ status: 400, message: "Invalid data", details });
    expect(api.getAccessToken()).toBeNull();
  });

  it("clears the access token on logout, including when the request fails", async () => {
    await login();
    stubFetch(() => new Response(null, { status: 204 }));
    await api.logout();
    expect(api.getAccessToken()).toBeNull();

    await login();
    stubFetch(() => {
      throw new Error("Network down");
    });
    await expect(api.logout()).rejects.toThrow("Network down");
    expect(api.getAccessToken()).toBeNull();
  });

  it("reads the clear date and updates weekly hours with authenticated requests", async () => {
    await login();
    const clearDate = {
      clearDate: "2026-11-10",
      remainingHours: 120,
      weeklyHours: 10,
      gameCount: 12,
      estimatedGameCount: 4,
    };
    const fetchMock = stubFetch((url) => {
      if (url === "/api/stats/clear-date") return json(clearDate);
      if (url === "/api/users/me") return json({ user: { ...user, weeklyHours: 12.5 } });
      throw new Error(`Unexpected request: ${url}`);
    });

    await expect(api.getClearDate()).resolves.toEqual(clearDate);
    await expect(api.updateMe({ weeklyHours: 12.5 })).resolves.toMatchObject({
      user: { weeklyHours: 12.5 },
    });
    expect(headerOf(fetchMock.mock.calls[1], "Authorization")).toBe("Bearer access-1");
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ weeklyHours: 12.5 }));
  });

  it("exposes server validation errors when updating weekly hours", async () => {
    await login();
    stubFetch(() => json({ error: "weeklyHours must be <= 168" }, 400));

    await expect(api.updateMe({ weeklyHours: 200 })).rejects.toMatchObject({
      status: 400,
      message: "weeklyHours must be <= 168",
    });
  });

  it("searches RAWG games and creates entries with the expected payloads", async () => {
    await login();
    const searchBody = {
      results: [
        {
          rawgId: 3328,
          slug: "zelda",
          name: "Zelda",
          coverUrl: null,
          released: "2017-03-03",
          rating: 4.5,
          metacritic: 97,
          playtimeHours: 38,
          genres: ["Adventure"],
          platforms: ["Switch"],
          entryId: null,
        },
      ],
      total: 1,
      page: 1,
      hasNext: false,
    };
    const entry = { id: "1", status: "backlog", hoursPlayed: 0, game: { rawgId: 3328 } };
    const fetchMock = stubFetch((url) => {
      if (url === "/api/games/search?q=zelda%20breath&page=2") return json(searchBody);
      if (url === "/api/entries") return json({ entry }, 201);
      throw new Error(`Unexpected request: ${url}`);
    });

    await expect(api.searchGames("zelda breath", 2)).resolves.toEqual(searchBody);
    await expect(api.createEntry({ rawgId: 3328 })).resolves.toEqual({ entry });
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("POST");
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ rawgId: 3328 }));
  });

  it("surfaces RAWG unavailability and duplicate entry errors", async () => {
    await login();
    stubFetch((url) =>
      url.startsWith("/api/games/search")
        ? json({ error: "Game search is not configured: RAWG_API_KEY is missing" }, 503)
        : json({ error: "This game is already in your list" }, 409),
    );

    await expect(api.searchGames("zelda")).rejects.toMatchObject({ status: 503 });
    await expect(api.createEntry({ rawgId: 3328 })).rejects.toMatchObject({
      status: 409,
      message: "This game is already in your list",
    });
  });

  it("lists, updates and deletes backlog entries", async () => {
    await login();
    const listBody = {
      entries: [
        {
          id: "42",
          status: "backlog",
          rating: null,
          hoursPlayed: 0,
          review: null,
          platform: null,
          startedAt: null,
          completedAt: null,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          game: {
            rawgId: 3328,
            name: "Zelda",
            coverUrl: null,
            platforms: ["Switch"],
          },
        },
      ],
      total: 45,
      page: 2,
      limit: 20,
    };
    const updated = { ...listBody.entries[0], platform: "Switch", hoursPlayed: 3.5 };
    const fetchMock = stubFetch((url, init) => {
      if (url === "/api/entries?status=backlog&page=2&limit=20") return json(listBody);
      if (url === "/api/entries/42" && !init?.method) return json({ entry: updated });
      if (url === "/api/entries/42" && init?.method === "PATCH") return json({ entry: updated });
      if (url === "/api/entries/42" && init?.method === "DELETE") return new Response(null, { status: 204 });
      throw new Error(`Unexpected request: ${url} ${init?.method}`);
    });

    await expect(api.listEntries({ status: "backlog", page: 2, limit: 20 })).resolves.toEqual(listBody);
    await expect(api.getEntry("42")).resolves.toEqual({ entry: updated });
    await expect(api.updateEntry("42", { platform: "Switch", hoursPlayed: 3.5 })).resolves.toEqual({
      entry: updated,
    });
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe("PATCH");
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({ platform: "Switch", hoursPlayed: 3.5 }),
    );
    await expect(api.deleteEntry("42")).resolves.toBeUndefined();
  });

  it("exposes server messages on failed entry updates", async () => {
    await login();
    stubFetch(() => json({ error: "completedAt cannot be before startedAt" }, 400));

    await expect(api.updateEntry("42", { hoursPlayed: 99999 })).rejects.toMatchObject({
      status: 400,
      message: "completedAt cannot be before startedAt",
    });
  });

  it("suggests a roulette game with optional platform and surfaces empty results", async () => {
    await login();
    const suggestion = {
      entry: { id: "42", status: "playing", platform: "Switch", game: { rawgId: 3328, name: "Zelda" } },
      remainingHours: 18.5,
      isEstimate: false,
    };
    const fetchMock = stubFetch((url) => {
      if (url === "/api/roulette?hours=2&platform=Switch") return json(suggestion);
      if (url === "/api/roulette?hours=5") return json({ error: "No game to suggest" }, 404);
      throw new Error(`Unexpected request: ${url}`);
    });

    await expect(api.getRoulette({ hours: 2, platform: "Switch" })).resolves.toEqual(suggestion);
    await expect(api.getRoulette({ hours: 5 })).rejects.toMatchObject({
      status: 404,
      message: "No game to suggest",
    });
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBeUndefined();
  });
});
