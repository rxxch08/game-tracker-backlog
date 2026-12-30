import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiErrorMessage, createEntry, searchGames } from "../api/client.js";
import type { SearchGame } from "../api/types.js";
import { StatusRing } from "./StatusRing.js";
import { debounce } from "../utils/debounce.js";
import { SEARCH_PURPOSE } from "../utils/onboarding.js";
import { formatHours } from "../utils/numbers.js";

type GameSearchProps = {
  onEntryAdded: () => void;
  onViewEntry: (entryId: string) => void;
};

export const GameSearch = ({ onEntryAdded, onViewEntry }: GameSearchProps) => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchGame[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchingMore, setSearchingMore] = useState(false);
  const [addingRawgId, setAddingRawgId] = useState<number | null>(null);
  const [addedIds, setAddedIds] = useState<Record<number, boolean>>({});
  const [addedEntryIds, setAddedEntryIds] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const runSearch = useCallback(async (text: string, requestedPage: number) => {
    const id = ++requestId.current;
    if (requestedPage === 1) {
      setLoading(true);
    } else {
      setSearchingMore(true);
    }
    setError(null);
    try {
      const response = await searchGames(text, requestedPage);
      if (id !== requestId.current) return;
      setResults((current) =>
        requestedPage === 1 ? response.results : [...current, ...response.results],
      );
      setPage(response.page);
      setHasNext(response.hasNext);
      setHasSearched(true);
    } catch (err) {
      if (id !== requestId.current) return;
      setError(apiErrorMessage(err));
      if (requestedPage === 1) setResults([]);
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setSearchingMore(false);
      }
    }
  }, []);

  const debouncedSearch = useMemo(
    () => debounce((text: string) => void runSearch(text, 1), 350),
    [runSearch],
  );

  useEffect(() => () => debouncedSearch.cancel(), [debouncedSearch]);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      debouncedSearch.cancel();
      requestId.current += 1;
      setLoading(false);
      setSearchingMore(false);
      setResults([]);
      setHasNext(false);
      setHasSearched(false);
      setError(null);
      return;
    }
    debouncedSearch(text);
  }, [query, debouncedSearch]);

  const handleAdd = async (game: SearchGame) => {
    setAddingRawgId(game.rawgId);
    setError(null);
    try {
      const { entry } = await createEntry({ rawgId: game.rawgId });
      setAddedIds((current) => ({ ...current, [game.rawgId]: true }));
      setAddedEntryIds((current) => ({ ...current, [game.rawgId]: entry.id }));
      onEntryAdded();
    } catch (err) {
      setError(apiErrorMessage(err));
      if (err instanceof ApiError && err.status === 409) {
        setAddedIds((current) => ({ ...current, [game.rawgId]: true }));
        void runSearch(query.trim(), 1);
      }
    } finally {
      setAddingRawgId(null);
    }
  };

  const busy = loading || searchingMore || addingRawgId !== null;
  const ringLabel = addingRawgId !== null
    ? "Adding game"
    : loading
      ? "Searching games"
      : "Loading more results";

  return (
    <section className="panel stack">
      <div className="panel-heading">
        <h2>Search RAWG</h2>
        {busy && <StatusRing state="loading" label={ringLabel} />}
        {!busy && error && <StatusRing state="error" label="Search failed" />}
      </div>
      <p className="purpose-note">{SEARCH_PURPOSE}</p>
      <div className="field">
        <label htmlFor="game-search">Game title (at least 2 characters)</label>
        <div className="input-frame">
          <input
            id="game-search"
            className="input"
            type="search"
            placeholder="Search your next game"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {hasSearched && results.length === 0 && !loading && (
        <p className="muted">No games found.</p>
      )}
      {results.length > 0 && (
        <>
          <div className="game-grid">
            {results.map((game) => {
              const inList = game.entryId !== null || Boolean(addedIds[game.rawgId]);
              return (
              <article className="game-card" key={game.rawgId}>
                {game.coverUrl ? (
                  <img className="game-cover" src={game.coverUrl} alt="" loading="lazy" />
                ) : (
                  <div className="game-cover game-cover--empty" aria-hidden="true" />
                )}
                <div className="game-card-body stack">
                  <h3>{game.name}</h3>
                  <p className="muted game-meta">
                    {[
                      game.released,
                      game.rating !== null ? `Rating ${game.rating}` : null,
                      game.playtimeHours !== null ? formatHours(game.playtimeHours) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {game.genres.length > 0 && (
                    <p className="muted game-meta">{game.genres.join(", ")}</p>
                  )}
                  <div className="btn-frame">
                    {inList ? (
                      <button
                        className="btn"
                        type="button"
                        disabled={!game.entryId && !addedEntryIds[game.rawgId]}
                        onClick={() => {
                          const targetId = game.entryId ?? addedEntryIds[game.rawgId];
                          if (targetId) onViewEntry(targetId);
                        }}
                      >
                        View in my backlog
                      </button>
                    ) : (
                      <button
                        className="btn"
                        type="button"
                        disabled={addingRawgId !== null}
                        onClick={() => void handleAdd(game)}
                      >
                        {addingRawgId === game.rawgId ? "Adding" : "Add to backlog"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
              );
            })}
          </div>
          {hasNext && (
            <div className="btn-frame">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={searchingMore}
                onClick={() => void runSearch(query.trim(), page + 1)}
              >
                {searchingMore ? "Loading" : "Load more"}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
