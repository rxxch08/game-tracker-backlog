import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { DEFAULT_PLAYTIME_HOURS } from "../config/backlog.js";
import { pool, query } from "../db/pool.js";
import {
  bearer,
  createSuffix,
  mockRawg,
  registerUser,
  type RawgFixture,
  type TestUser,
} from "../test/helpers.js";

const app = createApp();
const suffix = createSuffix();

const ID_RANGE_START = 9_400_000;
const ID_RANGE_END = 9_500_000;
const LONG = 9_400_001;
const MEDIUM = 9_400_002;
const SHORT = 9_400_003;
const NO_DATA = 9_400_004;
const DONE = 9_400_005;
const DROPPED = 9_400_006;

const CATALOG: RawgFixture[] = [
  { id: LONG, slug: "roulette-long", name: "Roulette Long", playtime: 30 },
  { id: MEDIUM, slug: "roulette-medium", name: "Roulette Medium", playtime: 20 },
  { id: SHORT, slug: "roulette-short", name: "Roulette Short", playtime: 10 },
  { id: NO_DATA, slug: "roulette-no-data", name: "Roulette No Data" },
  { id: DONE, slug: "roulette-done", name: "Roulette Done", playtime: 10 },
  { id: DROPPED, slug: "roulette-dropped", name: "Roulette Dropped", playtime: 10 },
];

type AddOptions = { hoursPlayed?: number; platform?: string };

