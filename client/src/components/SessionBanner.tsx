import { useTimer } from "../context/TimerContext.js";
import {
  describeDurationPrompt,
  elapsedMs,
  formatClock,
} from "../utils/sessionTimer.js";

export const SessionBanner = () => {
  const { state, now, pause, resume, stop } = useTimer();

  if (state.active) {
    const active = state.active;
    return (
      <div className="session-banner" role="status">
        <time className="timer-clock" aria-label="Active session elapsed time">
          {formatClock(elapsedMs(active, now))}
        </time>
        <span className="muted">
          {active.gameName} {active.startedAt === null ? "(paused)" : "(playing)"}
        </span>
        <div className="timer-actions">
          {active.startedAt !== null ? (
            <div className="btn-frame">
              <button className="btn btn-secondary" type="button" onClick={pause}>
                Pause
              </button>
            </div>
          ) : (
            <div className="btn-frame">
              <button className="btn btn-secondary" type="button" onClick={resume}>
                Resume
              </button>
            </div>
          )}
          <div className="btn-frame">
            <button className="btn btn-secondary" type="button" onClick={stop}>
              Stop
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (state.pending) {
    return (
      <div className="session-banner" role="status">
        <span>
          {state.pending.gameName}: {describeDurationPrompt(state.pending.durationMs)}
        </span>
        <span className="muted">Confirm or discard the session on the game card.</span>
      </div>
    );
  }

  return null;
};
