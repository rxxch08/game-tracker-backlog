import { Navigate, Outlet, useLocation } from "react-router-dom";
import { StatusRing } from "./StatusRing.js";
import { useAuth } from "../context/AuthContext.js";

export const ProtectedRoute = () => {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "restoring") {
    return (
      <section className="stack" aria-busy="true">
        <StatusRing state="loading" label="Restoring session" />
      </section>
    );
  }

  if (status === "unauthenticated") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
};
