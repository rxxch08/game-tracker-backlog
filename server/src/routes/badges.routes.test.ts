import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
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

const ID_RANGE_START = 9_600_000;
const ID_RANGE_END = 9_700_000;
const FIRST = 9_600_001;
const SECOND = 9_600_002;
const BULK_START = 9_600_101;
const CATALOG: RawgFixture[] = [
  { id: FIRST, slug: "badge-first", name: "Badge First", playtime: 10 },
  { id: SECOND, slug: "badge-second", name: "Badge Second", playtime: 10 },
];

describe("badges API", () => {
  let main: TestUser;
  let other: TestUser;
  let targets: TestUser[];
  let allIds: string[];

  const auth = (user: TestUser) => ({ Authorization: bearer(user) });
  const add = async (user: TestUser, rawgId: number, status = "backlog") => {
    const res = await request(app).post("/api/entries").set(auth(user)).send({ rawgId, status });
    expect(res.status).toBe(201);
    return res.body.entry.id as string;
  };
  const badgesOf = async (user: TestUser) => {
    const res = await request(app).get("/api/users/me/badges").set(auth(user));
    expect(res.status).toBe(200);
    return res.body;
  };
  const codesOf = (body: { badges: { code: string }[] }) => body.badges.map((badge) => badge.code);

  beforeAll(async () => {
    mockRawg(CATALOG);
    main = await registerUser(app, `b_main_${suffix}`);
    other = await registerUser(app, `b_other_${suffix}`);
    targets = await Promise.all(
      Array.from({ length: 9 }, (_, index) =>
        registerUser(app, `b_t${index + 1}_${suffix}`),
      ),
    );
    allIds = [main.id, other.id, ...targets.map((user) => user.id)];
  });

  beforeEach(async () => {
    await query("DELETE FROM follows WHERE follower_id = ANY($1::bigint[]) OR followed_id = ANY($1::bigint[])", [
      allIds,
    ]);
    await query("DELETE FROM entries WHERE user_id = ANY($1::bigint[])", [allIds]);
    await query("DELETE FROM user_badges WHERE user_id = ANY($1::bigint[])", [allIds]);
    await query("UPDATE users SET xp = 0, is_public = TRUE WHERE id = ANY($1::bigint[])", [allIds]);
  });

  afterAll(async () => {
    await query("DELETE FROM users WHERE username LIKE $1", [`b_%_${suffix}`]);
    await query("DELETE FROM games WHERE rawg_id >= $1 AND rawg_id < $2", [
      ID_RANGE_START,
      ID_RANGE_END,
    ]);
    vi.restoreAllMocks();
    await pool.end();
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/users/me/badges")).status).toBe(401);
  });

  it("returns empty badges and zero xp for a new user", async () => {
    expect(await badgesOf(main)).toEqual({ badges: [], xp: 0 });
  });

  it("awards first_game when a game is added, at most once", async () => {
    await add(main, FIRST);
    const first = await badgesOf(main);
    expect(codesOf(first)).toEqual(["first_game"]);
    expect(first.xp).toBe(100);
    expect(first.badges[0]).toMatchObject({
      code: "first_game",
      icon: "rocket",
    });
    expect(first.badges[0].name).toEqual(expect.any(String));
    expect(first.badges[0].description).toEqual(expect.any(String));
    expect(first.badges[0].earnedAt).toBeDefined();

    expect(await badgesOf(main)).toEqual(first);
    expect((await request(app).post("/api/entries").set(auth(main)).send({ rawgId: FIRST })).status).toBe(409);
    expect(await badgesOf(main)).toEqual(first);
  });

  it("awards first_clear on a status change and never removes or re-awards a badge", async () => {
    const entryId = await add(main, FIRST);
    const updated = await request(app)
      .patch(`/api/entries/${entryId}`)
      .set(auth(main))
      .send({ status: "completed" });
    expect(updated.status).toBe(200);

    const earned = await badgesOf(main);
    expect(codesOf(earned).sort()).toEqual(["first_clear", "first_game"]);
    expect(earned.xp).toBe(200);

    const reverted = await request(app)
      .patch(`/api/entries/${entryId}`)
      .set(auth(main))
      .send({ status: "backlog" });
    expect(reverted.status).toBe(200);

    expect(await badgesOf(main)).toEqual(earned);
  });

  it("awards social_butterfly after 10 subscriptions", async () => {
    for (const target of [other, ...targets]) {
      const res = await request(app)
        .put(`/api/users/${target.username}/follow`)
        .set(auth(main));
      expect(res.status).toBe(204);
    }

    const earned = await badgesOf(main);
    expect(codesOf(earned)).toEqual(["social_butterfly"]);
    expect(earned.xp).toBe(100);

    const repeated = await request(app)
      .put(`/api/users/${other.username}/follow`)
      .set(auth(main));
    expect(repeated.status).toBe(204);
    expect(await badgesOf(main)).toEqual(earned);
  });

  it("evaluates backlog_100 and ten_clears on read for existing accounts", async () => {
    await query(
      `INSERT INTO games (rawg_id, slug, name)
       SELECT $1 + i, 'badge-bulk-' || i, 'Badge Bulk ' || i
       FROM generate_series(1, 110) AS i
       ON CONFLICT DO NOTHING`,
      [BULK_START - 1],
    );
    await query(
      `INSERT INTO entries (user_id, game_id, status)
       SELECT $1, id, (CASE WHEN rawg_id < $3 THEN 'backlog' ELSE 'completed' END)::entry_status
       FROM games
       WHERE rawg_id >= $2 AND rawg_id < $2 + 110`,
      [main.id, BULK_START, BULK_START + 100],
    );

    const earned = await badgesOf(main);
    expect(codesOf(earned).sort()).toEqual([
      "backlog_100",
      "first_clear",
      "first_game",
      "ten_clears",
    ]);
    expect(codesOf(earned)).not.toContain("streak_7");
    expect(earned.xp).toBe(400);
    expect(await badgesOf(main)).toEqual(earned);
    expect(await badgesOf(other)).toEqual({ badges: [], xp: 0 });
  });

  it("logs badge errors on mutations without failing the request, then catches up on read", async () => {
    await query("UPDATE users SET xp = 2147483647 WHERE id = $1", [main.id]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const created = await request(app)
      .post("/api/entries")
      .set(auth(main))
      .send({ rawgId: FIRST });
    expect(created.status).toBe(201);
    expect(errorSpy).toHaveBeenCalled();

    await query("UPDATE users SET xp = 0 WHERE id = $1", [main.id]);
    const recovered = await badgesOf(main);
    expect(codesOf(recovered)).toEqual(["first_game"]);
    expect(recovered.xp).toBe(100);
    errorSpy.mockRestore();
  });
});
