import { useCallback, useEffect, useRef, useState } from "react";
import { apiErrorMessage, getClearDate, updateMe } from "../api/client.js";
import type { ClearDateResponse } from "../api/types.js";
import { BacklogList } from "../components/BacklogList.js";
import { CommitNumberInput } from "../components/CommitNumberInput.js";
import { GameSearch } from "../components/GameSearch.js";
import { OnboardingSteps } from "../components/OnboardingSteps.js";
import { RoulettePanel } from "../components/RoulettePanel.js";
import { SessionBanner } from "../components/SessionBanner.js";
import { StatusRing } from "../components/StatusRing.js";
import {
  clearDateHeadline,
  clearDateSummary,
  playtimeEstimateLabel,
} from "../utils/dashboard.js";
import { formatHours } from "../utils/numbers.js";
import { CALCULATION_EXPLANATION } from "../utils/onboarding.js";

export const HomePage = () => {
  const [backlogVersion, setBacklogVersion] = useState(0);
  const [jumpTarget, setJumpTarget] = useState<{ entryId: string; key: number } | null>(null);
  const jumpKeyRef = useRef(0);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [data, setData] = useState<ClearDateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingHours, setSavingHours] = useState(false);
  const [showCalculation, setShowCalculation] = useState(false);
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

  const focusGameSearch = () => {
    document.getElementById("game-search")?.focus();
  };

  const viewEntry = (entryId: string) => {
    jumpKeyRef.current += 1;
    setJumpTarget({ entryId, key: jumpKeyRef.current });
  };

  const busy = loading || savingHours;
  const ringLabel = savingHours ? "Updating weekly hours" : "Loading clear date";
  const headline = clearDateHeadline(data);

  return (
    <section className="stack dashboard-hero">
      <SessionBanner />
      {busy && <StatusRing state="loading" label={ringLabel} />}
      {!busy && error && <StatusRing state="error" label="Clear date unavailable" />}
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      <p className="hero-caption">You'll clear your backlog on</p>
      <p className={`hero-date${headline.empty ? " hero-date--empty" : ""}`} aria-live="polite">
        {headline.text}
      </p>
      <p className="hero-summary" aria-live="polite">
        {clearDateSummary(data)}
      </p>
      <div className="clear-date-help">
        <button
          className="clear-date-help-btn"
          type="button"
          aria-expanded={showCalculation}
          aria-controls="clear-date-calculation"
          onClick={() => setShowCalculation((open) => !open)}
        >
          How is this calculated?
        </button>
        <div id="clear-date-calculation" className="clear-date-help-panel" hidden={!showCalculation}>
          <ul>
            {CALCULATION_EXPLANATION.map((sentence) => (
              <li key={sentence}>{sentence}</li>
            ))}
          </ul>
        </div>
      </div>
      {headline.empty && (
        <div className="empty-onboarding">
          <OnboardingSteps />
          <div className="btn-frame">
            <button className="btn" type="button" onClick={focusGameSearch}>
              Add your first game
            </button>
          </div>
        </div>
      )}
      <div className="hero-stats">
        <div className="hero-stat">
          <span className="hero-stat-label">Remaining hours</span>
          <span className="hero-stat-value">{data ? formatHours(data.remainingHours) : "—"}</span>
        </div>
        <div className="hero-stat">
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
          <span className="hero-stat-label">Games without playtime data</span>
          <span className="hero-stat-value hero-stat-value--small">
            {playtimeEstimateLabel(data)}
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
            onViewEntry={viewEntry}
          />
          <BacklogList
            version={backlogVersion}
            onChanged={() => void load()}
            onSessionSaved={() => {
              setBacklogVersion((version) => version + 1);
              void load();
            }}
            onPlatformsChange={setPlatforms}
            jumpTarget={jumpTarget}
          />
        </div>
        <aside className="dashboard-side">
          <RoulettePanel platforms={platforms} onViewEntry={viewEntry} />
        </aside>
      </div>
    </section>
  );
};
