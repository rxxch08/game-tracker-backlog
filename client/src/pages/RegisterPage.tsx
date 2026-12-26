import { Link } from "react-router-dom";
import { StatusRing } from "../components/StatusRing.js";

export const RegisterPage = () => (
  <section className="panel stack">
    <span className="eyebrow">New profile</span>
    <h1>Sign up</h1>
    <p className="muted">Create an account.</p>
    <StatusRing state="idle" label="Ready" />
    <Link to="/login">Log in</Link>
  </section>
);
