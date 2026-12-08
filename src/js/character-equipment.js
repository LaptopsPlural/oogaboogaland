// Cosmetic headwear changes only this body's head and its removable hat nodes. Geometry is shared; poses,
// controls, health, weapons, hair and companions keep their identities. Unreviewed replacement heads are measured.
(() => {
  "use strict";
  const BL = window.BL, hats = BL.equipmentHats, { createNode, addChild, removeChild } = BL.scene;
  const recipes = new Map(), contents = new Map(), pending = new Map(), downloads = new Map(), geometry = BL.models.scopedMap(), worn = new WeakMap();
  const CACHE_MAX = 64, DOWNLOAD_MAX = 8, TIMEOUT = 5000, HASH = /^[a-f0-9]{64}$/;
  // These three authored pieces sit on taller donor hair or a pumpkin. Seat their archived geometry on the
  // regular seven-cell crown; recipient fittings below then account for the actual head underneath them.
  const SEAT = Object.freeze({ straw: -2, "ruby-crown": -1, "top-hat": -0.5 });
  const APPLE_CAPS = new Set(["closed-cap", "open-cap"]);
  const OPEN_CROWNS = new Set(["open-cap", "ruby-crown"]);
  // A new hat creator does not implicitly approve their replacement head for every other hat.
  const REVIEWED_HEADS = new Set(["bitcoin-bill", "global-dsb", "bc1gui", "hotpixelgroup", "itsliran",
    "johnstackton21m", "midy-machete", "rules-without-rulers", "timechainb", "w-s-bitcoin"]);
  // Those fittings were reviewed on each owner's own code: a baked revision made from other code (character-baked.js
  // `reproducible`) may have another head, so its hats are measured like anyone's.
  const reviewed = (cave) => REVIEWED_HEADS.has(cave.traits.name.toLowerCase()) && !(cave.template?.baked && !BL.characterBaked.reproducible(cave.traits));
  const freeze = (value) => {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  };
  const install = (version, archive, content, contentHash) => {
    hats.validate(archive, archive.item); hats.validateContent(content);
    const descriptor = archive.format === 2 ? archive : { item: archive.item, content: contentHash,
      profile: hats.legacyProfile(archive.item), parent: null };
    if (!HASH.test(version) || !HASH.test(descriptor.content) || recipes.size >= CACHE_MAX && !recipes.has(version)
      || contents.size >= CACHE_MAX && !contents.has(descriptor.content)) throw new Error("Hat cache capacity reached");
    const old = contents.get(descriptor.content);
    if (old && hats.encode(old) !== hats.encode(content)) throw new Error("Immutable hat content changed");
    const record = hats.accept(archive.item, version, { item: descriptor.item, content: descriptor.content,
      profile: descriptor.profile, parent: descriptor.parent });
    if (!old) contents.set(descriptor.content, freeze(content));
    recipes.set(version, record);
    return record;
  };
  // Compiled seeds are already hash-checked by the build. Network reads verify both immutable objects below.
  let seeded = false;
  const seed = (archives, blobs = {}) => {
    for (const [version, archive] of Object.entries(archives)) {
      const hash = archive.format === 2 ? archive.content : hats.get(archive.item, version)?.content || version;
      install(version, archive, archive.format === 2 ? blobs[hash] : hats.contentOf(archive), hash);
    }
    seeded = true;
  };
  const read = async (response) => {
    if (!response.ok || !(response.headers.get("content-type") || "").startsWith("application/json")
      || Number(response.headers.get("content-length")) > hats.MAX_BYTES || !response.body) throw new Error("Hat archive unavailable");
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read(); if (part.done) break;
        size += part.value.byteLength;
        if (size > hats.MAX_BYTES) throw new Error("Hat archive too large");
        chunks.push(part.value);
      }
    } catch (error) { await reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of chunks) { bytes.set(part, offset); offset += part.byteLength; }
    return bytes;
  };
  const digest = async (bytes) => {
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(hash)].map((n) => n.toString(16).padStart(2, "0")).join("");
  };
  const download = (hash) => {
    if (downloads.has(hash)) return downloads.get(hash);
    if (downloads.size >= DOWNLOAD_MAX) return Promise.reject(new Error("Hat download capacity reached"));
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), TIMEOUT);
    const task = (async () => {
      const response = await fetch(`/api/equipment/hats/${hash}.json`, { credentials: "omit", redirect: "error", signal: controller.signal,
        headers: { accept: "application/json" } });
      const bytes = await read(response);
      if (await digest(bytes) !== hash) throw new Error("Hat archive integrity mismatch");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes), archive = JSON.parse(text);
      if (hats.encode(archive) !== text) throw new Error("Hat archive is not canonical");
      return archive;
    })().finally(() => { clearTimeout(timer); downloads.delete(hash); });
    downloads.set(hash, task);
    return task;
  };
  const loaded = (item, version) => item === "none" && version === null
    || recipes.get(version)?.id === item && contents.has(recipes.get(version).content);
  const load = (item, version) => {
    if (item === "none" && version === null) return Promise.resolve(hats.get(item, version));
    if (!hats.current(item) || !HASH.test(version || "")) return Promise.reject(new Error("Unsupported hat version"));
    if (recipes.has(version)) return loaded(item, version) ? Promise.resolve(hats.get(item, version)) : Promise.reject(new Error("Hat identity mismatch"));
    if (!seeded && BL.deferredScripts?.["hat-archives"] && hats.has(item, version)) {
      return BL.deferred.load("hat-archives").then(() => load(item, version));
    }
    if (pending.has(version)) return pending.get(version).then((record) => { if (record.id !== item) throw new Error("Hat identity mismatch"); return record; });
    if (pending.size >= DOWNLOAD_MAX || recipes.size >= CACHE_MAX) return Promise.reject(new Error("Hat cache capacity reached"));
    const task = (async () => {
      const archive = await download(version);
      hats.validate(archive, item);
      const content = archive.format === 2 ? contents.get(archive.content) || await download(archive.content) : hats.contentOf(archive);
      hats.validateContent(content);
      const hash = archive.format === 2 ? archive.content : await digest(new TextEncoder().encode(hats.encode(content)));
      return install(version, archive, content, hash);
    })().finally(() => { pending.delete(version); });
    pending.set(version, task);
    return task;
  };
  hats.load = load;
  hats.loaded = loaded;
  // Hats are authored to fit the block head: 9 cells across and 8 from back to face over it, its crown at 7.
  const CROWN = 7, ACROSS = 9, DEEP = 8, MIDDLE = 0.5, HALF = 0.5, GRID = 0.5, DOWN = 2, FIT_MIN = 0.85, FIT_MAX = 1.25;
  const measures = new WeakMap();
  // Every mesh on the head the hat must go over: the head itself, and what its `headgear` hook stood on it (a helmet,
  // horns, a visor), which stays on under a shared hat. Each as its corners in the head's own space.
  const headMeshes = (geometry, gear) => {
    const out = [{ geometry, v: geometry.verts }];
    const { mat4 } = BL.math, { updateLocal } = BL.scene;
    const walk = (node, parent) => {
      if (!node.visible) return;
      updateLocal(node);
      const m = mat4.create(); mat4.multiply(m, parent, node.local);
      const g = node.geometry, v = g?.verts;
      if (v && v.length >= 3) {
        const p = new Float64Array(v.length);
        for (let i = 0; i < v.length; i += 3) {
          const x = v[i], y = v[i + 1], z = v[i + 2];
          p[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; p[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
          p[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
        }
        out.push({ geometry: g, v: p });
      }
      for (const child of node.children) walk(child, m);
    };
    const identity = mat4.create(); mat4.identity(identity);
    for (const node of gear) walk(node, identity);
    return out;
  };
  // A replacement head with no reviewed fitting is measured where a hat sits on it: its top, and how wide and deep
  // it is just under that (in cells, a sixteenth of the Ooga's height). Null when there is nothing to measure.
  const measure = (geometry, h, gear = []) => {
    const plain = !gear.some((node) => node.visible);
    let found = plain ? measures.get(geometry) : undefined;
    if (found !== undefined) return found;
    const u = h / 16;
    found = null;
    if (geometry?.verts && geometry.verts.length >= 3 && u > 0) {
      const meshes = headMeshes(geometry, gear), C = BL.compactGeometry;
      let top = -Infinity, gx0 = Infinity, gx1 = -Infinity, gz0 = Infinity, gz1 = -Infinity;
      for (const { v } of meshes) for (let i = 0; i < v.length; i += 3) {
        top = Math.max(top, v[i + 1] / u);
        gx0 = Math.min(gx0, v[i] / u); gx1 = Math.max(gx1, v[i] / u); gz0 = Math.min(gz0, v[i + 2] / u); gz1 = Math.max(gz1, v[i + 2] / u);
      }
      // A hat rests on the head's crown as a whole, not on a bump, a spike or an antenna standing up from it, nor down
      // on a ledge the crown overhangs: the head seen from above as a map of its top surface, GRID cells to a cell, and
      // the height half of that map stands at or over. Anything higher goes up into the hat.
      const nx = Math.ceil((gx1 - gx0) / GRID) + 1, nz = Math.ceil((gz1 - gz0) / GRID) + 1, map = new Float64Array(nx * nz).fill(-Infinity);
      const px = [], pz = [];
      for (const { geometry: g, v } of meshes) {
        const cursor = C ? C.createCursor(g) : null, faces = g.faces;
        for (let f = 0; f < faces.length; f++) {
          const ids = (C ? C.readFace(g, f, cursor) : faces[f]).i, n = ids.length;
          let ny = 0, cy = 0, fx0 = Infinity, fx1 = -Infinity, fz0 = Infinity, fz1 = -Infinity;
          px.length = pz.length = 0;
          for (let a = 0; a < n; a++) {
            const p = ids[a] * 3, q = ids[(a + 1) % n] * 3;
            ny += (v[p + 2] - v[q + 2]) * (v[p] + v[q]); cy += v[p + 1];
            const x = v[p] / u, z = v[p + 2] / u;
            px.push(x); pz.push(z);
            fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); fz0 = Math.min(fz0, z); fz1 = Math.max(fz1, z);
          }
          if (!(ny > 0)) continue;
          const y = cy / n / u;
          for (let i = Math.ceil((fx0 - gx0) / GRID - 0.5); i * GRID + gx0 + GRID / 2 <= fx1 && i < nx; i++) {
            const cx = gx0 + (i + 0.5) * GRID;
            for (let k = Math.ceil((fz0 - gz0) / GRID - 0.5); k * GRID + gz0 + GRID / 2 <= fz1 && k < nz; k++) {
              const cz = gz0 + (k + 0.5) * GRID;
              let inside = false;
              for (let a = 0, b = n - 1; a < n; b = a++) {
                if ((pz[a] > cz) !== (pz[b] > cz) && cx < (px[b] - px[a]) * (cz - pz[a]) / (pz[b] - pz[a]) + px[a]) inside = !inside;
              }
              if (inside && y > map[i * nz + k]) map[i * nz + k] = y;
            }
          }
        }
      }
      const heights = Array.from(map).filter(Number.isFinite).sort((a, b) => b - a);
      const seat = heights.length ? heights[Math.floor((heights.length - 1) * HALF)] : top;
      // Its footprint is what the hat's crown slips down over: the head from the seat down DOWN cells.
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, h0 = Infinity, h1 = -Infinity;
      // A side with no corner in that band (a tall plain block) is measured to the very top instead.
      for (const above of [seat, Infinity]) {
        for (let m = 0; m < meshes.length; m++) {
          const v = meshes[m].v;
          for (let i = 0; i < v.length; i += 3) {
            const y = v[i + 1] / u;
            if (y < seat - DOWN || y > above) continue;
            x0 = Math.min(x0, v[i] / u); x1 = Math.max(x1, v[i] / u); z0 = Math.min(z0, v[i + 2] / u); z1 = Math.max(z1, v[i + 2] / u);
            if (m === 0) { h0 = Math.min(h0, v[i + 2] / u); h1 = Math.max(h1, v[i + 2] / u); }
          }
        }
        if (x0 < x1 && z0 < z1) break;
      }
      // A hat is sized to the head's width; depth grows it only up to its authored size. A head deeper still (long hair
      // hanging back, a bun) keeps the hat's front at its face and lets the rest stand out behind, as a hat sits on a
      // ponytail, rather than growing it. Headgear round the head (a helmet with a visor) is only gone over, centred.
      const scale = Math.min(FIT_MAX, Math.max(FIT_MIN, (x1 - x0) / ACROSS, Math.min(1, (z1 - z0) / DEEP)));
      const z = h1 - h0 > DEEP * scale + 1 ? h1 - (DEEP / 2 - MIDDLE) * scale : (z0 + z1) / 2;
      if (Number.isFinite(seat) && Number.isFinite(scale)) found = Object.freeze({ top: seat, x: (x0 + x1) / 2, z, scale });
    }
    if (plain) measures.set(geometry, found);
    return found;
  };
  const stockHead = (dress, look) => !(dress.model || dress.skull || dress.crown || dress.headgear || dress.refine || look.gasMask || look.snout || look.pumpkin);
  const supported = (cave) => {
    if (!cave?.parts?.head || !cave.traits || !cave.headOpen || !cave.headClosed || typeof cave.bareHead !== "function") return false;
    const dress = cave.traits.dress || {}, look = cave.traits;
    // Ten authored hat owners have reviewed head fittings; every other replacement head is measured. A gas mask
    // closes over the face and stays its own.
    if (reviewed(cave) || stockHead(dress, look)) return true;
    return !look.gasMask && !!measure(cave.headOpen, look.height, cave.parts.nativeHeadgear || []);
  };
  // A cap on the apple stretches its rim, the band just over the apple's crown short of a bill, to the apple's 9 x 8 shell
  // with a little clearance round it: measured once a hat, in its own cells.
  const appleRims = new Map(), APPLE_RIM = [9.46, 8.4];
  const appleRim = (content) => {
    let found = appleRims.get(content);
    if (found) return found;
    const source = contents.get(content).nodes[0], node = createNode({
      position: { x: source.position[0], y: source.position[1], z: source.position[2] }, rotation: { x: source.rotation[0], y: source.rotation[1], z: source.rotation[2] },
      scale: { x: source.scale[0], y: source.scale[1], z: source.scale[2] } });
    BL.scene.updateLocal(node);
    const m = node.local, v = source.geometry.verts;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < v.length; i += 3) {
      const x = (m[0] * v[i] + m[4] * v[i + 1] + m[8] * v[i + 2] + m[12]) * 16, y = (m[1] * v[i] + m[5] * v[i + 1] + m[9] * v[i + 2] + m[13]) * 16;
      const z = (m[2] * v[i] + m[6] * v[i + 1] + m[10] * v[i + 2] + m[14]) * 16;
      if (y < 6 || y > 7.5 || z >= 5) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    found = x1 > x0 && z1 > z0 ? [APPLE_RIM[0] / (x1 - x0), APPLE_RIM[1] / (z1 - z0)] : [1.05, 1.05];
    appleRims.set(content, found);
    return found;
  };
  const meshes = (content) => {
    let found = geometry.get(content);
    if (!found) {
      found = contents.get(content).nodes.map((node) => ({
        verts: [...node.geometry.verts], faces: node.geometry.faces.map((face) => ({ i: [...face.i], color: [...face.color], emissive: face.emissive })),
        // Win depth ties with head/hair without inflating the fitted mesh or changing its shadow.
        // This is a renderer policy for every catalog version, never part of the immutable archive.
        lines: [], characterPart: true, depthOffset: true
      }));
      geometry.set(content, found);
    }
    return found;
  };
  // A hood closes round the whole head, so hair standing out past it is pressed in under it: a copy of the head, made once
  // for each fit it is worn at, with what lies outside the hood's lining moved inside (in the hat's own cells). The face
  // and what hangs below stay.
  const tucked = new WeakMap();
  const tuck = (source, node) => {
    const p = node.position, s = node.scale, key = p.x + "," + p.y + "," + p.z + "," + s.x + "," + s.y + "," + s.z;
    let fits = tucked.get(source);
    if (!fits) tucked.set(source, fits = new Map());
    let found = fits.get(key);
    if (found) return found;
    found = BL.models.merge(source);
    found.smooth = source.smooth; found.characterPart = true;
    if (source.normals) found.normals = source.normals;
    const v = found.verts, sx = s.x / 16, sy = s.y / 16, sz = s.z / 16;
    for (let i = 0; i < v.length; i += 3) {
      const x = (v[i] - p.x) / sx, y = (v[i + 1] - p.y) / sy, z = (v[i + 2] - p.z) / sz;
      if (y < -2 || z > 4.5) continue;
      const top = Math.min(y, 8.9), side = 4.4 - Math.max(0, top - 7.2) * 0.8 - Math.max(0, -0.5 - y) * 0.95;
      v[i] = p.x + Math.max(-side, Math.min(side, x)) * sx;
      v[i + 1] = p.y + top * sy;
      v[i + 2] = p.z + Math.max(z, -3.6) * sz;
    }
    fits.set(key, found);
    return found;
  };
  const selection = (cave) => worn.get(cave)?.selection || null;
  const size = (cave) => worn.get(cave)?.size || 100;
  const minimumSize = (cave, selected) => hats.minimumSize(cave?.traits?.name, selected?.item, selected?.version);
  const resize = (node, fit, percent) => {
    const q = percent / 100, p = fit.position, s = fit.scale, a = fit.anchor;
    // Always start from the reviewed fit. Returning to 100 is exact, even after many slider changes.
    node.position.x = percent === 100 ? p.x : a.x + (p.x - a.x) * q;
    node.position.y = percent === 100 ? p.y : a.y + (p.y - a.y) * q;
    node.position.z = percent === 100 ? p.z : a.z + (p.z - a.z) * q;
    node.scale.x = s.x * q; node.scale.y = s.y * q; node.scale.z = s.z * q;
  };
  const apply = (cave, selected, percent = 100) => {
    if (!Number.isInteger(percent) || percent < 80 || percent > 120) return false;
    if (!supported(cave)) return selected === null;
    if (selected !== null && (!selected || !hats.has(selected.item, selected.version)
      || selected.item !== "none" && !loaded(selected.item, selected.version))) return false;
    if (!selected || selected.item === "none") percent = 100;
    else percent = Math.max(percent, minimumSize(cave, selected));
    const old = worn.get(cave);
    if (old && old.selection?.item === selected?.item && old.selection?.version === selected?.version) {
      if (old.size !== percent) {
        if (old.node) resize(old.node, old.fit, percent);
        old.size = percent;
        BL.crew?.refreshHatRide(cave);
      }
      return true;
    }
    if (!old && selected === null) return true;
    const head = cave.parts.head, native = cave.parts.nativeHat || [];
    const own = old || { open: cave.headOpen, closed: cave.headClosed, portrait: cave.portraitHead, visible: native.map((node) => node.visible), selection: null, node: null };
    const closed = head.geometry === cave.headClosed;
    // Prepare the complete replacement before changing any live node.
    const apple = cave.traits.name.toLowerCase() === "w-s-bitcoin" && BL.models.STYLE === "R" && reviewed(cave);
    const profile = selected && selected.item !== "none" ? hats.get(selected.item, selected.version).profile : null;
    const covered = apple && selected && selected.item !== "none" && !OPEN_CROWNS.has(profile);
    const measured = !reviewed(cave) && !stockHead(cave.traits.dress || {}, cave.traits);
    const bare = selected && (cave.traits.dress?.hat || covered) ? cave.bareHead() : own;
    let node = null, fit = null;
    if (selected && selected.item !== "none") {
      const content = recipes.get(selected.version).content, archive = contents.get(content), shared = meshes(content), h = cave.traits.height;
      node = createNode({ scale: { x: h, y: h, z: h } });
      // The crown author's own model has a reviewed 0.85-width head and a raised neck.
      if (cave.traits.name.toLowerCase() === "midy-machete" && BL.models.STYLE === "R" && reviewed(cave)) {
        node.scale.x *= 0.85; node.scale.y *= 0.85; node.scale.z *= 0.85; node.position.y = -(0.85 - 0.7) * h / 16;
      }
      if (apple) {
        // Caps are stretched to span the apple's 9 x 8 shell, leaving only a little clearance around its sides.
        // The straw crown, hollow ruby crown and top-hat brim fit at their authored width and depth.
        if (APPLE_CAPS.has(profile)) { const [sx, sz] = appleRim(content); node.scale.x *= sx; node.scale.z *= sz; }
        node.position.y = h / 16; node.position.z = -0.5 * h / 16;
        if (profile === "ruby-crown") { node.position.y = 0.5 * h / 16; node.position.z = -0.25 * h / 16; }
        if (profile === "space-helmet") {
          // Undo the donor's backward tilt and center the dome around the apple, rather than behind it.
          node.rotation.x = 0.55; node.position.y = -0.7 * h / 16; node.position.z = 0.45 * h / 16;
        }
      }
      // Bill's lift sets the hats drawn for other heads on his; his mail helm was drawn on his own head, as his own is.
      if (cave.traits.name.toLowerCase() === "bitcoin-bill" && BL.models.STYLE === "R" && reviewed(cave) && selected.item !== "bitcoin-bill-mail-helm") node.position.y = 2 * h / 16;
      const seat = measured && measure(bare.headOpen || bare.open, h, cave.parts.nativeHeadgear || []);
      if (seat) {
        // Seat the crown on the measured top, centred over it, grown or narrowed to its width and depth.
        node.scale.x *= seat.scale; node.scale.y *= seat.scale; node.scale.z *= seat.scale;
        node.position.x = seat.x * h / 16; node.position.y = (seat.top - CROWN * seat.scale) * h / 16;
        node.position.z = (seat.z - MIDDLE * seat.scale) * h / 16;
      }
      node.position.y += (SEAT[profile] || 0) * node.scale.y / 16;
      for (let i = 0; i < archive.nodes.length; i++) {
        const source = archive.nodes[i], vector = (v) => ({ x: v[0], y: v[1], z: v[2] });
        // The space helmet's third piece closes its donor's muzzle gap; on the upright apple it crosses the face.
        const visible = !(apple && profile === "space-helmet" && i === 2);
        addChild(node, createNode({ position: vector(source.position), rotation: vector(source.rotation), scale: vector(source.scale), geometry: shared[i], visible }));
      }
      const name = cave.traits.name.toLowerCase(), u = h / 16;
      const crown = apple ? 8 : BL.models.STYLE !== "R" || !reviewed(cave) ? 7 : name === "bitcoin-bill" ? 9 : name === "midy-machete" ? 5.8 : 7;
      const fitted = measured && measure(bare.headOpen || bare.open, h, cave.parts.nativeHeadgear || []);
      const anchor = fitted ? { x: fitted.x * u, y: fitted.top * u, z: fitted.z * u } : { x: 0, y: crown * u, z: apple ? -0.5 * u : 0 };
      if (profile === "space-helmet") {
        // This helmet encloses the head. Scale around its fitted dome center, including the donor's tilt.
        BL.scene.updateWorld(node, null);
        const center = [];
        BL.math.mat4.transformPoint(center, node.children[0].world, 0, 0.2, 0);
        anchor.x = center[0]; anchor.y = center[1]; anchor.z = center[2];
      }
      fit = { position: { ...node.position }, scale: { ...node.scale }, anchor };
      resize(node, fit, percent);
    }
    if (own.node) removeChild(head, own.node);
    for (let i = 0; i < native.length; i++) native[i].visible = selected ? false : own.visible[i];
    const under = profile === "hood" && !apple ? (head) => tuck(head, fit) : (head) => head;
    cave.headOpen = under(bare.headOpen || bare.open); cave.headClosed = under(bare.headClosed || bare.closed);
    cave.portraitHead = under(bare.portraitHead || bare.portrait);
    head.geometry = closed ? cave.headClosed : cave.headOpen;
    if (node) addChild(head, node);
    own.node = cave.equipmentHatNode = node;
    own.selection = selected ? Object.freeze({ item: selected.item, version: selected.version }) : null;
    own.fit = fit; own.size = percent;
    worn.set(cave, own);
    BL.crew?.refreshHatRide(cave);
    return true;
  };
  // Lifts the hat off while something else changes the head under it (character-wardrobe.js), forgetting the head it
  // was fitted to; `apply` with what this returns puts it back on the new head.
  const detach = (cave) => {
    const old = worn.get(cave);
    if (!old) return null;
    const kept = old.selection ? { selection: old.selection, size: old.size } : null;
    apply(cave, null);
    worn.delete(cave);
    return kept;
  };
  BL.characterEquipment = { apply, clear: (cave) => apply(cave, null), detach, supports: supported, selection, size, minimumSize, seed,
    get seeded() { return seeded; }, get loaded() { return recipes.size; } };
})();
