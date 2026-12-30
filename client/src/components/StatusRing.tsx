export type StatusState = "idle" | "loading" | "error";

type StatusRingProps = {
  state: StatusState;
  label: string;
  size?: "compact" | "hero";
};

export const StatusRing = ({ state, label, size = "compact" }: StatusRingProps) => (
  <div
    className={`status${size === "hero" ? " status--hero" : ""}`}
    data-state={state}
    role="status"
    aria-live="polite"
  >
    <span
      className={`status-ring${size === "hero" ? " status-ring--hero" : ""}`}
      aria-hidden="true"
    >
      {size === "hero" && (
        <>
          <span className="status-triangle status-triangle--top" />
          <span className="status-triangle status-triangle--right" />
          <span className="status-triangle status-triangle--bottom" />
          <span className="status-triangle status-triangle--left" />
        </>
      )}
    </span>
    <span>{label}</span>
  </div>
);
