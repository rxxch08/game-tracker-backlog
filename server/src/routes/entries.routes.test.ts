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

const ID_RANGE_START = 9_200_000;
const ALPHA = 9_200_001;
const BETA = 9_200_002;
const ZETA = 9_200_003;
const UNKNOWN = 9_299_999;

const CATALOG: RawgFixture[] = [
  {
    id: ALPHA,
    slug: "test-quest-alpha",
    name: "Test Quest Alpha",
    released: "2020-05-01",
    background_image: "https://example.com/alpha.jpg",
    rating: 4.5,
    metacritic: 90,
    playtime: 40,
    genres: [{ name: "RPG" }, { name: "Adventure" }],
    platforms: [{ platform: { name: "PC" } }, { platform: { name: "PlayStation 5" } }],
  },
  { id: BETA, slug: "test-quest-beta", name: "Test Quest Beta", playtime: 12, genres: [{ name: "Action" }] },
  { id: ZETA, slug: "zeta-racer", name: "Zeta Racer", genres: [{ name: "Racing" }] },
];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

describe("entries API", () => {
  let owner: TestUser;
  let stranger: TestUser;
  let fetchSpy: ReturnType<typeof mockRawg>;
  const entryIds: Record<string, string> = {};

  const auth = (user: TestUser) => ({ Authorization: bearer(user) });

  beforeAll(async () => {
    fetchSpy = mockRawg(CATALOG);
    owner = await registerUser(app, `owner_${suffix}`);
    stranger = await registerUser(app, `stranger_${suffix}`);
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username LIKE $1 OR username LIKE $2", [
      `owner_${suffix}%`,
      `stranger_${suffix}%`,
    ]);
    await query("DELETE FROM games WHERE rawg_id >= $1 AND rawg_id < $2", [
      ID_RANGE_START,
      ID_RANGE_START + 100_000,
    ]);
    vi.restoreAllMocks();
    await pool.end();
  });

  it.each([
    ["GET", "/api/entries"],
    ["POST", "/api/entries"],
    ["GET", "/api/entries/1"],
    ["PATCH", "/api/entries/1"],
    ["DELETE", "/api/entries/1"],
  ])("requires authentication on %s %s", async (method, url) => {
    const res = await request(app)[method.toLowerCase() as "get" | "post" | "patch" | "delete"](url);
    expect(res.status).toBe(401);
  });

  describe("POST /api/entries", () => {
    it("adds a game to the backlog with data fetched from RAWG", async () => {
      const res = await request(app).post("/api/entries").set(auth(owner)).send({ rawgId: ALPHA });

      expect(res.status).toBe(201);
      expect(res.body.entry).toMatchObject({
        status: "backlog",
        rating: null,
        hoursPlayed: 0,
        review: null,
        platform: null,
        startedAt: null,
        completedAt: null,
        game: {
          rawgId: ALPHA,
          name: "Test Quest Alpha",
          coverUrl: "https://example.com/alpha.jpg",
          released: "2020-05-01",
          rating: 4.5,
          metacritic: 90,
          playtimeHours: 40,
          genres: ["RPG", "Adventure"],
          platforms: ["PC", "PlayStation 5"],
        },
      });
      entryIds.alpha = res.body.entry.id;
    });

    it("reuses the cached game instead of calling RAWG again", async () => {
      const detailCalls = () =>
        rawgCalls(fetchSpy).filter((url) => url.pathname === `/api/games/${ALPHA}`).length;
      // Compare before/after inside this test: mock call counters are reset between tests
      const callsBefore = detailCalls();

      const res = await request(app)
        .post("/api/entries")
        .set(auth(stranger))
        .send({ rawgId: ALPHA, status: "playing" });
      expect(res.status).toBe(201);
      expect(detailCalls()).toBe(callsBefore);

      // Starting a game fills startedAt automatically
      expect(res.body.entry.startedAt).toMatch(DATE_PATTERN);
      expect(res.body.entry.completedAt).toBeNull();
      entryIds.strangerAlpha = res.body.entry.id;
    });

    it("rejects a duplicate with 409", async () => {
      const res = await request(app).post("/api/entries").set(auth(owner)).send({ rawgId: ALPHA });
      expect(res.status).toBe(409);
    });

    it("returns 404 when RAWG does not know the game", async () => {
      const res = await request(app).post("/api/entries").set(auth(owner)).send({ rawgId: UNKNOWN });
      expect(res.status).toBe(404);
    });

    it.each([
      ["a missing rawgId", {}],
      ["a string rawgId", { rawgId: "123" }],
      ["a negative rawgId", { rawgId: -5 }],
      ["an unknown status", { rawgId: BETA, status: "nope" }],
      ["an empty platform", { rawgId: BETA, platform: "" }],
    ])("rejects %s with 400", async (_label, body) => {
      const res = await request(app).post("/api/entries").set(auth(owner)).send(body);
      expect(res.status).toBe(400);
    });

    it("fills both dates when the game is added as completed", async () => {
      const res = await request(app)
        .post("/api/entries")
        .set(auth(owner))
        .send({ rawgId: BETA, status: "completed" });
      expect(res.status).toBe(201);
      expect(res.body.entry.startedAt).toMatch(DATE_PATTERN);
      expect(res.body.entry.completedAt).toMatch(DATE_PATTERN);
      entryIds.beta = res.body.entry.id;
    });

    it("stores the platform when provided", async () => {
      const res = await request(app)
        .post("/api/entries")
        .set(auth(owner))
        .send({ rawgId: ZETA, status: "dropped", platform: "PC" });
      expect(res.status).toBe(201);
      expect(res.body.entry).toMatchObject({ status: "dropped", platform: "PC" });
      entryIds.zeta = res.body.entry.id;
    });
  });

  describe("GET /api/entries", () => {
    const names = (res: request.Response) => res.body.entries.map((e: { game: { name: string } }) => e.game.name);

    it("lists only the entries of the current user", async () => {
      const mine = await request(app).get("/api/entries").set(auth(owner));
      expect(mine.status).toBe(200);
      expect(mine.body).toMatchObject({ total: 3, page: 1, limit: 50 });
      expect(mine.body.entries).toHaveLength(3);

      const theirs = await request(app).get("/api/entries").set(auth(stranger));
      expect(theirs.body.total).toBe(1);
    });

    it("filters by status", async () => {
      const res = await request(app).get("/api/entries?status=completed").set(auth(owner));
      expect(names(res)).toEqual(["Test Quest Beta"]);
    });

    it("filters by genre", async () => {
      const res = await request(app).get("/api/entries?genre=RPG").set(auth(owner));
      expect(names(res)).toEqual(["Test Quest Alpha"]);
    });

    it("filters by platform", async () => {
      const res = await request(app).get("/api/entries?platform=PC").set(auth(owner));
      expect(names(res)).toEqual(["Zeta Racer"]);
    });

    it("searches by name, case-insensitively", async () => {
      const res = await request(app).get("/api/entries?q=QUEST&sort=name&order=asc").set(auth(owner));
      expect(names(res)).toEqual(["Test Quest Alpha", "Test Quest Beta"]);
    });

    it("treats % and _ in the search text literally", async () => {
      const percent = await request(app).get("/api/entries?q=%25").set(auth(owner));
      expect(percent.body.total).toBe(0);
      const underscore = await request(app).get("/api/entries?q=_").set(auth(owner));
      expect(underscore.body.total).toBe(0);
    });

    it("sorts by name in both directions", async () => {
      const asc = await request(app).get("/api/entries?sort=name&order=asc").set(auth(owner));
      expect(names(asc)).toEqual(["Test Quest Alpha", "Test Quest Beta", "Zeta Racer"]);
      const desc = await request(app).get("/api/entries?sort=name&order=desc").set(auth(owner));
      expect(names(desc)).toEqual(["Zeta Racer", "Test Quest Beta", "Test Quest Alpha"]);
    });

    it("paginates", async () => {
      const first = await request(app).get("/api/entries?sort=name&order=asc&limit=2&page=1").set(auth(owner));
      expect(names(first)).toEqual(["Test Quest Alpha", "Test Quest Beta"]);
      expect(first.body.total).toBe(3);

      const second = await request(app).get("/api/entries?sort=name&order=asc&limit=2&page=2").set(auth(owner));
      expect(names(second)).toEqual(["Zeta Racer"]);
    });

    it.each([
      ["an unknown status", "status=nope"],
      ["an unknown sort field", "sort=password"],
      ["a limit over 100", "limit=1000"],
      ["page 0", "page=0"],
    ])("rejects %s with 400", async (_label, queryString) => {
      const res = await request(app).get(`/api/entries?${queryString}`).set(auth(owner));
      expect(res.status).toBe(400);
    });
  });

  describe("GET /api/entries/:id", () => {
    it("returns the entry to its owner", async () => {
      const res = await request(app).get(`/api/entries/${entryIds.alpha}`).set(auth(owner));
      expect(res.status).toBe(200);
      expect(res.body.entry.game.name).toBe("Test Quest Alpha");
    });

    it("returns 404 for someone else's entry", async () => {
      const res = await request(app).get(`/api/entries/${entryIds.alpha}`).set(auth(stranger));
      expect(res.status).toBe(404);
    });

    it("returns 400 for a malformed id", async () => {
      const res = await request(app).get("/api/entries/abc").set(auth(owner));
      expect(res.status).toBe(400);
    });
  });

  describe("PATCH /api/entries/:id", () => {
    const patch = (user: TestUser, id: string, body: unknown) =>
      request(app).patch(`/api/entries/${id}`).set(auth(user)).send(body as object);

    it("updates rating, hours and review", async () => {
      const res = await patch(owner, entryIds.alpha!, { rating: 9, hoursPlayed: 12.5, review: "Great" });
      expect(res.status).toBe(200);
      expect(res.body.entry).toMatchObject({ rating: 9, hoursPlayed: 12.5, review: "Great", status: "backlog" });
    });

    it("clears a nullable field with null", async () => {
      const res = await patch(owner, entryIds.alpha!, { rating: null, review: null });
      expect(res.body.entry).toMatchObject({ rating: null, review: null });
    });

    it("fills the dates automatically when the status changes", async () => {
      const playing = await patch(owner, entryIds.alpha!, { status: "playing" });
      expect(playing.body.entry.startedAt).toMatch(DATE_PATTERN);
      expect(playing.body.entry.completedAt).toBeNull();
      const startedAt = playing.body.entry.startedAt;

      const completed = await patch(owner, entryIds.alpha!, { status: "completed" });
      expect(completed.body.entry.completedAt).toMatch(DATE_PATTERN);
      // The original start date is kept
      expect(completed.body.entry.startedAt).toBe(startedAt);
    });

    it("keeps explicit dates instead of overwriting them", async () => {
      const res = await patch(owner, entryIds.zeta!, {
        status: "completed",
        startedAt: "2021-01-01",
        completedAt: "2021-01-02",
      });
      expect(res.body.entry).toMatchObject({
        status: "completed",
        startedAt: "2021-01-01",
        completedAt: "2021-01-02",
      });
    });

    it.each([
      ["a rating above 10", { rating: 11 }],
      ["a rating of 0", { rating: 0 }],
      ["a fractional rating", { rating: 7.5 }],
      ["negative hours", { hoursPlayed: -1 }],
      ["an unknown status", { status: "nope" }],
      ["an invalid date", { startedAt: "2021-13-45" }],
      ["a completion date before the start date", { startedAt: "2021-05-02", completedAt: "2021-05-01" }],
      ["an empty body", {}],
      ["an unknown field", { userId: "1" }],
    ])("rejects %s with 400", async (_label, body) => {
      const res = await patch(owner, entryIds.alpha!, body);
      expect(res.status).toBe(400);
    });

    it("returns 404 and changes nothing on someone else's entry", async () => {
      const res = await patch(stranger, entryIds.alpha!, { rating: 1 });
      expect(res.status).toBe(404);

      const check = await request(app).get(`/api/entries/${entryIds.alpha}`).set(auth(owner));
      expect(check.body.entry.rating).toBeNull();
    });

    describe("date consistency", () => {
      const setCompletedDates = async (startedAt: string, completedAt: string) => {
        const res = await patch(owner, entryIds.zeta!, {
          status: "completed",
          startedAt,
          completedAt,
        });
        expect(res.status).toBe(200);
      };

      const seedDates = async (
        id: string,
        status: string,
        startedAt: string | null,
        completedAt: string | null,
      ) => {
        await query(
          "UPDATE entries SET status = $1, started_at = $2, completed_at = $3 WHERE id = $4",
          [status, startedAt, completedAt, id],
        );
      };

      const getDates = async (id: string) => {
        const res = await request(app).get(`/api/entries/${id}`).set(auth(owner));
        expect(res.status).toBe(200);
        return { startedAt: res.body.entry.startedAt, completedAt: res.body.entry.completedAt };
      };

      it("rejects a startedAt later than the stored completedAt with 400", async () => {
        await setCompletedDates("2021-01-01", "2021-01-02");
        const res = await patch(owner, entryIds.zeta!, { startedAt: "2021-01-03" });
        expect(res.status).toBe(400);
        expect(await getDates(entryIds.zeta!)).toEqual({
          startedAt: "2021-01-01",
          completedAt: "2021-01-02",
        });
      });

      it("rejects a completedAt earlier than the stored startedAt with 400", async () => {
        await setCompletedDates("2021-01-01", "2021-01-02");
        const res = await patch(owner, entryIds.zeta!, { completedAt: "2020-12-31" });
        expect(res.status).toBe(400);
        expect(await getDates(entryIds.zeta!)).toEqual({
          startedAt: "2021-01-01",
          completedAt: "2021-01-02",
        });
      });

      it("rejects an auto-filled completedAt earlier than an explicit startedAt with 400", async () => {
        const setup = await patch(owner, entryIds.zeta!, {
          status: "backlog",
          startedAt: "2099-01-01",
          completedAt: null,
        });
        expect(setup.status).toBe(200);

        const res = await patch(owner, entryIds.zeta!, { status: "completed" });
        expect(res.status).toBe(400);
        expect(await getDates(entryIds.zeta!)).toEqual({
          startedAt: "2099-01-01",
          completedAt: null,
        });
      });

      it("rejects an auto-filled startedAt later than the stored completedAt with 400", async () => {
        await seedDates(entryIds.beta!, "backlog", null, "2021-01-02");
        const res = await patch(owner, entryIds.beta!, { status: "playing" });
        expect(res.status).toBe(400);
        expect(await getDates(entryIds.beta!)).toEqual({
          startedAt: null,
          completedAt: "2021-01-02",
        });
      });

      it("clears completedAt when leaving completed, but keeps an explicit value", async () => {
        await setCompletedDates("2021-01-01", "2021-01-02");

        const explicit = await patch(owner, entryIds.zeta!, {
          status: "playing",
          completedAt: "2021-01-05",
        });
        expect(explicit.status).toBe(200);
        expect(explicit.body.entry).toMatchObject({
          status: "playing",
          startedAt: "2021-01-01",
          completedAt: "2021-01-05",
        });

        await setCompletedDates("2021-01-01", "2021-01-02");
        const cleared = await patch(owner, entryIds.zeta!, { status: "backlog" });
        expect(cleared.status).toBe(200);
        expect(cleared.body.entry).toMatchObject({
          status: "backlog",
          startedAt: "2021-01-01",
          completedAt: null,
        });
      });

      it("does not clear completedAt when the stored status is not completed", async () => {
        await seedDates(entryIds.beta!, "backlog", "2021-01-01", "2021-01-02");
        const res = await patch(owner, entryIds.beta!, { status: "playing" });
        expect(res.status).toBe(200);
        expect(res.body.entry).toMatchObject({
          status: "playing",
          startedAt: "2021-01-01",
          completedAt: "2021-01-02",
        });
      });

      it("ignores inconsistent stored dates when the request does not touch status or dates", async () => {
        await seedDates(entryIds.beta!, "backlog", "2021-05-02", "2021-05-01");
        const res = await patch(owner, entryIds.beta!, {
          rating: 8,
          review: "Still good",
          platform: "PC",
          hoursPlayed: 3.5,
        });
        expect(res.status).toBe(200);
        expect(res.body.entry).toMatchObject({
          rating: 8,
          review: "Still good",
          platform: "PC",
          hoursPlayed: 3.5,
          startedAt: "2021-05-02",
          completedAt: "2021-05-01",
        });
      });
    });
  });

  describe("DELETE /api/entries/:id", () => {
    it("returns 404 for someone else's entry and keeps it", async () => {
      const res = await request(app).delete(`/api/entries/${entryIds.beta}`).set(auth(stranger));
      expect(res.status).toBe(404);
      const check = await request(app).get(`/api/entries/${entryIds.beta}`).set(auth(owner));
      expect(check.status).toBe(200);
    });

    it("deletes the entry of its owner", async () => {
      const res = await request(app).delete(`/api/entries/${entryIds.beta}`).set(auth(owner));
      expect(res.status).toBe(204);

      const after = await request(app).get(`/api/entries/${entryIds.beta}`).set(auth(owner));
      expect(after.status).toBe(404);
      const again = await request(app).delete(`/api/entries/${entryIds.beta}`).set(auth(owner));
      expect(again.status).toBe(404);
    });

    it("lets the game be added again after deletion", async () => {
      const res = await request(app).post("/api/entries").set(auth(owner)).send({ rawgId: BETA });
      expect(res.status).toBe(201);
    });
  });
});