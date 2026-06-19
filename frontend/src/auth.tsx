import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "./api";
import { registerPush } from "./push";

export type User = {
  id: string;
  email: string;
  name: string;
  role: string;
  picture?: string | null;
  bio?: string | null;
  country?: string;
  email_verified?: boolean;
  subscriber_count: number;
  total_support_score: number;
  credit_balance?: number;
  language?: string;
  created_at: string;
};

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name: string, role?: string, country?: string) => Promise<void>;
  loginWithGoogleSession: (sessionId: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setUser: (u: User | null) => void;
};

const AuthCtx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const t = await api.getToken();
      if (!t) {
        setUser(null);
        return;
      }
      const u = await api.me();
      setUser(u as User);
      // best-effort push registration after we know we're authenticated
      registerPush().catch(() => {});
    } catch {
      setUser(null);
      await api.clearToken();
    }
  }, []);

  useEffect(() => {
    (async () => {
      await refresh();
      setLoading(false);
    })();
  }, [refresh]);

  const login = async (email: string, password: string) => {
    const r: any = await api.login({ email, password });
    await api.setToken(r.access_token);
    setUser(r.user);
    registerPush().catch(() => {});
  };

  const register = async (email: string, password: string, name: string, role?: string, country?: string) => {
    const r: any = await api.register({ email, password, name, role, country });
    await api.setToken(r.access_token);
    setUser(r.user);
    registerPush().catch(() => {});
  };

  const loginWithGoogleSession = async (sessionId: string) => {
    const r: any = await api.googleSession(sessionId);
    await api.setToken(r.access_token);
    setUser(r.user);
    registerPush().catch(() => {});
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {}
    await api.clearToken();
    setUser(null);
  };

  return (
    <AuthCtx.Provider value={{ user, loading, login, register, loginWithGoogleSession, logout, refresh, setUser }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
