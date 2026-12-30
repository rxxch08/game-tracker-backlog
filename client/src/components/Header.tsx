import { useState } from "react";
import { apiErrorMessage } from "../api/client.js";
import { StatusRing } from "./StatusRing.js";
import { useAuth } from "../context/AuthContext.js";

export const Header = () => {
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

  if (!user) return null;

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <span className="app-brand">Backlog Clear</span>
        <div className="app-header-user">
          <span className="app-username">{user.username}</span>
          <div className="btn-frame">
            <button
              className="btn btn-secondary"
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
            >
              {signingOut ? "Logging out" : "Log out"}
            </button>
          </div>
        </div>
      </div>
      {(signingOut || error) && (
        <div className="app-header-status" aria-live="polite">
          {signingOut && <StatusRing state="loading" label="Logging out" />}
          {!signingOut && error && (
            <div className="stack">
              <StatusRing state="error" label="Logout failed" />
              <div className="alert" role="alert">
                {error}
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  );
};
