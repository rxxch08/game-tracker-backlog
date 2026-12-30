import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiErrorMessage, getRoulette } from "../api/client.js";
import type { RouletteResponse } from "../api/types.js";
import { StatusRing } from "./StatusRing.js";
import { describeNumberLimits, parseNumberInput } from "../utils/numbers.js";
import { ROULETTE_PURPOSE } from "../utils/onboarding.js";
import {
  rouletteRemainingLabel,
  rouletteSessionNote,
  rouletteStatusLabel,
} from "../utils/roulette.js";

const HOURS_LIMITS = { min: 0, max: 24, exclusiveMin: true };

type RoulettePanelProps = {
  platforms: string[];
  onViewEntry: (entryId: string) => void;
};

export const RoulettePanel = ({ platforms, onViewEntry }: RoulettePanelProps) => {
  const [hours, setHours] = useState("2");
  const [platform, setPlatform] = useState("");
  const [suggestion, setSuggestion] = useState<RouletteResponse | null>(null);
  const [drawnHours, setDrawnHours] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (platform && !platforms.includes(platform)) setPlatform("");
  }, [platform, platforms]);

  const runSpin = async () => {
    const parsed = parseNumberInput(hours, HOURS_LIMITS);
    if (parsed === null) {
      setSuggestion(null);
      setDrawnHours(null);
      setError(describeNumberLimits(HOURS_LIMITS));
      return;
    }

    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const response = await getRoulette({
        hours: parsed,
        platform: platform || undefined,
      });
      if (id === requestId.current) {
        setSuggestion(response);
        setDrawnHours(parsed);
      }
    } catch (err) {
      if (id !== requestId.current) return;
      setSuggestion(null);
      setDrawnHours(null);
      setError(apiErrorMessage(err));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runSpin();
  };

  const sessionNote = suggestion
    ? rouletteSessionNote(suggestion.remainingHours, drawnHours)
    : null;

  return (
    <section className="panel stack">
      <div className="panel-heading">
        <h2>Roulette</h2>
        {loading && <StatusRing state="loading" label="Spinning" />}
        {!loading && error && <StatusRing state="error" label="No suggestion" />}
      </div>
      <p className="purpose-note">{ROULETTE_PURPOSE}</p>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="roulette-hours">I have (hours)</label>
          <div className="input-frame">
            <input
              id="roulette-hours"
              className="input"
              type="text"
              inputMode="decimal"
              value={hours}
              onChange={(event) => setHours(event.target.value)}
            />
          </div>
          <span className="field-hint">Between 0 and 24 hours</span>
        </div>
        <div className="field">
          <label htmlFor="roulette-platform">Platform</label>
          <div className="input-frame">
            <select
              id="roulette-platform"
              className="input"
              value={platform}
              onChange={(event) => setPlatform(event.target.value)}
            >
              <option value="">Any platform</option>
              {platforms.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="btn-frame">
          <button className="btn" type="submit" disabled={loading}>
            {loading ? "Spinning" : "Spin the roulette"}
          </button>
        </div>
      </form>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {suggestion && (
        <article className="roulette-card" aria-live="polite">
          {suggestion.entry.game.coverUrl ? (
            <img
              className="roulette-cover"
              src={suggestion.entry.game.coverUrl}
              alt=""
              loading="lazy"
            />
          ) : (
            <div className="roulette-cover roulette-cover--empty" aria-hidden="true">
              <span>No cover</span>
            </div>
          )}
          <div className="roulette-body">
            <span className="roulette-status" data-status={suggestion.entry.status}>
              {rouletteStatusLabel(suggestion.entry.status)}
            </span>
            <h3>{suggestion.entry.game.name}</h3>
            <p className="roulette-remaining">
              {rouletteRemainingLabel(suggestion.remainingHours, suggestion.isEstimate)}
            </p>
            {sessionNote && <p className="roulette-session-note">{sessionNote}</p>}
          </div>
          <div className="roulette-actions">
            <div className="btn-frame">
              <button
                className="btn"
                type="button"
                onClick={() => onViewEntry(suggestion.entry.id)}
              >
                View in my backlog
              </button>
            </div>
            <button
              className="roulette-spin-again"
              type="button"
              disabled={loading}
              onClick={() => void runSpin()}
            >
              Spin again
            </button>
          </div>
        </article>
      )}
      {!loading && !error && !suggestion && (
        <p className="muted">Enter your available hours and spin the roulette.</p>
      )}
    </section>
  );
};
