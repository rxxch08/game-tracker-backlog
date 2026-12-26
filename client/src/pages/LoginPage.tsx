import { Link } from "react-router-dom";
import { StatusRing } from "../components/StatusRing.js";

export const LoginPage = () => (
  <section className="panel stack">
    <span className="eyebrow">Access terminal</span>
    <h1>Log in</h1>
    <p className="muted">Sign in to your account.</p>
    <StatusRing state="idle" label="Ready" />
    <Link to="/register">Create an account</Link>
  </section>
);
