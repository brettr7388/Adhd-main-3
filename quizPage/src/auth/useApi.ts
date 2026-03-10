import { useMemo } from "react";
import { useAuth } from "./AuthContext";
import { makeApiFetch } from "./apiFetch";

export function useApi() {
  const { tryRefreshOnce, logout } = useAuth();

  return useMemo(() => {
    return makeApiFetch(tryRefreshOnce, logout);
  }, [tryRefreshOnce, logout]);
}
