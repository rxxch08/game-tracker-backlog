import type { Express } from "express";
import request from "supertest";
import { vi } from "vitest";

export type TestUser = { id: string; username: string; accessToken: string };

// Short unique suffix so test users never collide with real data or with other test files
export const createSuffix = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const registerUser = async (app: Express, username: string): Promise<TestUser> => {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ username, email: `${username}@example.com`, password: "correct-horse-battery" });
  if (res.status !== 201) {
    throw new Error(`Test user registration failed with status ${res.status}`);
  }
  return { id: res.body.user.id, username, accessToken: res.body.accessToken };
};

export const bearer = (user: TestUser) => `Bearer ${user.accessToken}`;

// Minimal RAWG game payload, same field names as the real API
export type RawgFixture = {
  id: number;
  slug: string;
  name: string;
  released?: string;
  background_image?: string;
  rating?: number;
  metacritic?: number;
  playtime?: number;
  genres?: { name: string }[];
  platforms?: { platform: { name: string } }[];
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Replaces global fetch with a fake RAWG. supertest does not use fetch, so API calls are unaffected.
export const mockRawg = (catalog: RawgFixture[]) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    const detail = url.pathname.match(/^\/api\/games\/(\d+)$/);

    if (detail) {
      const game = catalog.find((item) => item.id === Number(detail[1]));
      return game ? jsonResponse(game) : jsonResponse({ detail: "Not found." }, 404);
    }

    if (url.pathname === "/api/games") {
      const search = (url.searchParams.get("search") ?? "").toLowerCase();
      const results = catalog.filter((item) => item.name.toLowerCase().includes(search));
      return jsonResponse({ count: results.length, next: null, results });
    }

    return jsonResponse({ detail: "Not found." }, 404);
  });

// URLs of every RAWG call made so far, to assert caching behavior
export const rawgCalls = (spy: ReturnType<typeof mockRawg>) =>
  spy.mock.calls.map(([input]) => new URL(String(input)));