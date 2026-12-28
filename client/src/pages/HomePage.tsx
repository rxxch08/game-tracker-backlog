import { useCallback, useEffect, useRef, useState } from "react";
import { apiErrorMessage, getClearDate, updateMe } from "../api/client.js";
import type { ClearDateResponse } from "../api/types.js";
import { BacklogList } from "../components/BacklogList.js";
import { CommitNumberInput } from "../components/CommitNumberInput.js";
import { GameSearch } from "../components/GameSearch.js";
import { RoulettePanel } from "../components/RoulettePanel.js";
import { StatusRing } from "../components/StatusRing.js";
import { formatClearDate, formatHours } from "../utils/numbers.js";

export const HomePage = () => {
  const [backlogVersion, setBacklogVersion] = useState(0);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [data, setData] = useState<ClearDateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingHours, setSavingHours] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const next = await getClearDate();
      if (id === requestId.current) setData(next);
    } catch (err) {
      if (id === requestId.current) setError(apiErrorMessage(err));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const commitWeeklyHours = async (weeklyHours: number): Promise<boolean> => {
    setSavingHours(true);
    try {
      await updateMe({ weeklyHours });
      await load();
      return true;
    } catch (err) {
      setError(apiErrorMessage(err));
      return false;
    } finally {
      setSavingHours(false);
    }
  };

  const busy = loading || savingHours;
  const ringState = busy ? "loading" : error ? "error" : "idle";
  const ringLabel = savingHours
    ? "Updating weekly hours"
    : loading
      ? "Loading clear date"
      : error
        ? "Clear date unavailable"
        : "Backlog clear date";

  return (
    <section className="stack dashboard-hero">
      <div className="hero-heading">
        <span className="eyebrow">Backlog clear date</span>
        <StatusRing state={ringState} label={ringLabel} />
      </div>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      <p className="hero-date" aria-live="polite">
        {data ? (data.clearDate ? formatClearDate(data.clearDate) : "All clear") : "—"}
      </p>
      <div className="hero-stats">
        <div className="hero-stat">
          <span className="hero-stat-label">Remaining hours</span>
          <span className="hero-stat-value">{data ? formatHours(data.remainingHours) : "—"}</span>
        </div>
        <div className="hero-stat">
          <span className="hero-stat-label">Weekly hours</span>
          {data ? (
            <CommitNumberInput
              name="weekly-hours"
              label="Hours per week"
              value={data.weeklyHours}
              min={0}
              max={168}
              exclusiveMin
              disabled={savingHours}
              format={formatHours}
              onCommit={commitWeeklyHours}
            />
          ) : (
            <span className="hero-stat-value">—</span>
          )}
        </div>
        <div className="hero-stat">
          <span className="hero-stat-label">Estimated games</span>
          <span className="hero-stat-value">
            {data ? data.estimatedGameCount : "—"}
            {data && <span className="muted"> of {data.gameCount} games</span>}
          </span>
        </div>
      </div>
      <div className="dashboard-layout">
        <div className="dashboard-main">
          <GameSearch
            onEntryAdded={() => {
              setBacklogVersion((version) => version + 1);
              void load();
            }}
          />
          <BacklogList
            version={backlogVersion}
            onChanged={() => void load()}
            onPlatformsChange={setPlatforms}
          />
        </div>
        <aside className="dashboard-side">
          <RoulettePanel platforms={platforms} />
        </aside>
      </div>
    </section>
  );
};
