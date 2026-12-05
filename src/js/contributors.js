// The roster, built from the character registry, with bounded repository activity from oogatron snapshots
// (schemas 1-3; a schema-3 snapshot's `repos[].contributors` fans last-seen onto per-repository keys so
// work routes pick the matching cave). It gives each contributor a working (<1h), chilling (<24h) or
// sleeping (through 30 days) or away state, the active solo roster, and hashed traits with each character's `look` laid over them.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  // Clanking (working) within one hour, chillin until a day has passed,
  // asleep through 30 days, then away. The 60s hub interval re-samples these thresholds.
  // The windows themselves are roster-panel.js's (`stateAt`, `ageAt`), shared with Ooga Chat's Contributing Oogas.
  const MINUTE = 60 * 1e3, HOUR = 60 * MINUTE, WORK_WINDOW = HOUR, CHILL_WINDOW = 24 * HOUR;
  const { stateAt, ageAt } = BL.rosterPanel;
  const ENTROPY = "oogaboogax/entropylab", MAX_REPOS = 64;
  const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
  // Historical EntropyLab activity; a backend can refresh it with applyActivity.
  // One entry per file in src/characters/, in join order, but for invited guests (contributor-identities.js), whose
  // Ooga is no contributor's: it joins only as its owner's own avatar (`addInvited`).
  const invited = (c) => BL.contributorIdentities.invited(c.github || c.handle);
  const characters = BL.characters.all().filter((c) => !invited(c));
  // `look.maintainer` marks someone who keeps every project on the island: until
  // the backend reports their commits they are busy in all of them, whatever the
  // clock says (explicit debug roster modes take precedence). Delete the flag once
  // real activity arrives and the dates take over again.
  const roster = characters.map(({ handle, display, lastCommit, look }) => ({ name: handle, display: display || handle, lastCommitAt: lastCommit * 1e3, lastContributionAt: 0, activity: new Map([[ENTROPY, lastCommit * 1e3]]), maintainer: !!(look && look.maintainer) }));
  // Filter construction, not visibility: solo worlds do no work for absent Oogas.
  // Keep the canonical roster intact for activity, likenesses and stable indices.
  const params = new URLSearchParams(location.search);
  const solo = params.has("debug") && (params.get("solo") === "1" || params.get("solo") === "");
  const requestedStatus = params.has("debug") ? params.get("status") : null;
  const debugState = requestedStatus === "clankin" ? "working" : requestedStatus === "chillin" ? "chilling" : requestedStatus === "sleepin" ? "sleeping" : null;
  const character = params.get("character")?.trim().toLowerCase().replace(/^(?:gorilla|clanker)-/, "");
  const activeRoster = solo ? roster.filter((entry) => entry.name.toLowerCase() === character) : roster;
  const byName = new Map(roster.map((contributor) => [contributor.name.toLowerCase(), contributor]));
  characters.forEach((c, i) => { if (c.github) byName.set(c.github.toLowerCase(), roster[i]); });
  // One server-vouched-for default per page, installed before the first scene.
  // Append rather than reorder: the bundled crew keeps its indices and NPC signature.
  let temporary = null;
  const addTemporary = (row, login) => {
    if (temporary || !row || typeof row.handle !== "string" || typeof login !== "string"
      || row.handle !== login.toLowerCase() || !/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/.test(row.handle)
      || row.handle.includes("--") || BL.characters.get(row.handle)
      || !Number.isSafeInteger(row.joined) || !Number.isSafeInteger(row.lastCommit)
      || row.joined <= 0 || row.lastCommit < row.joined || row.lastCommit * 1000 > Date.now()) return false;
    BL.characters.add({ handle: row.handle, joined: row.joined, lastCommit: row.lastCommit, temporary: true });
    temporary = { name: row.handle, display: row.handle, lastCommitAt: row.lastCommit * 1000,
      lastContributionAt: row.lastCommit * 1000, activity: new Map(), maintainer: false, temporary: true };
    roster.push(temporary);
    if (solo && character === row.handle) activeRoster.push(temporary);
    byName.set(row.handle, temporary);
    return true;
  };
  // A guest or remembered unbundled login is local scenery, never a registered GitHub identity or shared NPC; a name
  // another Ooga already answers to is refused (null).
  const addLocal = (name, display = name) => {
    const existing = byName.get(name.toLowerCase());
    if (existing) return existing.local ? existing : null;
    const entry = { name, display, lastCommitAt: 0, lastContributionAt: 0, activity: new Map(), maintainer: false, temporary: true, local: true };
    roster.push(entry);
    if (solo && character === name.toLowerCase()) activeRoster.push(entry);
    byName.set(name.toLowerCase(), entry);
    return entry;
  };
  // An invited guest's own Ooga, once its owner signs in or this browser remembers their login: their bundled custom
  // character as a local avatar (crew.js `avatar`: in the world only while driven, no NPC copy, bed or work), kept out
  // of shared NPC frames and the Contributing Oogas list. Null for anyone not invited.
  const addInvited = (handle) => {
    const c = typeof handle === "string" && BL.characters.get(handle);
    if (!c || !invited(c)) return null;
    const existing = byName.get(c.handle.toLowerCase());
    if (existing) return existing.invited ? existing : null;
    const entry = { name: c.handle, display: c.display || c.handle, lastCommitAt: 0, lastContributionAt: 0, activity: new Map(),
      maintainer: false, temporary: true, local: true, invited: true };
    roster.push(entry);
    if (solo && character === c.handle.toLowerCase()) activeRoster.push(entry);
    byName.set(c.handle.toLowerCase(), entry);
    if (c.github) byName.set(c.github.toLowerCase(), entry);
    return entry;
  };
  const listeners = new Set(), snapshotRepos = new Set();
  const repositoryOf = BL.activityRepos.keyOf;
  // Repeatable debug-only fixture: ooga=handle:clank:lab,obl,lf,bca (or chill/sleep).
  // Unlisted owners sleep; explicit caves replace both activity and maintainer defaults.
  // Resolve handles and cave aliases once, keeping state/site reads allocation-free.
  const debugRoster = params.has("debug") && params.has("ooga"), debugModes = new Map();
  if (debugRoster) {
    const repos = new Map();
    for (const slot of BL.caves.slots) {
      if (!slot.repo || slot.status !== "open" && slot.status !== "mirror") continue;
      repos.set(slot.id, slot.repo);
      repos.set(slot.name.toLowerCase(), slot.repo);
      repos.set(slot.repo, slot.repo);
      repos.set(slot.repo.slice(slot.repo.indexOf("/") + 1), slot.repo);
      if (slot.additionalRepo) {
        repos.set(slot.additionalRepo, slot.repo);
        repos.set(slot.additionalRepo.slice(slot.additionalRepo.indexOf("/") + 1), slot.repo);
      }
      repos.set(slot.scene === "factory" ? "lf" : slot.status === "mirror" ? "obl" : slot.scene || slot.place || slot.status, slot.repo);
    }
    for (const value of params.getAll("ooga")) {
      const [name, mode, caves = ""] = value.toLowerCase().split(":", 3);
      const contributor = byName.get(name.trim());
      if (!contributor) continue;
      const sites = new Set();
      if (mode?.trim() === "clank") for (const cave of caves.split(",", MAX_REPOS)) {
        const key = cave.trim(), repo = repos.get(key) || repos.get(repositoryOf(key.includes("/") ? key : `oogaboogax/${key}`));
        if (repo) sites.add(repo);
      }
      const state = mode?.trim() === "clank" && sites.size ? "working" : mode?.trim() === "chill" ? "chilling" : "sleeping";
      debugModes.set(contributor, { state, sites });
    }
  }
  // Callers use the canonical lowercase repository key, keeping frame queries allocation-free.
  const hasRecentActivity = (contributor, repo, at = Date.now()) => {
    if (debugRoster) return debugModes.get(contributor)?.sites.has(repo) || false;
    if (debugState === "working" && repo === ENTROPY) return true;
    if (contributor.maintainer) return true;
    const seen = contributor.activity.get(repo);
    return seen > 0 && seen <= at && at - seen < WORK_WINDOW;
  };
  const contributionAt = (contributor) => contributor.lastContributionAt > 0 ? contributor.lastContributionAt : contributor.lastCommitAt;
  const stateFor = (contributor, at = Date.now()) => {
    if (contributor.local) return "chilling";
    if (debugRoster) return debugModes.get(contributor)?.state || "sleeping";
    if (debugState) return debugState;
    const state = stateAt(contributionAt(contributor), at);
    return contributor.maintainer && state !== "away" ? "working" : state;
  };
  const contributionStateFor = (contributor, at = Date.now()) => stateAt(contributionAt(contributor), at);
  const ageLabel = (contributor, at = Date.now()) => contributor.maintainer ? "building" : ageAt(contributor.lastCommitAt, at);
  const contributionAgeLabel = (contributor, at = Date.now()) => ageAt(contributionAt(contributor), at);
  const recordContribution = (contributor, stamp) => {
    if (stamp <= contributor.lastContributionAt) return false;
    contributor.lastContributionAt = stamp;
    return true;
  };
  // Rows: { name: GitHub handle, lastCommitAt: Unix milliseconds, repo? }.
  // Keep each repository's newest activity; delayed snapshots cannot rewind it.
  const applyActivity = (rows, at = Date.now()) => {
    if (!Array.isArray(rows) || !Number.isFinite(at)) return 0;
    const changed = new Set();
    for (const row of rows) {
      if (!row || typeof row.name !== "string" || !Number.isFinite(row.lastCommitAt) || row.lastCommitAt <= 0 || row.lastCommitAt > at) continue;
      const contributor = byName.get(row.name.toLowerCase()), repo = repositoryOf(row.repo === undefined ? ENTROPY : row.repo);
      if (!contributor || !repo) continue;
      if (recordContribution(contributor, row.lastCommitAt)) changed.add(contributor);
      const previous = contributor.activity.get(repo);
      if (previous !== undefined ? row.lastCommitAt <= previous : contributor.activity.size >= MAX_REPOS) continue;
      contributor.activity.set(repo, row.lastCommitAt);
      contributor.lastCommitAt = Math.max(contributor.lastCommitAt, row.lastCommitAt);
      changed.add(contributor);
    }
    if (changed.size) for (const notify of listeners) notify();
    return changed.size;
  };
  // Oogatron snapshots, one or an array: schema 2 or 3 (org-wide — the baked
  // jumbotron payload and the live /v2/stats poll) or legacy schema 1 project
  // snapshots keyed by meta.repo. generated_at describes the snapshot, never
  // the contributor's most recent activity. A schema-3 snapshot whose repos
  // carry per-contributor last_seen_at fans out onto each repository key —
  // that is what routes a clanking Ooga to the cave of the repo they actually
  // contributed to. Without that field, org-wide last_seen_at lands on the
  // lab's key as before; either way stateFor (max across repos) gives the
  // same org-wide wake/sleep state.
  const snapshotOwner = (login) => {
    const character = BL.characters.ownedBy(login);
    return character && byName.get(character.handle.toLowerCase());
  };
  const applySnapshot = (snapshots, at = Date.now()) => {
    const rows = [];
    let sourceChanged = false;
    // One sub-snapshot per repository key, so the per-key first-snapshot
    // bookkeeping below stays uniform across all three intake shapes.
    const intakes = [];
    for (const input of Array.isArray(snapshots) ? snapshots : [snapshots]) {
      const snapshot = BL.contributorIdentities.normalizeStats(input, at);
      if (!snapshot || !snapshot.meta) continue;
      const version = snapshot.meta.schema_version;
      if (version === 1) {
        const repo = repositoryOf(snapshot.meta.repo);
        if (repo && Array.isArray(snapshot.contributors)) intakes.push({ repo, contributors: snapshot.contributors });
        continue;
      }
      if (version !== 2 && version !== 3) continue;
      if (typeof snapshot.meta.org !== "string" || snapshot.meta.org.toLowerCase() !== "oogaboogax") continue;
      // The org's latest seen time is authoritative for the roster even when
      // per-repository rows are used separately to route working characters.
      if (Array.isArray(snapshot.contributors)) for (const contributor of snapshot.contributors) {
        if (!contributor || typeof contributor.login !== "string" || typeof contributor.last_seen_at !== "string" || !ISO_TIME.test(contributor.last_seen_at)) continue;
        const stamp = Date.parse(contributor.last_seen_at), entry = snapshotOwner(contributor.login);
        if (entry && Number.isFinite(stamp) && stamp > 0 && stamp <= at && recordContribution(entry, stamp)) sourceChanged = true;
      }
      const perRepo = version === 3 && Array.isArray(snapshot.repos)
        ? snapshot.repos.filter((r) => r && typeof r.name === "string" && Array.isArray(r.contributors))
        : [];
      if (perRepo.length) {
        for (const r of perRepo) {
          const repo = repositoryOf(`oogaboogax/${r.name}`);
          if (repo) intakes.push({ repo, contributors: r.contributors });
        }
      } else if (Array.isArray(snapshot.contributors)) {
        intakes.push({ repo: ENTROPY, contributors: snapshot.contributors });
      }
    }
    for (const { repo, contributors: list } of intakes) {
      const firstSnapshot = !snapshotRepos.has(repo), accepted = [];
      for (const contributor of list) {
        if (!contributor || typeof contributor.login !== "string" || typeof contributor.last_seen_at !== "string" || !ISO_TIME.test(contributor.last_seen_at)) continue;
        const lastCommitAt = Date.parse(contributor.last_seen_at);
        const entry = snapshotOwner(contributor.login);
        if (entry && Number.isFinite(lastCommitAt) && lastCommitAt > 0 && lastCommitAt <= at) accepted.push({ entry, name: entry.name, lastCommitAt, repo });
      }
      // The first authoritative snapshot replaces the bundled historical fallback,
      // even when the fallback happened to be later. Subsequent snapshots still
      // cannot rewind newer activity received during this page session.
      if (accepted.length) {
        if (firstSnapshot) for (const row of accepted) {
          row.entry.activity.delete(repo);
          let latest = 0;
          for (const stamp of row.entry.activity.values()) latest = Math.max(latest, stamp);
          row.entry.lastCommitAt = latest;
        }
        snapshotRepos.add(repo);
        for (const { name, lastCommitAt } of accepted) rows.push({ name, lastCommitAt, repo });
      }
    }
    const updated = applyActivity(rows, at);
    if (sourceChanged && !updated) for (const notify of listeners) notify();
    return updated;
  };
  const subscribe = (callback) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  };
  // Explicit debug fixture only; the director never calls this on a normal page.
  const seedDebugActivity = (at = Date.now()) => {
    for (let i = 0; i < roster.length; i++) {
      const contributor = roster[i];
      const age = i < 3 ? i * 30000 : i < 6 ? 8 * HOUR + i * 60000 : CHILL_WINDOW;
      contributor.lastCommitAt = at - age;
      contributor.lastContributionAt = contributor.lastCommitAt;
      contributor.activity.clear();
      contributor.activity.set(ENTROPY, contributor.lastCommitAt);
    }
    for (const notify of listeners) notify();
  };
  const voiceFor = (name) => BL.characters.get(name)?.voice || null;
  // The look an Ooga is built from (characters.js `traitsFor`, which Ooga Chat's 3D view shares), named here as the
  // roster names it.
  const traitsFor = (name) => BL.characters.traitsFor(name, byName.get(name.toLowerCase())?.display);
  BL.contributors = { roster, activeRoster, solo, debugState, debugRoster, addTemporary, addLocal, addInvited, stateFor, ageLabel, contributionStateFor, contributionAgeLabel, traitsFor, voiceFor, hasRecentActivity, applyActivity, applySnapshot, subscribe, seedDebugActivity };
})();
