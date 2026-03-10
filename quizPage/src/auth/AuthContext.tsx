import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { loadAuth, saveAuth, clearAuth } from "./authStorage";
import type { AuthBundle } from "./authStorage";
import { useNavigate } from "react-router-dom";

type AuthCtx = {
  auth: AuthBundle | null;
  isAuthed: boolean;
  setAuth: (b: AuthBundle | null) => void;
  logout: () => void;
  tryRefreshOnce: () => Promise<AuthBundle | null>;
};

const AuthContext = createContext<AuthCtx | null>(null);

const nowSec = () => Math.floor(Date.now() / 1000);

// tweak these
const EXPIRY_BUFFER_SEC = 5;   // refresh 5s before exp to avoid race
const HANDOFF_LOGIN_ROUTE = "/login"; // where to send on logout

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();

  const [auth, _setAuth] = useState<AuthBundle | null>(() => loadAuth());

  const refreshInFlightRef = useRef<Promise<AuthBundle | null> | null>(null);
  const refreshAttemptedAtExpRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const logout = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    refreshInFlightRef.current = null;
    refreshAttemptedAtExpRef.current = null;

    clearAuth();
    _setAuth(null);

    navigate(HANDOFF_LOGIN_ROUTE, { replace: true });
  };

  const setAuth = (b: AuthBundle | null) => {
    if (!b) {
      logout();
      return;
    }
    saveAuth(b);
    _setAuth(b);
  };

  // Calls your refresh endpoint ONCE for a given expired jwtExp.
  const tryRefreshOnce = async (): Promise<AuthBundle | null> => {
    const current = loadAuth(); 
    if (!current) return null;

    // If refresh token itself is expired, no point
    if (current.refreshExp <= nowSec()) return null;

    // If token isn't expired yet, just return current
    if (current.jwtExp > nowSec() + EXPIRY_BUFFER_SEC) return current;

    // Ensure we only do ONE refresh attempt per expiry moment
    // (Prevents repeated refresh loops if refresh endpoint is failing)
    const lastAttemptedForExp = refreshAttemptedAtExpRef.current;
    if (lastAttemptedForExp === current.jwtExp) {
      return null;
    }

    // Single-flight: if a refresh is already happening, wait for it
    if (refreshInFlightRef.current) {
      return await refreshInFlightRef.current;
    }

    refreshAttemptedAtExpRef.current = current.jwtExp;

    refreshInFlightRef.current = (async () => {
      try {
        const res = await fetch("/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          // adjust body shape to match your backend
          body: JSON.stringify({
            refresh_token: current.refreshToken
          }),
        });

        if (!res.ok) return null;

        const updated: AuthBundle = await res.json();

        // Optional sanity: ensure it actually extended expiry
        if (!updated?.jwt || typeof updated.jwtExp !== "number") return null;

        saveAuth(updated);
        _setAuth(updated);
        return updated;
      } catch {
        return null;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    return await refreshInFlightRef.current;
  };

  // Proactive timer: refresh shortly before expiry
  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!auth) return;

    const secondsUntilRefresh = (auth.jwtExp - EXPIRY_BUFFER_SEC) - nowSec();

    // already (near) expired -> attempt refresh immediately
    const ms = Math.max(0, secondsUntilRefresh * 1000);

    timerRef.current = window.setTimeout(async () => {
      const refreshed = await tryRefreshOnce();
      if (!refreshed) logout();
    }, ms);

    return () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [auth?.jwtExp]); // re-arm timer whenever exp changes

  const value = useMemo<AuthCtx>(() => ({
    auth,
    isAuthed: !!auth && auth.jwtExp > nowSec(),
    setAuth,
    logout,
    tryRefreshOnce,
  }), [auth]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
