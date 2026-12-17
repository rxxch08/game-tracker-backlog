import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { pool, query } from "../db/pool.js";
import {
  bearer,
  createSuffix,
  mockRawg,
  rawgCalls,
  registerUser,
  type RawgFixture,
  type TestUser,
} from "../test/helpers.js";

const app = createApp();
const suffix = createSuffix();

// Fake RAWG ids live in their own range so cleanup never touches real cached games
const ID_RANGE_START = 9_100_000;
const CATALOG: RawgFixture[] = [
  {
    id: 9_100_001,
    slug: "searchable-saga",
    name: "Searchable Saga",
    released: "2021-03-04",
    background_image: "https://example.com/saga.jpg",
    rating: 4.2,
    metacritic: 88,
    playtime: 25,
    genres: [{ name: "RPG" }],
    platforms: [{ platform: { name: "PC" } }, { platform: { name: "Nintendo Switch" } }],
  },
  // RAWG uses 0 and null for missing data
  { id: 9_100_002, slug: "searchable-sprint", name: "Searchable Sprint", rating: 0, playtime: 0 },
];

describe("games API", () => {
  let user: TestUser;
  let other: TestUser;
  let fetchSpy: ReturnType<typeof mockRawg>;

  beforeAll(async () => {
    fetchSpy = mockRawg(CATALOG);
    user = await registerUser(app, `gamer_${suffix}`);
    other = await registerUser(app, `gamer_${suffix}_b`);
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username LIKE $1", [`gamer_${suffix}%`]);
    await query("DELETE FROM games WHERE rawg_id >= $1 AND rawg_id < $2", [
      ID_RANGE_START,
      ID_RANGE_START + 100_000,
    ]);
    vi.restoreAllMocks();
    await pool.end();
  });

  it("requires authentication", async () => {
    const res = await request(app).get("/api/games/search?q=saga");
    expect(res.status).toBe(401);
  });

  it.each([
    ["a missing query", "/api/games/search"],
    ["a one-character query", "/api/games/search?q=a"],
    ["page 0", "/api/games/search?q=saga&page=0"],
    ["a non-numeric page", "/api/games/search?q=saga&page=abc"],
  ])("rejects %s with 400", async (_label, url) => {
    const res = await request(app).get(url).set("Authorization", bearer(user));
    expect(res.status).toBe(400);
  });

  it("returns normalized results", async () => {
    const res = await request(app)
      .get("/api/games/search?q=searchable")
      .set("Authorization", bearer(user));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, page: 1, hasNext: false });

    const saga = res.body.results.find((game: { rawgId: number }) => game.rawgId === 9_100_001);
    expect(saga).toEqual({
      rawgId: 9_100_001,
      slug: "searchable-saga",
      name: "Searchable Saga",
      coverUrl: "https://example.com/saga.jpg",
      released: "2021-03-04",
      rating: 4.2,
      metacritic: 88,
      playtimeHours: 25,
      genres: ["RPG"],
      platforms: ["PC", "Nintendo Switch"],
      entryId: null,
    });

    // Missing or zero values become null instead of misleading zeros
    const sprint = res.body.results.find((game: { rawgId: number }) => game.rawgId === 9_100_002);
    expect(sprint).toMatchObject({
      coverUrl: null,
      released: null,
      rating: null,
      metacritic: null,
      playtimeHours: null,
      genres: [],
      platforms: [],
    });
  });

  it("never sends the API key to the client", async () => {
    const res = await request(app)
      .get("/api/games/search?q=searchable")
      .set("Authorization", bearer(user));
    expect(JSON.stringify(res.body)).not.toContain("test-rawg-key");
  });

  it("forwards the page number to RAWG", async () => {
    await request(app).get("/api/games/search?q=pagetest&page=3").set("Authorization", bearer(user));
    const call = rawgCalls(fetchSpy).find((url) => url.searchParams.get("search") === "pagetest");
    expect(call?.searchParams.get("page")).toBe("3");
    expect(call?.searchParams.get("key")).toBe("test-rawg-key");
  });

  it("caches identical searches, ignoring case", async () => {
    const countSearches = () =>
      rawgCalls(fetchSpy).filter((url) => url.searchParams.get("search")?.toLowerCase() === "cachedquery")
        .length;

    await request(app).get("/api/games/search?q=cachedquery").set("Authorization", bearer(user));
    await request(app).get("/api/games/search?q=CachedQuery").set("Authorization", bearer(other));
    expect(countSearches()).toBe(1);
  });

  it("flags games already in the user's list with their entryId", async () => {
    const created = await request(app)
      .post("/api/entries")
      .set("Authorization", bearer(user))
      .send({ rawgId: 9_100_001 });
    expect(created.status).toBe(201);

    const mine = await request(app)
      .get("/api/games/search?q=searchable&page=1")
      .set("Authorization", bearer(user));
    const flagged = mine.body.results.find((game: { rawgId: number }) => game.rawgId === 9_100_001);
    expect(flagged.entryId).toBe(created.body.entry.id);

    // Another user must not see it as owned
    const theirs = await request(app)
      .get("/api/games/search?q=searchable")
      .set("Authorization", bearer(other));
    const notFlagged = theirs.body.results.find((game: { rawgId: number }) => game.rawgId === 9_100_001);
    expect(notFlagged.entryId).toBeNull();
  });

  it("returns 502 when RAWG answers with an error", async () => {
    fetchSpy.mockResolvedValueOnce(new Response("boom", { status: 500 }));
    const res = await request(app)
      .get("/api/games/search?q=brokenupstream")
      .set("Authorization", bearer(user));
    expect(res.status).toBe(502);
  });

  it("returns 502 when RAWG is unreachable", async () => {
    fetchSpy.mockRejectedValueOnce(new TypeError("fetch failed"));
    const res = await request(app)
      .get("/api/games/search?q=unreachableupstream")
      .set("Authorization", bearer(user));
    expect(res.status).toBe(502);
  });
});