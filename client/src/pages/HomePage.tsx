import { StatusRing } from "../components/StatusRing.js";

export const HomePage = () => (
  <section className="stack">
    <span className="eyebrow">Backlog Clear</span>
    <h1>Backlog Clear</h1>
    <p className="muted">Protected area.</p>
    <StatusRing state="idle" label="Ready" />
  </section>
);
