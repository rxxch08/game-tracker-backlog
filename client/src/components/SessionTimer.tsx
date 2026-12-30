import { useEffect, useState, type FormEvent } from "react";
import type { Entry } from "../api/types.js";
import { useTimer } from "../context/TimerContext.js";
import {
  canSaveDuration,
  describeDurationPrompt,
  durationToParts,
  formatClock,
  parseParts,
  partsToDurationMs,
  roundToServerPrecision,
} from "../utils/sessionTimer.js";
import { formatHours } from "../utils/numbers.js";

type SessionTimerProps = {
  entry: Entry;
  onSaved: () => void;
};

export const SessionTimer = ({ entry, onSaved }: SessionTimerProps) => {
  const {
    state,
    tooShortEntryId,
    elapsed,
    start,
    pause,
    resume,
    stop,
    cancelPending,
    savePending,
    saving,
    saveError,
    clearSaveError,
  } = useTimer();

  const active = state.active?.entryId === entry.id ? state.active : null;
  const pending = state.pending?.entryId === entry.id ? state.pending : null;
  const tooShort = tooShortEntryId === entry.id && !state.active && !state.pending;
  const [hours, setHours] = useState("0");
  const [minutes, setMinutes] = useState("0");
  const [inputError, setInputError] = useState<string | null>(null);
  const [switchToPlaying, setSwitchToPlaying] = useState(entry.status === "backlog");

  useEffect(() => {
    if (!pending) return;
    const parts = durationToParts(pending.durationMs);
    setHours(String(parts.hours));
    setMinutes(String(parts.minutes));
    setInputError(null);
    setSwitchToPlaying(entry.status === "backlog");
    clearSaveError();
  }, [pending?.entryId, pending?.durationMs, entry.status, clearSaveError]);

  const parsed = parseParts(hours, minutes);
  const durationMs = parsed ? partsToDurationMs(parsed.hours, parsed.minutes) : 0;
  const savable = parsed !== null && canSaveDuration(durationMs);
  const roundedHours = roundToServerPrecision(durationMs / 3_600_000);
  const gameLabel = entry.game.name;

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!parsed || !savable || saving) {
      setInputError("Enter at least 6 minutes (hours and whole minutes).");
      return;
    }
    setInputError(null);
    const ok = await savePending({ durationMs, switchToPlaying });
    if (ok) onSaved();
  };

  return (
    <div className="session-timer">
      <div className="timer-bar" role="group" aria-label={`Session timer for ${gameLabel}`}>
        {active ? (
          <>
            <time className="timer-clock" aria-label="Session elapsed time">
              {formatClock(elapsed(entry.id))}
            </time>
            {active.startedAt !== null ? (
              <div className="btn-frame">
                <button
                  className="btn btn-secondary"
                  type="button"
                  aria-label={`Pause session for ${gameLabel}`}
                  onClick={pause}
                >
                  Pause
                </button>
              </div>
            ) : (
              <div className="btn-frame">
                <button
                  className="btn btn-secondary"
                  type="button"
                  aria-label={`Resume session for ${gameLabel}`}
                  onClick={resume}
                >
                  Resume
                </button>
              </div>
            )}
            <div className="btn-frame">
              <button
                className="btn btn-secondary"
                type="button"
                aria-label={`Stop session for ${gameLabel}`}
                onClick={stop}
              >
                Stop
              </button>
            </div>
          </>
        ) : state.active || state.pending ? (
          <p className="muted timer-hint">
            {state.active
              ? `Session running for ${state.active.gameName}`
              : `Confirm the pending session for ${state.pending?.gameName ?? "another game"}`}
          </p>
        ) : (
          <div className="btn-frame">
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Start session for ${gameLabel}`}
              onClick={() => start(entry.id, gameLabel)}
            >
              Start
            </button>
          </div>
        )}
      </div>
      <p className="field-hint timer-note">
        Sessions under 6 minutes aren&apos;t saved. Time is rounded to 0.1 h.
      </p>
      {tooShort && (
        <p className="timer-too-short" role="status">
          Session too short to save
        </p>
      )}
      {pending && (
        <form className="session-confirm" onSubmit={(event) => void handleSave(event)}>
          <p className="session-confirm-title">{describeDurationPrompt(pending.durationMs)}</p>
          <div className="session-fields">
            <div className="field">
              <label htmlFor={`session-hours-${entry.id}`}>Hours</label>
              <div className="input-frame">
                <input
                  id={`session-hours-${entry.id}`}
                  className="input"
                  type="text"
                  inputMode="numeric"
                  value={hours}
                  onChange={(event) => setHours(event.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor={`session-minutes-${entry.id}`}>Minutes</label>
              <div className="input-frame">
                <input
                  id={`session-minutes-${entry.id}`}
                  className="input"
                  type="text"
                  inputMode="numeric"
                  value={minutes}
                  onChange={(event) => setMinutes(event.target.value)}
                />
              </div>
            </div>
          </div>
          {!savable ? (
            <p className="field-hint timer-note" role="status">
              Session too short to save (under 6 minutes).
            </p>
          ) : (
            <p className="field-hint timer-note">
              Saved as {formatHours(roundedHours)} (rounded to 0.1 h).
            </p>
          )}
          {inputError && (
            <div className="alert" role="alert">
              {inputError}
            </div>
          )}
          {saveError && (
            <div className="alert" role="alert">
              {saveError}
            </div>
          )}
          {entry.status === "backlog" && (
            <label className="session-checkbox">
              <input
                type="checkbox"
                checked={switchToPlaying}
                onChange={(event) => setSwitchToPlaying(event.target.checked)}
              />
              Move to playing
            </label>
          )}
          <div className="confirm-actions">
            <div className="btn-frame">
              <button className="btn" type="submit" disabled={!savable || saving}>
                {saving ? "Saving" : "Save"}
              </button>
            </div>
            <div className="btn-frame">
              <button
                className="btn btn-secondary"
                type="button"
                disabled={saving}
                onClick={cancelPending}
              >
                Discard
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
