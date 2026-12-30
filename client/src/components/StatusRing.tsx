export type StatusState = "idle" | "loading" | "error";

type StatusRingProps = {
  state: StatusState;
  label: string;
};

export const StatusRing = ({ state, label }: StatusRingProps) => (
  <div className="status" data-state={state} role="status" aria-live="polite">
    <span className="status-ring" aria-hidden="true" />
    <span>{label}</span>
  </div>
);
