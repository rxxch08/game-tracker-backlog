import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  apiErrorMessage,
  getEntry,
  updateEntry,
} from "../api/client.js";
import {
  buildSessionPatch,
  canSaveDuration,
  clearForEntry,
  discardPending,
  elapsedMs,
  emptyTimerState,
  loadTimerState,
  pauseSession,
  resumeSession,
  saveTimerState,
  startSession,
  stopSession,
  type TimerState,
} from "../utils/sessionTimer.js";
import { useAuth } from "./AuthContext.js";

type SavePendingInput = {
  durationMs: number;
  switchToPlaying: boolean;
};

type TimerContextValue = {
  state: TimerState;
  tooShortEntryId: string | null;
  now: number;
  elapsed: (entryId: string) => number;
  start: (entryId: string, gameName: string) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  cancelPending: () => void;
  removeForEntry: (entryId: string) => void;
  savePending: (input: SavePendingInput) => Promise<boolean>;
  saving: boolean;
  saveError: string | null;
  clearSaveError: () => void;
};

const TimerContext = createContext<TimerContextValue | null>(null);

export const TimerProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<TimerState>(() =>
    userId ? loadTimerState(userId) : emptyTimerState(),
  );
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tooShortEntryId, setTooShortEntryId] = useState<string | null>(null);
  const stateRef = useRef(state);
  const savingRef = useRef(false);

  const update = useCallback((updater: (current: TimerState) => TimerState) => {
    setState((current) => {
      const next = updater(current);
      stateRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    const loaded = userId ? loadTimerState(userId) : emptyTimerState();
    stateRef.current = loaded;
    setState(loaded);
    setHydratedFor(userId);
    setSaveError(null);
    setTooShortEntryId(null);
  }, [userId]);

  useEffect(() => {
    if (userId && hydratedFor === userId) {
      saveTimerState(userId, state);
    }
  }, [state, userId, hydratedFor]);

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const interval = window.setInterval(refresh, 1000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const elapsed = useCallback(
    (entryId: string) =>
      state.active?.entryId === entryId ? elapsedMs(state.active, now) : 0,
    [state.active, now],
  );

  const start = useCallback(
    (entryId: string, gameName: string) => {
      setTooShortEntryId(null);
      update((current) => startSession(current, entryId, gameName, Date.now()));
      setNow(Date.now());
    },
    [update],
  );

  const pause = useCallback(() => {
    update((current) => pauseSession(current, Date.now()));
    setNow(Date.now());
  }, [update]);

  const resume = useCallback(() => {
    update((current) => resumeSession(current, Date.now()));
    setNow(Date.now());
  }, [update]);

  const stop = useCallback(() => {
    const now = Date.now();
    const active = stateRef.current.active;
    if (active && !canSaveDuration(elapsedMs(active, now))) {
      setTooShortEntryId(active.entryId);
    } else {
      setTooShortEntryId(null);
    }
    update((current) => stopSession(current, now));
    setNow(now);
  }, [update]);

  const cancelPending = useCallback(() => {
    update(discardPending);
    setSaveError(null);
  }, [update]);

  const removeForEntry = useCallback(
    (entryId: string) => {
      setTooShortEntryId((current) => (current === entryId ? null : current));
      update((current) => clearForEntry(current, entryId));
    },
    [update],
  );

  const savePending = useCallback(
    async ({ durationMs, switchToPlaying }: SavePendingInput): Promise<boolean> => {
      if (savingRef.current) return false;
      const pending = stateRef.current.pending;
      if (!pending) return false;

      savingRef.current = true;
      setSaving(true);
      setSaveError(null);
      try {
        const { entry } = await getEntry(pending.entryId);
        const patch = buildSessionPatch(
          entry.hoursPlayed,
          durationMs,
          entry.status,
          switchToPlaying,
        );
        await updateEntry(pending.entryId, patch);
        update((current) => ({ ...current, pending: null }));
        return true;
      } catch (err) {
        setSaveError(apiErrorMessage(err));
        return false;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [update],
  );

  const clearSaveError = useCallback(() => setSaveError(null), []);

  return (
    <TimerContext.Provider
      value={{
        state,
        tooShortEntryId,
        now,
        elapsed,
        start,
        pause,
        resume,
        stop,
        cancelPending,
        removeForEntry,
        savePending,
        saving,
        saveError,
        clearSaveError,
      }}
    >
      {children}
    </TimerContext.Provider>
  );
};

export const useTimer = (): TimerContextValue => {
  const context = useContext(TimerContext);
  if (!context) {
    throw new Error("useTimer must be used inside TimerProvider");
  }
  return context;
};
