import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiErrorMessage, getRoulette } from "../api/client.js";
import type { RouletteResponse } from "../api/types.js";
import { StatusRing } from "./StatusRing.js";
import { describeNumberLimits, formatHours, parseNumberInput } from "../utils/numbers.js";

const HOURS_LIMITS = { min: 0, max: 24, exclusiveMin: true };

type RoulettePanelProps = {
  platforms: string[];
};

export const RoulettePanel = ({ platforms }: RoulettePanelProps) => {
  const [hours, setHours] = useState("2");
  const [platform, setPlatform] = useState("");
  const [suggestion, setSuggestion] = useState<RouletteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    if (platform && !platforms.includes(platform)) setPlatform("");
  }, [platform, platforms]);

  const spin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseNumberInput(hours, HOURS_LIMITS);
    if (parsed === null) {
      setSuggestion(null);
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
      if (id === requestId.current) setSuggestion(response);
    } catch (err) {
      if (id !== requestId.current) return;
      setSuggestion(null);
      setError(apiErrorMessage(err));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  const ringState = loading ? "loading" : error ? "error" : "idle";
  const ringLabel = loading
    ? "Spinning"
    : error
      ? "No suggestion"
      : suggestion
        ? "Suggestion ready"
        : "Ready to spin";

  return (
    <section className="panel stack">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">Tonight's pick</span>
          <h2>Roulette</h2>
        </div>
        <StatusRing state={ringState} label={ringLabel} />
      </div>
      <form className="stack" onSubmit={(event) => void spin(event)}>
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
              className="game-cover"
              src={suggestion.entry.game.coverUrl}
              alt=""
              loading="lazy"
            />
          ) : (
            <div className="game-cover game-cover--empty" aria-hidden="true" />
          )}
          <div className="stack roulette-card-body">
            <h3>{suggestion.entry.game.name}</h3>
            <p className="muted">
              {formatHours(suggestion.remainingHours)} remaining
              {suggestion.isEstimate ? " (estimate)" : ""}
            </p>
            <p className="muted">
              {[
                suggestion.entry.status,
                suggestion.entry.platform,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </article>
      )}
      {!loading && !error && !suggestion && (
        <p className="muted">Enter your available hours and spin the roulette.</p>
      )}
    </section>
  );
};
