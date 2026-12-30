import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { apiErrorMessage } from "../api/client.js";
import { Field } from "../components/Field.js";
import { OnboardingSteps } from "../components/OnboardingSteps.js";
import { StatusRing } from "../components/StatusRing.js";
import { useAuth } from "../context/AuthContext.js";

export const LoginPage = () => {
  const { login, error: sessionError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login({ identifier: identifier.trim(), password });
      navigate(from, { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const ringState = submitting ? "loading" : error ? "error" : "idle";
  const ringLabel = submitting
    ? "Authenticating"
    : error
      ? "Authentication failed"
      : "Standby";

  return (
    <div className="auth-layout">
      <aside className="auth-aside">
        <h1>Backlog Clear</h1>
        <p className="auth-tagline">Find out when you'll finally finish your list.</p>
        <OnboardingSteps />
        <StatusRing state={ringState} label={ringLabel} />
      </aside>
      <section className="panel stack auth-form-side">
        <h2>Log in</h2>
        {sessionError && (
          <div className="alert" data-tone="warning" role="alert">
            {sessionError}
          </div>
        )}
        <form className="stack" onSubmit={handleSubmit} noValidate>
          <Field
            label="Username or email"
            name="identifier"
            autoComplete="username"
            required
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
          />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="btn-frame">
            <button className="btn" type="submit" disabled={submitting}>
              {submitting ? "Authenticating" : "Log in"}
            </button>
          </div>
        </form>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <p className="muted">
          No account? <Link to="/register">Create one</Link>
        </p>
      </section>
    </div>
  );
};
