import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { apiErrorMessage } from "../api/client.js";
import { Field } from "../components/Field.js";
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

  return (
    <section className="panel stack">
      <span className="eyebrow">Access terminal</span>
      <h1>Log in</h1>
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
      <div aria-live="polite">
        {submitting && <StatusRing state="loading" label="Authenticating" />}
        {!submitting && error && (
          <div className="stack">
            <StatusRing state="error" label="Authentication failed" />
            <div className="alert" role="alert">
              {error}
            </div>
          </div>
        )}
      </div>
      <p className="muted">
        No account? <Link to="/register">Create one</Link>
      </p>
    </section>
  );
};
