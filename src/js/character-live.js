// Characters published from their owners' own repositories (docs/character-repos.md), on a page whose Worker reads them
// (`/api/me`'s `characterRepos`). Once a page life it reads the published list, and the island room tells it of each
// change after (`net.subscribeCharacters`). A revision the page lacks is fetched once by its digest, checked with the
// same validator the Worker runs, and takes its character's place in the registry; a withdrawn one gives the page's own
// back. A character this page has the code of keeps it, with the revision worn over it (characters.js `publish`), so one
// made from that code can be dressed again on this page. Bodies already shown follow on their next equipment pass
// (equipment.js calls `refresh` for the visitor's own Ooga and every other player's, the crew for its own): rebuilt in
// place where the two builds have the same shape, else built anew where they stand (`outdated`), with a brief sparkle.
(() => {
  "use strict";
  const BL = window.BL;
  const LIST = "/api/characters/published", DIGEST = /^[a-f0-9]{64}$/, LIMIT = 2 * 1024 * 1024;
  const original = new Map(), wanted = new Map(), bases = new WeakMap(), refused = new WeakMap();
  const listeners = new Set();
  let started = false;

  const fetchText = async (url, limit) => {
    const reply = await fetch(url, { credentials: "same-origin", headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
    const text = await reply.text();
    if (text.length > limit) throw new Error(`${url}: too large`);
    return text;
  };

  // The page's own code of a character, with no revision over it; null where it has only a baked one.
  const codeOf = (own) => own && own.source ? { ...own, baked: undefined, digest: undefined } : null;
  // A revision as this page shows it: over its code where it has that, else on its own.
  // Its name, look and lines are the revision's own; its code stays the page's.
  const revision = (own, data, digest) => own && own.source ? { ...own, ...data.character, dress: own.dress, source: own.source, baked: data, digest } : BL.characterBaked.entry(data, digest);
  // The registry back to the page's own character, or on to a published revision of it.
  const show = (handle, character) => {
    const current = BL.characters.get(handle);
    if (!current || current === character) return;
    if (!original.has(handle.toLowerCase())) original.set(handle.toLowerCase(), current);
    BL.characters.replace(character);
    BL.models.forgetBaked(character.handle);
    // Its build made now, outside the frame, so a body renewed from it on the next one is a clone (models.js caches it).
    try { BL.models.templateFor((BL.contributors || BL.characters).traitsFor(character.handle)); } catch { /* Built when first shown. */ }
    for (const fn of listeners) fn(character.handle);
  };

  const want = async (handle, digest) => {
    const key = String(handle).toLowerCase(), current = BL.characters.get(key);
    if (!current || (digest !== null && !DIGEST.test(digest))) return;
    wanted.set(key, digest);
    if (digest === null) { const own = original.get(key) || current; if (current.baked) show(current.handle, codeOf(own) || own); return; }
    if (current.digest === digest) return;
    const own = original.get(key);
    if (own && own.digest === digest) { show(current.handle, own); return; }
    let data;
    try {
      const text = await fetchText(`${LIST}/${digest}`, LIMIT);
      data = JSON.parse(text);
      const problem = BL.characterBaked.validate(data);
      if (problem) throw new Error(problem);
    } catch { return; }
    const c = data.character, base = own || current;
    // Only the newest word for a handle is shown, and only as the character it replaces: the same handle and owner.
    if (wanted.get(key) !== digest || c.handle !== base.handle || (c.github || c.handle).toLowerCase() !== (base.github || base.handle).toLowerCase()) return;
    show(c.handle, revision(own || current, data, digest));
  };

  const read = async () => {
    try {
      const list = JSON.parse(await fetchText(LIST, 64 * 1024));
      if (list && Array.isArray(list.characters)) for (const row of list.characters.slice(0, 256)) if (row && typeof row.handle === "string") want(row.handle, row.digest);
    } catch { /* The page keeps what it was built with. */ }
  };

  // A shown body whose character has changed since it was built: rebuilt in place from the new revision, whatever it
  // wore taken off first (equipment.js puts it back on: true says so). Cheap when nothing changed (one lookup), so it
  // runs on every equipment pass.
  const refresh = (cave) => {
    const traits = cave && cave.traits, name = traits && traits.name;
    if (!name || !started) return false;
    const character = BL.characters.get(name);
    if (!character || (character.baked || null) === (traits.baked || null) || refused.get(cave) === character) return false;
    if (BL.characterWardrobe && !BL.characterWardrobe.reset(cave)) { refused.set(cave, character); return false; }
    const fresh = (BL.contributors || BL.characters).traitsFor(name), target = BL.models.templateFor(fresh);
    const base = bases.get(cave) || cave.template, hat = BL.characterEquipment?.detach(cave);
    const done = BL.characterWardrobe.rebuild(cave, base, target);
    if (hat) BL.characterEquipment.apply(cave, hat.selection, hat.size);
    if (!done) { refused.set(cave, character); return true; }
    bases.set(cave, base);
    // At the height the revision was drawn at (a worn height), which the swap has already stood it on.
    cave.traits = { ...fresh, display: traits.display, height: target.traits.height, slim: target.traits.slim };
    BL.crew?.refreshBody(cave);
    return true;
  };

  // A shown body that an in-place rebuild could not take to its character's newest revision (one with parts the old
  // build lacks, or lacks parts it had: a hat drawn on, a pet): its holder builds the body anew where it stands
  // (remote-players.js `renew`, crew.js `renewBody`). False until `refresh` has tried it.
  const outdated = (cave) => {
    const name = cave && cave.traits && cave.traits.name, character = name && BL.characters.get(name);
    return !!character && refused.get(cave) === character && (character.baked || null) !== (cave.traits.baked || null);
  };
  // A brief rise of sparks over a body built anew in front of others, so the change reads as one; none under reduced
  // motion. `fx` is the scene's own particle pool, which caps it.
  let sparks = null;
  const sparkle = (fx, cave) => {
    if (!fx || !cave || !cave.root.visible) return;
    try { if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; } catch { /* Shown. */ }
    sparks ||= ["#fff6d8", "#f5c542", "#9fe7ff"].map((c) => BL.models.particleGeometry(c, 0.05, 1));
    const p = cave.root.position, h = cave.bodyHeight || cave.traits.height || 1, base = p.y - (cave.baseY || 0);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2 + Math.random() * 0.3, r = 0.25 + Math.random() * 0.2, y = base + h * (0.1 + Math.random() * 0.85);
      fx.spawnParticle(sparks[i % sparks.length], p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r, Math.cos(a) * 0.3, 0.6 + Math.random() * 0.6, Math.sin(a) * 0.3, 0.7 + Math.random() * 0.4, 4, 0, -Infinity);
    }
  };

  const start = () => {
    if (started) return;
    started = true;
    read();
    BL.net.subscribeCharacters((list) => { for (const row of list.slice(0, 8)) if (row && typeof row.handle === "string") want(row.handle, row.digest); });
  };
  BL.net?.subscribe((net) => { if (net.characterRepos) start(); });
  // `subscribe(fn)` hears each handle whose revision this page shows anew (the studio redraws its Ooga).
  // `forget` drops what `refresh` kept of a body its holder has built anew in place (crew.js `renewBody`).
  BL.characterLive = { start, refresh, want, outdated, sparkle, forget: (cave) => { bases.delete(cave); refused.delete(cave); }, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, get started() { return started; } };
})();