describe("roulette API", () => {
  let user: TestUser;
  let other: TestUser;

  const auth = (u: TestUser) => ({ Authorization: bearer(u) });
  const suggest = (u: TestUser, queryString: string) =>
    request(app).get(`/api/roulette?${queryString}`).set(auth(u));

  const add = async (
    u: TestUser,
    rawgId: number,
    status: string,
    options: AddOptions = {},
  ): Promise<string> => {
    const created = await request(app)
      .post("/api/entries")
      .set(auth(u))
      .send({ rawgId, status, ...(options.platform ? { platform: options.platform } : {}) });
    expect(created.status).toBe(201);
    const id = created.body.entry.id as string;
    if (options.hoursPlayed !== undefined && options.hoursPlayed > 0) {
      const updated = await request(app)
        .patch(`/api/entries/${id}`)
        .set(auth(u))
        .send({ hoursPlayed: options.hoursPlayed });
      expect(updated.status).toBe(200);
    }
    return id;
  };

  beforeAll(async () => {
    mockRawg(CATALOG);
    user = await registerUser(app, `roulette_${suffix}`);
    other = await registerUser(app, `r_other_${suffix}`);
  });

  beforeEach(async () => {
    await query("DELETE FROM entries WHERE user_id IN ($1, $2)", [user.id, other.id]);
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username IN ($1, $2)", [user.username, other.username]);
    await query("DELETE FROM games WHERE rawg_id >= $1 AND rawg_id < $2", [
      ID_RANGE_START,
      ID_RANGE_END,
    ]);
    vi.restoreAllMocks();
    await pool.end();
  });

  it("requires authentication", async () => {
    const res = await request(app).get("/api/roulette?hours=2");
    expect(res.status).toBe(401);
  });

  it.each(["", "hours=0", "hours=-1", "hours=25", "hours=abc", "hours=2&platform="])(
    "rejects invalid query parameters (%s)",
    async (queryString) => {
      const res = await suggest(user, queryString);
      expect(res.status).toBe(400);
    },
  );

  it("returns 404 when the user has no candidate", async () => {
    const empty = await suggest(user, "hours=2");
    expect(empty.status).toBe(404);

    await add(user, DONE, "completed");
    await add(user, DROPPED, "dropped");
    const finished = await suggest(user, "hours=2");
    expect(finished.status).toBe(404);
  });

  it("ignores other users' entries", async () => {
    await add(other, LONG, "playing");
    await add(other, SHORT, "backlog");

    const res = await suggest(user, "hours=2");
    expect(res.status).toBe(404);
  });

  it("prioritizes playing games over backlog games", async () => {
    await add(user, LONG, "playing");
    await add(user, NO_DATA, "playing");
    await add(user, SHORT, "backlog");
    await add(user, MEDIUM, "backlog", { hoursPlayed: 18 });

    const res = await suggest(user, "hours=2");
    expect(res.status).toBe(200);
    expect(res.body.entry.status).toBe("playing");
    expect([LONG, NO_DATA]).toContain(res.body.entry.game.rawgId);
    expect(res.body.remainingHours).toBe(
      res.body.entry.game.rawgId === LONG ? 30 : DEFAULT_PLAYTIME_HOURS,
    );
    expect(res.body.isEstimate).toBe(res.body.entry.game.rawgId === NO_DATA);
  });

  it("picks a backlog game that fits in the available hours before any longer one", async () => {
    await add(user, SHORT, "backlog", { hoursPlayed: 8 });
    await add(user, MEDIUM, "backlog", { hoursPlayed: 18 });
    await add(user, LONG, "backlog");
    await add(user, NO_DATA, "backlog");

    const res = await suggest(user, "hours=2");
    expect(res.status).toBe(200);
    expect(res.body.entry.status).toBe("backlog");
    expect([SHORT, MEDIUM]).toContain(res.body.entry.game.rawgId);
    expect(res.body.remainingHours).toBe(2);
    expect(res.body.isEstimate).toBe(false);
  });

  it("falls back to any backlog game when none fits in the available hours", async () => {
    await add(user, LONG, "backlog");
    await add(user, NO_DATA, "backlog", { hoursPlayed: 2 });

    const res = await suggest(user, "hours=2");
    expect(res.status).toBe(200);
    expect(res.body.entry.status).toBe("backlog");
    expect([LONG, NO_DATA]).toContain(res.body.entry.game.rawgId);
    expect(res.body.remainingHours).toBe(
      res.body.entry.game.rawgId === LONG ? 30 : DEFAULT_PLAYTIME_HOURS - 2,
    );
    expect(res.body.isEstimate).toBe(res.body.entry.game.rawgId === NO_DATA);
  });

  it("accepts the upper bound of 24 hours", async () => {
    await add(user, MEDIUM, "backlog", { hoursPlayed: 5 });

    const res = await suggest(user, "hours=24");
    expect(res.status).toBe(200);
    expect(res.body.entry.game.rawgId).toBe(MEDIUM);
    expect(res.body.remainingHours).toBe(15);
    expect(res.body.isEstimate).toBe(false);
  });

  it("clamps remaining hours at zero and flags estimated durations", async () => {
    await add(user, NO_DATA, "backlog", { hoursPlayed: 15 });

    const res = await suggest(user, "hours=2");
    expect(res.status).toBe(200);
    expect(res.body.entry.game.rawgId).toBe(NO_DATA);
    expect(res.body.remainingHours).toBe(0);
    expect(res.body.isEstimate).toBe(true);
  });

  it("filters candidates by platform before applying priorities", async () => {
    await add(user, LONG, "playing", { platform: "PS5" });
    await add(user, MEDIUM, "playing", { platform: "PC" });
    await add(user, SHORT, "backlog", { platform: "PC", hoursPlayed: 8 });
    await add(user, NO_DATA, "backlog", { platform: "Xbox" });

    const res = await suggest(user, "hours=2&platform=PC");
    expect(res.status).toBe(200);
    expect(res.body.entry.game.rawgId).toBe(MEDIUM);
    expect(res.body.entry.platform).toBe("PC");
    expect(res.body.remainingHours).toBe(20);

    const none = await suggest(user, "hours=2&platform=Switch");
    expect(none.status).toBe(404);
  });

  it("returns an entry in the same format as GET /api/entries/:id", async () => {
    const entryId = await add(user, SHORT, "backlog", { platform: "PC", hoursPlayed: 3 });

    const [suggested, byId] = await Promise.all([
      suggest(user, "hours=2"),
      request(app).get(`/api/entries/${entryId}`).set(auth(user)),
    ]);
    expect(suggested.status).toBe(200);
    expect(byId.status).toBe(200);
    expect(suggested.body.entry).toEqual(byId.body.entry);
    expect(suggested.body.remainingHours).toBe(7);
    expect(suggested.body.isEstimate).toBe(false);
  });
});
