/**
 * Dropbox client: OAuth 2.0 PKCE (redirect flow, no popup, no secret) with
 * refresh tokens, plus the few file endpoints the app needs.
 */

const CLIENT_ID = import.meta.env.VITE_DROPBOX_CLIENT_ID ?? "";
const TOKEN_KEY = "dropbox_auth";
const LEGACY_TOKEN_KEY = "dropbox_token";
const VERIFIER_KEY = "pkce_verifier";
const STATE_KEY = "pkce_state";

export type DropboxEntry = {
  ".tag": "file" | "folder" | "deleted";
  name: string;
  path_lower: string;
  path_display: string;
  id: string;
  size?: number;
  server_modified?: string;
  content_hash?: string;
};

type StoredAuth = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
};

export class DropboxError extends Error {
  constructor(
    message: string,
    public status: number,
    public kind: "auth" | "scope" | "not_found" | "other",
  ) {
    super(message);
  }
}

export const redirectUri = () => `${window.location.origin}/auth/callback`;

const randomString = (bytes: number) => {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return base64url(array);
};

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const challengeFor = async (verifier: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return base64url(new Uint8Array(digest));
};

export const isConfigured = () => Boolean(CLIENT_ID);

/* ---------------------------------- auth --------------------------------- */

const readAuth = (): StoredAuth | null => {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (raw) return JSON.parse(raw);
    const legacy = localStorage.getItem(LEGACY_TOKEN_KEY);
    if (legacy) return { accessToken: legacy };
  } catch {
    /* ignore corrupted data */
  }
  return null;
};

const writeAuth = (auth: StoredAuth | null) => {
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  if (auth) localStorage.setItem(TOKEN_KEY, JSON.stringify(auth));
  else localStorage.removeItem(TOKEN_KEY);
};

export const isLoggedIn = () => readAuth() !== null;

export const startLogin = async () => {
  const verifier = randomString(48);
  const state = randomString(16);
  localStorage.setItem(VERIFIER_KEY, verifier);
  localStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: "code",
    code_challenge: await challengeFor(verifier),
    code_challenge_method: "S256",
    token_access_type: "offline",
    state,
  });
  window.location.assign(
    `https://www.dropbox.com/oauth2/authorize?${params.toString()}`,
  );
};

const tokenRequest = async (body: Record<string, string>) => {
  const res = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...body }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new DropboxError(
      data.error_description || data.error || `HTTP ${res.status}`,
      res.status,
      "auth",
    );
  }
  return data as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
};

const storeTokenResponse = (
  data: Awaited<ReturnType<typeof tokenRequest>>,
  previousRefresh?: string,
) =>
  writeAuth({
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? previousRefresh,
    expiresAt: data.expires_in
      ? Date.now() + (data.expires_in - 60) * 1000
      : undefined,
  });

/**
 * If the current URL is the OAuth callback, exchanges the code for tokens,
 * cleans the URL and returns true. Returns false when there is nothing to do.
 */
export const handleRedirectCallback = async (): Promise<boolean> => {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const error = params.get("error_description") || params.get("error");
  const isCallback = window.location.pathname.startsWith("/auth/callback");
  if (!code && !error && !isCallback) return false;

  window.history.replaceState(null, "", "/");
  if (error) throw new DropboxError(error, 400, "auth");
  if (!code) return false;

  const verifier = localStorage.getItem(VERIFIER_KEY);
  const expectedState = localStorage.getItem(STATE_KEY);
  localStorage.removeItem(VERIFIER_KEY);
  localStorage.removeItem(STATE_KEY);

  if (!verifier || (expectedState && params.get("state") !== expectedState)) {
    throw new DropboxError("Invalid login session. Try again.", 400, "auth");
  }

  const data = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    code_verifier: verifier,
  });
  storeTokenResponse(data);
  return true;
};

let refreshing: Promise<string> | null = null;

