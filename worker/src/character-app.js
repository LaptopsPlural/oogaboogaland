// The island's GitHub App, the one way the Worker writes to anyone's repository (docs/character-repos.md, Saving from the
// island): a player installs it on their own `ooga-characters` and nothing else, and the studio's Save commits their
// look there. Configured by CHARACTER_APP_ID, CHARACTER_APP_KEY (the App's private key as GitHub gives it, PKCS#1 or
// PKCS#8 PEM) and CHARACTER_APP_SLUG (its name in github.com/apps/<slug>). Each save asks GitHub for a token good for an
// hour, limited to that one repository and to its contents, and lets it go: no token is stored anywhere.

const FETCH_MS = 8000, AGENT = "oogaboogaland-character-app";

export const appConfigured = (env) => !!(env.CHARACTER_APP_ID && env.CHARACTER_APP_KEY && env.CHARACTER_APP_SLUG);
export const installUrl = (env) => appConfigured(env) ? `https://github.com/apps/${encodeURIComponent(env.CHARACTER_APP_SLUG)}/installations/new` : null;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromPem = (pem) => Uint8Array.from(atob(pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));

// DER length and a PKCS#1 RSA key wrapped as PKCS#8, which is all WebCrypto takes.
const derLength = (n) => n < 128 ? [n] : n < 256 ? [0x81, n] : n < 65536 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
const der = (tag, body) => Uint8Array.from([tag, ...derLength(body.length), ...body]);
const RSA_ALGORITHM = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
export const pkcs8Of = (pem) => {
  const bytes = fromPem(pem);
  if (!/BEGIN RSA PRIVATE KEY/.test(pem)) return bytes;
  return der(0x30, [0x02, 0x01, 0x00, ...RSA_ALGORITHM, ...der(0x04, [...bytes])]);
};

const keys = new Map();
const signingKey = (pem) => {
  let key = keys.get(pem);
  if (!key) keys.set(pem, key = crypto.subtle.importKey("pkcs8", pkcs8Of(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]));
  return key;
};

// The App's own JWT (RS256), good for nine minutes, back-dated a minute for GitHub's clock.
export const appJwt = async (env, now = Math.floor(Date.now() / 1000)) => {
  const head = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const body = b64url(new TextEncoder().encode(JSON.stringify({ iat: now - 60, exp: now + 540, iss: String(env.CHARACTER_APP_ID) })));
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await signingKey(env.CHARACTER_APP_KEY.replace(/\\n/g, "\n")), new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(signature)}`;
};

const call = async (path, token, init = {}) => fetch(`https://api.github.com/${path}`, { ...init, redirect: "manual", signal: AbortSignal.timeout(FETCH_MS),
  headers: { accept: "application/vnd.github+json", "user-agent": AGENT, "x-github-api-version": "2022-11-28", authorization: `Bearer ${token}`,
    ...(init.body ? { "content-type": "application/json" } : null) } });

// A token for one repository's contents, or null where the App is not installed on it.
export const repositoryToken = async (env, full, repoId) => {
  const jwt = await appJwt(env);
  const found = await call(`repos/${full}/installation`, jwt);
  if (found.status === 404) return null;
  if (!found.ok) throw new Error(`GitHub answered ${found.status}`);
  const { id } = await found.json();
  const made = await call(`app/installations/${id}/access_tokens`, jwt, { method: "POST", body: JSON.stringify({ repository_ids: [repoId], permissions: { contents: "write" } }) });
  // An installation that leaves this repository out (the player chose others) answers 422.
  if (made.status === 422 || made.status === 404) return null;
  if (!made.ok) throw new Error(`GitHub answered ${made.status}`);
  return (await made.json()).token;
};

const base64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

// A file on the repository's default branch: its blob's sha and its text (small files only), or null where none is.
export const readFile = async (token, full, path, branch) => {
  const reply = await call(`repos/${full}/contents/${path}?ref=${encodeURIComponent(branch)}`, token);
  if (reply.status === 404) return null;
  if (!reply.ok) throw new Error(`GitHub answered ${reply.status}`);
  const body = await reply.json();
  if (Array.isArray(body) || body.type !== "file") return { sha: null, text: null, directory: true };
  let text = null;
  if (body.encoding === "base64" && body.content) text = new TextDecoder().decode(Uint8Array.from(atob(body.content.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
  return { sha: body.sha, text };
};

// One file written as one commit, refused by GitHub (409) when the file is no longer at `sha` (null: there was none).
export const writeFile = async (token, full, path, branch, text, sha, message, author) => {
  const reply = await call(`repos/${full}/contents/${path}`, token, { method: "PUT",
    body: JSON.stringify({ message, content: base64(text), branch, author, ...(sha ? { sha } : null) }) });
  if (reply.status === 409 || reply.status === 422) return { conflict: true };
  if (!reply.ok) throw new Error(`GitHub answered ${reply.status}`);
  const body = await reply.json();
  return { commit: body.commit?.sha || null };
};

export const branchOf = async (token, repoId) => {
  const reply = await call(`repositories/${repoId}`, token);
  if (!reply.ok) throw new Error(`GitHub answered ${reply.status}`);
  const body = await reply.json();
  return { branch: body.default_branch, full: body.full_name };
};
