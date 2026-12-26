import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  apiErrorMessage,
  login as apiLogin,
  logout as apiLogout,
  onSessionLost,
  refreshSession,
  register as apiRegister,
} from "../api/client.js";
import type { LoginInput, RegisterInput, User } from "../api/types.js";

export type AuthStatus = "restoring" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  status: AuthStatus;
  user: User | null;
  error: string | null;
  login: (input: LoginInput) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const isMissingSession = (message: string) =>
  message === "Missing refresh token" ||
  message === "Invalid refresh token" ||
  message === "Refresh token already used" ||
  message === "Refresh token expired";

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [status, setStatus] = useState<AuthStatus>("restoring");
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = onSessionLost(() => {
      if (!active) return;
      setUser(null);
      setStatus("unauthenticated");
    });

    if (status === "restoring") {
      refreshSession()
        .then((session) => {
          if (!active) return;
          setUser(session.user);
          setError(null);
          setStatus("authenticated");
        })
        .catch((err: unknown) => {
          if (!active) return;
          const message = apiErrorMessage(err);
          setUser(null);
          setError(isMissingSession(message) ? null : message);
          setStatus("unauthenticated");
        });
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, [status]);

  const login = useCallback(async (input: LoginInput) => {
    const loggedIn = await apiLogin(input);
    setUser(loggedIn);
    setError(null);
    setStatus("authenticated");
    return loggedIn;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const registered = await apiRegister(input);
    setUser(registered);
    setError(null);
    setStatus("authenticated");
    return registered;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      setUser(null);
      setError(null);
      setStatus("unauthenticated");
    }
  }, []);

  return (
    <AuthContext.Provider value={{ status, user, error, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
};
