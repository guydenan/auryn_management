import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { api } from "./api";

type AuthUser = { id: number; name: string; email: string; role: "admin" | "staff" };

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  needsSetup: boolean;
  login: (email: string, password: string) => Promise<void>;
  bootstrapAdmin: (data: { name: string; email: string; phone?: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const status = await api.get<{ needsSetup: boolean }>("/auth/setup-status");
      setNeedsSetup(status.needsSetup);
      if (!status.needsSetup) {
        const me = await api.get<{ user: AuthUser | null }>("/auth/me");
        setUser(me.user);
      } else {
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const loggedInUser = await api.post<AuthUser>("/auth/login", { email, password });
    setUser(loggedInUser);
  }, []);

  const bootstrapAdmin = useCallback(
    async (data: { name: string; email: string; phone?: string; password: string }) => {
      const createdUser = await api.post<AuthUser>("/auth/bootstrap-admin", data);
      setUser(createdUser);
      setNeedsSetup(false);
    },
    []
  );

  const logout = useCallback(async () => {
    await api.post("/auth/logout");
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, needsSetup, login, bootstrapAdmin, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
