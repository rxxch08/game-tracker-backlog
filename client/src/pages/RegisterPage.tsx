import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiErrorMessage, apiErrorFieldErrors } from "../api/client.js";
import { Field } from "../components/Field.js";
import { OnboardingSteps } from "../components/OnboardingSteps.js";
import { StatusRing } from "../components/StatusRing.js";
import { useAuth } from "../context/AuthContext.js";

const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,24}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Errors = Partial<Record<"username" | "email" | "password", string>>;

const validate = (input: { username: string; email: string; password: string }): Errors => {
  const errors: Errors = {};
  if (!USERNAME_PATTERN.test(input.username)) {
    errors.username = "Username must be 3-24 characters: letters, digits or underscores";
  }
  if (input.email.length > 254 || !EMAIL_PATTERN.test(input.email)) {
    errors.email = "Invalid email address";
  }
  const passwordBytes = new TextEncoder().encode(input.password).length;
  if (input.password.length < 8) {
    errors.password = "Password must be at least 8 characters";
  } else if (passwordBytes > 72) {
    errors.password = "Password is too long (72 bytes max)";
  }
  return errors;
};

export const RegisterPage = () => {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Errors>({});

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = { username: username.trim(), email: email.trim(), password };
    const validation = validate(input);
    if (Object.keys(validation).length > 0) {
      setFieldErrors(validation);
      setError(null);
      return;
    }

    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      await register(input);
      navigate("/", { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err));
      const serverErrors = apiErrorFieldErrors(err);
      setFieldErrors({
        username: serverErrors.username?.[0],
        email: serverErrors.email?.[0],
        password: serverErrors.password?.[0],
      });
    } finally {
      setSubmitting(false);
    }
  };

  const ringState = submitting ? "loading" : error ? "error" : "idle";
  const ringLabel = submitting
    ? "Creating profile"
    : error
      ? "Registration failed"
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
        <span className="eyebrow">New profile</span>
        <h2>Sign up</h2>
        <form className="stack" onSubmit={handleSubmit} noValidate>
          <Field
            label="Username"
            name="username"
            autoComplete="username"
            hint="3-24 characters: letters, digits or underscores"
            error={fieldErrors.username}
            required
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            error={fieldErrors.email}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="At least 8 characters, 72 bytes max"
            error={fieldErrors.password}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="btn-frame">
            <button className="btn" type="submit" disabled={submitting}>
              {submitting ? "Creating profile" : "Create account"}
            </button>
          </div>
        </form>
        {error && (
          <div className="alert" role="alert">
            {error}
          </div>
        )}
        <p className="muted">
          Already registered? <Link to="/login">Log in</Link>
        </p>
      </section>
    </div>
  );
};
