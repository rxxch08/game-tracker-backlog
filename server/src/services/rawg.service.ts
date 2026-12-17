import { env } from "../config/env.js";
import { HttpError, notFound } from "../utils/httpError.js";
import { createTtlCache } from "../utils/ttlCache.js";

const RAWG_BASE_URL = "https://api.rawg.io/api";
const REQUEST_TIMEOUT_MS = 8_000;
const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
export const SEARCH_PAGE_SIZE = 20;

// Subset of the RAWG payload that we actually use
type RawgGame = {
  id: number;
  slug: string;
  name: string;
  released?: string | null;
  background_image?: string | null;
  rating?: number | null;
  metacritic?: number | null;
  playtime?: number | null;
  genres?: { name: string }[] | null;
  platforms?: { platform: { name: string } }[] | null;
};

type RawgSearchResponse = {
  count: number;
  next?: string | null;
  results: RawgGame[];
};

// Our own normalized shape, independent from RAWG's field names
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

export type SearchResult = {
  games: GameData[];
  total: number;
  hasNext: boolean;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const toGameData = (raw: RawgGame): GameData => ({
  rawgId: raw.id,
  slug: raw.slug,
  name: raw.name,
  coverUrl: raw.background_image ?? null,
  released: raw.released && ISO_DATE.test(raw.released) ? raw.released : null,
  // RAWG uses 0 for "no data"
  rating: raw.rating ? raw.rating : null,
  metacritic: raw.metacritic ?? null,
  playtimeHours: raw.playtime ? raw.playtime : null,
  genres: raw.genres?.map((genre) => genre.name) ?? [],
  platforms: raw.platforms?.map((entry) => entry.platform.name) ?? [],
});

const rawgGet = async <T>(path: string, params: Record<string, string | number> = {}): Promise<T> => {
  if (!env.RAWG_API_KEY) {
    throw new HttpError(503, "Game search is not configured: RAWG_API_KEY is missing");
  }

  const url = new URL(`${RAWG_BASE_URL}${path}`);
  url.searchParams.set("key", env.RAWG_API_KEY);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, String(value));
  }

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new HttpError(502, "The game database is unreachable");
  }

  if (response.status === 404) {
    throw notFound("Game not found");
  }
  if (!response.ok) {
    // Only the status is logged: the URL contains the API key
    console.error(`RAWG responded with status ${response.status}`);
    throw new HttpError(502, "The game database returned an error");
  }

  return (await response.json()) as T;
};

// RAWG free tier is limited to 20,000 requests per month: identical searches are cached
const searchCache = createTtlCache<SearchResult>(SEARCH_CACHE_TTL_MS, 200);

export const searchRawgGames = async (text: string, page: number): Promise<SearchResult> => {
  const cacheKey = `${text.toLowerCase()}|${page}`;
  const cached = searchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await rawgGet<RawgSearchResponse>("/games", {
    search: text,
    page,
    page_size: SEARCH_PAGE_SIZE,
  });

  const result: SearchResult = {
    games: data.results.map(toGameData),
    total: data.count,
    hasNext: Boolean(data.next),
  };
  searchCache.set(cacheKey, result);
  return result;
};

export const getRawgGame = async (rawgId: number): Promise<GameData> =>
  toGameData(await rawgGet<RawgGame>(`/games/${rawgId}`));