const refreshAccessToken = (auth: StoredAuth) => {
  if (!auth.refreshToken) {
    writeAuth(null);
    throw new DropboxError("Session expired", 401, "auth");
  }
  refreshing ??= tokenRequest({
    grant_type: "refresh_token",
    refresh_token: auth.refreshToken,
  })
    .then((data) => {
      storeTokenResponse(data, auth.refreshToken);
      return data.access_token;
    })
    .catch((err) => {
      writeAuth(null);
      throw err;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
};

const getAccessToken = async () => {
  const auth = readAuth();
  if (!auth) throw new DropboxError("Not connected", 401, "auth");
  if (auth.expiresAt && Date.now() > auth.expiresAt) {
    return refreshAccessToken(auth);
  }
  return auth.accessToken;
};

export const logout = async () => {
  const auth = readAuth();
  writeAuth(null);
  if (auth) {
    fetch("https://api.dropboxapi.com/2/auth/token/revoke", {
      method: "POST",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    }).catch(() => {});
  }
};

/* --------------------------------- calls --------------------------------- */

/** Dropbox-API-Arg must be ASCII: escape non-ASCII characters (accents, etc). */
const apiArg = (value: unknown) =>
  JSON.stringify(value).replace(
    /[\u007f-￿]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );

const call = async (
  url: string,
  init: RequestInit,
  retried = false,
): Promise<Response> => {
  const token = await getAccessToken();
  const res = await fetch(url, {
    ...init,
    headers: { ...(init.headers as object), Authorization: `Bearer ${token}` },
  });
  if (res.ok) return res;

  const text = await res.text();
  if (res.status === 401 && !retried) {
    const auth = readAuth();
    if (auth?.refreshToken) {
      await refreshAccessToken(auth);
      return call(url, init, true);
    }
    writeAuth(null);
  }
  if (res.status === 401) throw new DropboxError(text, 401, "auth");
  if (res.status === 403 && text.includes("missing_scope"))
    throw new DropboxError(text, 403, "scope");
  if (res.status === 409 && text.includes("not_found"))
    throw new DropboxError(text, 409, "not_found");
  throw new DropboxError(text || `HTTP ${res.status}`, res.status, "other");
};

export const listFiles = async (): Promise<DropboxEntry[]> => {
  const entries: DropboxEntry[] = [];
  let res = await call("https://api.dropboxapi.com/2/files/list_folder", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: "", recursive: true, limit: 2000 }),
  });
  let data = await res.json();
  entries.push(...data.entries);
  while (data.has_more) {
    res = await call(
      "https://api.dropboxapi.com/2/files/list_folder/continue",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cursor: data.cursor }),
      },
    );
    data = await res.json();
    entries.push(...data.entries);
  }
  return entries.filter((e) => e[".tag"] === "file");
};

export const download = async (path: string): Promise<Blob> => {
  const res = await call("https://content.dropboxapi.com/2/files/download", {
    method: "POST",
    headers: { "Dropbox-API-Arg": apiArg({ path }) },
  });
  return res.blob();
};

/** Same as download, but returns null if the file does not exist. */
export const tryDownload = async (path: string): Promise<Blob | null> => {
  try {
    return await download(path);
  } catch (err) {
    if (err instanceof DropboxError && err.kind === "not_found") return null;
    throw err;
  }
};

/** Deletes a file; a file that is already gone is not an error. */
export const remove = async (path: string) => {
  try {
    await call("https://api.dropboxapi.com/2/files/delete_v2", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
  } catch (err) {
    if (err instanceof DropboxError && err.kind === "not_found") return;
    throw err;
  }
};

export const upload = async (path: string, data: Blob) => {
  const res = await call("https://content.dropboxapi.com/2/files/upload", {
    method: "POST",
    headers: {
      "Dropbox-API-Arg": apiArg({ path, mode: "overwrite", mute: true }),
      "Content-Type": "application/octet-stream",
    },
    body: data,
  });
  return res.json();
};
