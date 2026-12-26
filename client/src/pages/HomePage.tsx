import { useState } from "react";
import { apiErrorMessage } from "../api/client.js";
import { StatusRing } from "../components/StatusRing.js";
import { useAuth } from "../context/AuthContext.js";

export const HomePage = () => {
  const { user, logout } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogout = async () => {
    setSigningOut(true);
    setError(null);
    try {
      await logout();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <section className="stack">
      <span className="eyebrow">Session active</span>
      <h1>Backlog Clear</h1>
      <StatusRing state="idle" label="Connected" />
      <div className="panel stack">
        <h2>Profile</h2>
        <p>
          <span className="muted">Username: </span>
          {user?.username}
        </p>
        <p>
          <span className="muted">Email: </span>
          {user?.email}
        </p>
        <div className="btn-frame">
          <button className="btn btn-secondary" type="button" onClick={handleLogout} disabled={signingOut}>
            {signingOut ? "Logging out" : "Log out"}
          </button>
        </div>
      </div>
      <div aria-live="polite">
        {signingOut && <StatusRing state="loading" label="Logging out" />}
        {!signingOut && error && (
          <div className="stack">
            <StatusRing state="error" label="Logout error" />
            <div className="alert" role="alert">
              {error}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
