import { loadAuth, clearAuth } from "./authStorage";
import type { AuthBundle } from "./authStorage";

const nowSec = () => Math.floor(Date.now() / 1000);

export function makeApiFetch(getRefreshedAuth: () => Promise<AuthBundle | null>, onLogout: () => void) {
  return async function apiFetch(input: RequestInfo, init: RequestInit = {}) {
    let auth = loadAuth();

    // If missing, logout
    if (!auth) {
      onLogout();
      throw new Error("NO_AUTH");
    }

    // If expired, try refresh once
    if (auth.jwtExp <= nowSec()) {
      auth = await getRefreshedAuth();
      if (!auth) {
        clearAuth();
        onLogout();
        throw new Error("AUTH_EXPIRED_REFRESH_FAILED");
      }
    }

    const headers = new Headers(init.headers || {});
    headers.set("Authorization", `Bearer ${auth.jwt}`);
    // only set JSON if you’re sending JSON; otherwise leave as-is
    if (!headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json");
    }

    const res = await fetch(input, { ...init, headers });

    // If backend says unauthorized, try ONE refresh then retry ONE time
    if (res.status === 401 || res.status === 403) {
      const refreshed = await getRefreshedAuth();
      if (!refreshed) {
        clearAuth();
        onLogout();
        throw new Error("AUTH_401_REFRESH_FAILED");
      }

      const headers2 = new Headers(init.headers || {});
      headers2.set("Authorization", `Bearer ${refreshed.jwt}`);
      if (!headers2.has("Content-Type") && init.body) {
        headers2.set("Content-Type", "application/json");
      }

      const res2 = await fetch(input, { ...init, headers: headers2 });
      if (res2.status === 401 || res2.status === 403) {
        clearAuth();
        onLogout();
        throw new Error("AUTH_STILL_UNAUTHORIZED");
      }
      return res2;
    }

    return res;
  };
}
