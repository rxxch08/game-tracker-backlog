import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiErrorMessage, deleteEntry, listEntries, updateEntry } from "../api/client.js";
import type { Entry, EntryStatus, UpdateEntryInput } from "../api/types.js";
import { useTimer } from "../context/TimerContext.js";
import { CommitNumberInput } from "./CommitNumberInput.js";
import { SessionTimer } from "./SessionTimer.js";
import { StatusRing } from "./StatusRing.js";
import { formatHours } from "../utils/numbers.js";
import { hasMorePages, remainingItems } from "../utils/pagination.js";
import { STATUS_CHANGE_MESSAGES } from "../utils/onboarding.js";

const ENTRY_STATUSES: EntryStatus[] = ["backlog", "playing", "completed", "dropped"];
const STATUS_FILTERS: (EntryStatus | "all")[] = ["all", ...ENTRY_STATUSES];
const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

type BacklogListProps = {
  version: number;
  onChanged: () => void;
  onSessionSaved: () => void;
  onPlatformsChange?: (platforms: string[]) => void;
  jumpTarget?: { entryId: string; key: number } | null;
};

export const BacklogList = ({
  version,
  onChanged,
  onSessionSaved,
  onPlatformsChange,
  jumpTarget = null,
}: BacklogListProps) => {
  const { removeForEntry } = useTimer();
  const [filter, setFilter] = useState<EntryStatus | "all">("all");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<{ entryId: string; key: number } | null>(null);
  const requestId = useRef(0);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const suppressAutoLoadRef = useRef(false);
  const revealTokenRef = useRef(0);

  const load = useCallback(
    async (requestedPage: number, append: boolean) => {
      const id = ++requestId.current;
      if (requestedPage === 1) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError(null);
      try {
        const response = await listEntries({ status: filter, page: requestedPage, limit: 20 });
        if (id !== requestId.current) return;
        setEntries((current) => (append ? [...current, ...response.entries] : response.entries));
        setTotal(response.total);
        setPage(response.page);
        setLimit(response.limit);
      } catch (err) {
        if (id !== requestId.current) return;
        setError(apiErrorMessage(err));
        if (!append) setEntries([]);
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [filter],
  );

  useEffect(() => {
    if (suppressAutoLoadRef.current) return;
    void load(1, false);
  }, [load, version]);

  useEffect(() => {
    suppressAutoLoadRef.current = false;
  });

  useEffect(() => {
    if (!jumpTarget) return;

    const token = ++revealTokenRef.current;
    const reqId = ++requestId.current;
    suppressAutoLoadRef.current = true;

    const reveal = async () => {
      setFilter("all");
      setLoading(true);
      setLoadingMore(false);
      setError(null);

      let currentPage = 1;
      let accumulated: Entry[] = [];

      try {
        for (;;) {
          const response = await listEntries({ status: "all", page: currentPage, limit: 20 });
          if (token !== revealTokenRef.current || reqId !== requestId.current) return;

          accumulated =
            currentPage === 1 ? response.entries : [...accumulated, ...response.entries];
          setEntries(accumulated);
          setTotal(response.total);
          setPage(response.page);
          setLimit(response.limit);
          setLoading(false);

          const found = response.entries.some((entry) => entry.id === jumpTarget.entryId);
          if (found) {
            setHighlight({ entryId: jumpTarget.entryId, key: jumpTarget.key });
            return;
          }
          if (!hasMorePages(response.page, response.limit, response.total)) {
            return;
          }
          currentPage = response.page + 1;
        }
      } catch (err) {
        if (token !== revealTokenRef.current || reqId !== requestId.current) return;
        setError(apiErrorMessage(err));
        setEntries([]);
      } finally {
        if (token === revealTokenRef.current && reqId === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    };

    void reveal();
  }, [jumpTarget]);

  useEffect(() => {
    if (!highlight) return;
    const card = cardRefs.current.get(highlight.entryId);
    if (!card) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    card.focus({ preventScroll: true });
    card.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "center",
    });

    const timer = window.setTimeout(() => {
      setHighlight((current) => (current?.key === highlight.key ? null : current));
    }, 2200);

    return () => window.clearTimeout(timer);
  }, [highlight]);

  const platforms = useMemo(
    () =>
      Array.from(
        new Set(
          entries.map((entry) => entry.platform).filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [entries],
  );

  useEffect(() => {
    onPlatformsChange?.(platforms);
  }, [platforms, onPlatformsChange]);

  const update = async (id: string, patch: UpdateEntryInput): Promise<boolean> => {
    setMutatingId(id);
    setError(null);
    try {
      const { entry } = await updateEntry(id, patch);
      if (patch.status) {
        setStatusMessage(STATUS_CHANGE_MESSAGES[patch.status]);
      }
      if (filter !== "all" && entry.status !== filter) {
        await load(1, false);
      } else {
        setEntries((current) => current.map((item) => (item.id === id ? entry : item)));
      }
      onChanged();
      return true;
    } catch (err) {
      setError(apiErrorMessage(err));
      return false;
    } finally {
      setMutatingId(null);
    }
  };

  const remove = async (id: string) => {
    setMutatingId(id);
    setError(null);
    try {
      await deleteEntry(id);
      removeForEntry(id);
      setEntries((current) => current.filter((item) => item.id !== id));
      setTotal((current) => Math.max(current - 1, 0));
      setConfirmId(null);
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setMutatingId(null);
    }
  };

  const busy = loading || loadingMore || mutatingId !== null;
  const ringLabel = mutatingId !== null
    ? "Updating entry"
    : loading
      ? "Loading backlog"
      : "Loading more entries";
  const hasMore = hasMorePages(page, limit, total);

  return (
    <section className="panel stack">
      <div className="panel-heading">
        <h2>Backlog</h2>
        {busy && <StatusRing state="loading" label={ringLabel} />}
        {!busy && error && <StatusRing state="error" label="Backlog unavailable" />}
      </div>
      <div className="filter-bar" role="group" aria-label="Filter by status">
        {STATUS_FILTERS.map((option) => (
          <div className="btn-frame" key={option}>
            <button
              className={`btn filter-btn${filter === option ? "" : " btn-secondary"}`}
              type="button"
              aria-pressed={filter === option}
              disabled={loading}
              onClick={() => setFilter(option)}
            >
              {option === "all" ? "All" : option}
            </button>
          </div>
        ))}
      </div>
      {statusMessage && (
        <p className="status-change-note" role="status">
          {statusMessage}
        </p>
      )}
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {loading && <p className="muted">Loading backlog...</p>}
      {!loading && entries.length === 0 && !error && (
        <p className="muted">
          {filter === "all"
            ? "Your backlog is empty. Search for games to get started."
            : "No games with this status."}
        </p>
      )}
      {entries.length > 0 && (
        <>
          <div className="entry-list">
            {entries.map((entry) => (
              <article
                className={`entry-card${highlight?.entryId === entry.id ? " entry-card--highlight" : ""}`}
                key={entry.id}
                ref={(node) => {
                  if (node) {
                    cardRefs.current.set(entry.id, node);
                  } else {
                    cardRefs.current.delete(entry.id);
                  }
                }}
                tabIndex={-1}
                data-entry-id={entry.id}
              >
                {entry.game.coverUrl ? (
                  <img className="entry-cover" src={entry.game.coverUrl} alt="" loading="lazy" />
                ) : (
                  <div className="entry-cover entry-cover--empty" aria-hidden="true" />
                )}
                <div className="entry-body stack">
                  <div>
                    <h3>{entry.game.name}</h3>
                    <p className="muted entry-meta">
                      {[
                        entry.game.released,
                        entry.game.genres.length > 0 ? entry.game.genres.join(", ") : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="entry-fields">
                    <div className="field">
                      <label htmlFor={`status-${entry.id}`}>Status</label>
                      <div className="input-frame">
                        <select
                          id={`status-${entry.id}`}
                          className="input"
                          value={entry.status}
                          disabled={mutatingId === entry.id}
                          onChange={(event) =>
                            void update(entry.id, { status: event.target.value as EntryStatus })
                          }
                        >
                          {ENTRY_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor={`platform-${entry.id}`}>Platform</label>
                      <div className="input-frame">
                        <select
                          id={`platform-${entry.id}`}
                          className="input"
                          value={entry.platform ?? ""}
                          disabled={mutatingId === entry.id || entry.game.platforms.length === 0}
                          onChange={(event) =>
                            void update(entry.id, { platform: event.target.value || null })
                          }
                        >
                          <option value="">Not set</option>
                          {entry.game.platforms.map((platform) => (
                            <option key={platform} value={platform}>
                              {platform}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="entry-hours-cell">
                      <CommitNumberInput
                        name={`hours-${entry.id}`}
                        label="Hours played"
                        value={entry.hoursPlayed}
                        min={0}
                        max={99999.9}
                        disabled={mutatingId === entry.id}
                        format={formatHours}
                        onCommit={(hoursPlayed) => update(entry.id, { hoursPlayed })}
                      />
                      <SessionTimer entry={entry} onSaved={onSessionSaved} />
                    </div>
                    <div className="field">
                      <label htmlFor={`rating-${entry.id}`}>Rating</label>
                      <div className="input-frame">
                        <select
                          id={`rating-${entry.id}`}
                          className="input"
                          value={entry.rating ?? ""}
                          disabled={mutatingId === entry.id}
                          onChange={(event) =>
                            void update(entry.id, {
                              rating: event.target.value ? Number(event.target.value) : null,
                            })
                          }
                        >
                          <option value="">Not rated</option>
                          {RATINGS.map((rating) => (
                            <option key={rating} value={rating}>
                              {rating} / 10
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                  {confirmId === entry.id ? (
                    <div className="entry-actions confirm-actions">
                      <span className="muted">Delete this entry?</span>
                      <div className="btn-frame">
                        <button
                          className="btn btn-small"
                          type="button"
                          disabled={mutatingId === entry.id}
                          onClick={() => void remove(entry.id)}
                        >
                          Confirm
                        </button>
                      </div>
                      <div className="btn-frame">
                        <button
                          className="btn btn-secondary btn-small"
                          type="button"
                          onClick={() => setConfirmId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="entry-actions">
                      <div className="btn-frame">
                        <button
                          className="btn btn-secondary btn-small"
                          type="button"
                          onClick={() => setConfirmId(entry.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
          {hasMore && (
            <div className="btn-frame">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={loadingMore}
                onClick={() => void load(page + 1, true)}
              >
                {loadingMore
                  ? "Loading"
                  : `Load more (${remainingItems(page, limit, total)} left)`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
