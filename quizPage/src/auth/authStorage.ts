const KEY = "authBundle";

export type AuthBundle = {
  jwt: string;
  refreshToken: string;
  issuedAt: number;   
  jwtExp: number;     
  refreshExp: number;
};

export function loadAuth(): AuthBundle | null {
  const raw = sessionStorage.getItem(KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function saveAuth(bundle: AuthBundle) {
  sessionStorage.setItem(KEY, JSON.stringify(bundle));
}

export function clearAuth() {
  sessionStorage.removeItem(KEY);
}
