// Reads a contributor's character repository (docs/character-repos.md) at its default branch's head commit and writes
// each baked character it names into src/characters-baked/, after the validator the island shares and the ownership
// rule: a repository holds only characters whose GitHub login is its owner's. Nothing in it is run.
//   node scripts/character-repo.mjs <owner>/<repository>
// GITHUB_TOKEN, when set, is sent to the GitHub API alone; the files are read by commit from GitHub's raw host.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBaked } from "./character-bake.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, REPO = /^[A-Za-z0-9._-]{1,100}$/, SHA = /^[a-f0-9]{40}$/;
export const MANIFEST_BYTES = 4096, CHARACTERS_PER_REPO = 4;

const api = async (path) => {
  const headers = { accept: "application/vnd.github+json", "user-agent": "oogaboogaland-character-repo" };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const reply = await fetch(`https://api.github.com/${path}`, { headers, redirect: "error" });
  if (!reply.ok) throw new Error(`GitHub answered ${reply.status} for ${path}`);
  return reply.json();
};
// A file at an exact commit, read no further than `limit` bytes.
const file = async (owner, repo, sha, path, limit) => {
  const reply = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${path}`, { redirect: "error" });
  if (!reply.ok) throw new Error(`${path}: GitHub answered ${reply.status}`);
  const text = await reply.text();
  if (Buffer.byteLength(text) > limit) throw new Error(`${path}: larger than ${limit} bytes`);
  return text;
};

export const readRepository = async (full) => {
  const [owner, repo] = String(full).split("/");
  if (!NAME.test(owner || "") || !REPO.test(repo || "")) throw new Error("Name a repository as <owner>/<repository>");
  const info = await api(`repos/${owner}/${repo}`);
  if (info.private || info.visibility !== "public") throw new Error("A character repository must be public");
  if (info.owner?.type !== "User") throw new Error("A character repository belongs to a person's own account");
  const login = info.owner.login, head = await api(`repos/${owner}/${repo}/commits/${encodeURIComponent(info.default_branch)}`);
  if (!SHA.test(head.sha || "")) throw new Error("No head commit");
  const manifest = JSON.parse(await file(login, info.name, head.sha, "ooga.json", MANIFEST_BYTES));
  if (!manifest || manifest.standard !== 1 || !Array.isArray(manifest.characters) || !manifest.characters.length
    || manifest.characters.length > CHARACTERS_PER_REPO || Object.keys(manifest).some((k) => k !== "standard" && k !== "characters")
    || !manifest.characters.every((h) => NAME.test(h)) || new Set(manifest.characters.map((h) => h.toLowerCase())).size !== manifest.characters.length)
    throw new Error("ooga.json: { \"standard\": 1, \"characters\": [up to four handles] }");
  const out = [];
  for (const handle of manifest.characters) {
    const text = await file(login, info.name, head.sha, `characters/${handle}/character.json`, 2 * 1024 * 1024);
    const problem = checkBaked(text);
    if (problem) throw new Error(`${handle}: ${problem}`);
    const data = JSON.parse(text), c = data.character;
    if (c.handle !== handle) throw new Error(`${handle}: its file names ${c.handle}`);
    if ((c.github || c.handle).toLowerCase() !== login.toLowerCase()) throw new Error(`${handle}: belongs to ${c.github || c.handle}, not ${login}`);
    out.push({ handle, text: JSON.stringify(data), source: { repository: `${login}/${info.name}`, repositoryId: info.id, ownerId: info.owner.id, commit: head.sha } });
  }
  return out;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = join(root, "src", "characters-baked"), index = join(dir, "sources.json");
  const characters = await readRepository(process.argv[2]);
  mkdirSync(dir, { recursive: true });
  let sources = {};
  try { sources = JSON.parse(readFileSync(index, "utf8")); } catch { /* None yet. */ }
  for (const { handle, text, source } of characters) {
    const old = sources[handle];
    if (old && (old.repositoryId !== source.repositoryId || old.ownerId !== source.ownerId)) throw new Error(`${handle} is already published from ${old.repository}`);
    writeFileSync(join(dir, `${handle}.json`), text + "\n");
    sources[handle] = source;
    console.log(`${handle}: ${source.repository} at ${source.commit.slice(0, 12)}`);
  }
  writeFileSync(index, JSON.stringify(Object.fromEntries(Object.entries(sources).sort()), null, 2) + "\n");
}
