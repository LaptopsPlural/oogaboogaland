// A baked character: an Ooga as plain data, its builder's output written down once, so the game can show it without
// running the code that made it (docs/character-repos.md). Shared unchanged by the classic page and the Worker:
// `validate` is the whole check a contributor's file gets, `restore` (page only) turns one back into the template
// `models.templateFor` would have built, and `bake` (page only, from a build made with compactGeometry off) writes one.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const STANDARD = 1, BODY = "hero-1";
  const LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, nodes: 96, geometries: 96, verts: 120000, faces: 80000, faceVerts: 64,
    reach: 6, scale: 50, number: 1e4, text: 200, idle: 24, look: 64, object: 24, depth: 3 });
  const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, KEY = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
  const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  // The builder's hooks a character may have been baked from: kept by name only, so the equipment and the wardrobe
  // know what kind of head and body it has. A baked character never runs one.
  const HOOKS = Object.freeze(["torso", "club", "gear", "skull", "hat", "crown", "eyes", "mark", "hatNodes", "headgear", "extras", "refine", "model", "tint"]);
  // What a node may carry beyond its transform, by kind: numbers, flags, small objects of numbers, and references.
  const NODE_NUMBERS = Object.freeze(["glow", "highlight", "scorch", "ember", "poseYaw", "poseLean", "poseLeanY", "poseTip", "ammoPopAt", "swing", "forearm", "hang", "flatDrop", "depthBias", "smokeOpacity"]);
  const NODE_FLAGS = Object.freeze(["visible", "cameraHidden", "ammoReloading", "hand", "portraitHidden", "surface", "flat", "sightHidden"]);
  const NODE_OBJECTS = Object.freeze(["ride", "packAt"]);
  const GEO_NUMBERS = Object.freeze(["weaponLength", "slingTurn", "combatTurn"]);
  const GEO_FLAGS = Object.freeze(["characterPart", "stoneAxe", "castShadow", "slingHiltUp", "depthOffset", "smooth"]);

  // ---- bytes: base64 of typed arrays, by hand, so every runtime that loads this file reads it alike ----
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", CODES = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) CODES[ALPHABET.charCodeAt(i)] = i;
  const toBase64 = (array) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength), out = [];
    for (let i = 0; i < bytes.length; i += 3) {
      const n = bytes[i] << 16 | (bytes[i + 1] || 0) << 8 | (bytes[i + 2] || 0);
      out.push(ALPHABET[n >> 18 & 63] + ALPHABET[n >> 12 & 63] + (i + 1 < bytes.length ? ALPHABET[n >> 6 & 63] : "=") + (i + 2 < bytes.length ? ALPHABET[n & 63] : "="));
    }
    return out.join("");
  };
  const fromBase64 = (text, Type) => {
    if (typeof text !== "string" || text.length > LIMITS.bytes * 2 || text.length % 4) return null;
    const pad = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0, length = text.length / 4 * 3 - pad;
    if (length % Type.BYTES_PER_ELEMENT) return null;
    const bytes = new Uint8Array(length);
    for (let i = 0, o = 0; i < text.length; i += 4) {
      let n = 0;
      for (let k = 0; k < 4; k++) {
        const c = text.charCodeAt(i + k), v = c === 61 && i + k >= text.length - pad ? 0 : c < 128 ? CODES[c] : -1;
        if (v < 0) return null;
        n = n << 6 | v;
      }
      if (o < length) bytes[o++] = n >> 16 & 255;
      if (o < length) bytes[o++] = n >> 8 & 255;
      if (o < length) bytes[o++] = n & 255;
    }
    return new Type(bytes.buffer);
  };

  // ---- validation: one linear pass, nothing run ----
  const finite = (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= LIMITS.number;
  const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  const text = (v, max = LIMITS.text) => typeof v === "string" && v.trim().length > 0 && v.length <= max && !CONTROL.test(v);
  const numbers = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);
  // A small object of numbers and flags, nested a little (a ride's rest, a fist's measures).
  const measures = (v, depth = 0) => plain(v) && depth < LIMITS.depth && Object.keys(v).length <= LIMITS.object
    && Object.entries(v).every(([k, x]) => KEY.test(k) && (finite(x) || typeof x === "boolean" || (Array.isArray(x) && x.length <= 64 && x.every(finite)) || measures(x, depth + 1)));
  const only = (v, allowed) => Object.keys(v).every((k) => allowed.includes(k));

  // What a bake was made from, where the island can make it again (`reproducible`): `source`, the SHA-256 of the
  // character's file in the island's cast (scripts/character-bake.mjs `sourceOf`), and `worn`, the wardrobe it wore
  // (equipment-wardrobe.js's choices, by slot; {} its own look). Only checked for shape here: the page checks each choice
  // against the wardrobe before wearing it, and a claim that is not true only builds its owner's own Ooga from its code.
  const SOURCE = /^[a-f0-9]{64}$/, ITEM = /^[a-z0-9][a-z0-9-]{0,79}$/, HEX = /^#[0-9a-f]{6}$/;
  const choice = (c) => plain(c) && only(c, ["item", "version", "color", "size", "height"])
    && (c.item === "none" || c.item === "custom" || ITEM.test(c.item || "")) && (c.version === undefined || c.version === null || SOURCE.test(c.version))
    && (c.color === undefined || HEX.test(c.color)) && [c.size, c.height].every((n) => n === undefined || Number.isInteger(n) && n >= 0 && n <= 1000);
  const made = (m) => plain(m) && only(m, ["source", "worn"]) && SOURCE.test(m.source || "") && plain(m.worn)
    && Object.keys(m.worn).length <= LIMITS.object && Object.entries(m.worn).every(([k, c]) => KEY.test(k) && choice(c));
  const reproducible = (traits) => !!(traits && traits.baked && traits.baked.made && traits.source && traits.baked.made.source === traits.source);

  const validate = (data) => {
    const fail = (where) => "character: " + where;
    if (!plain(data) || !only(data, ["standard", "body", "character", "hooks", "geometries", "nodes", "parts", "build", "bare", "made"])) return fail("fields");
    if (data.standard !== STANDARD) return fail("standard");
    if (data.body !== BODY) return fail("body version");
    if (data.made !== undefined && !made(data.made)) return fail("made");
    const c = data.character;
    if (!plain(c) || !only(c, ["handle", "github", "display", "joined", "lastCommit", "look", "voice"])) return fail("character fields");
    if (!HANDLE.test(c.handle || "") || (c.github !== undefined && !HANDLE.test(c.github))) return fail("handle");
    if (c.display !== undefined && !text(c.display, 39)) return fail("display");
    if (!finite(c.joined / 1e6) || !finite(c.lastCommit / 1e6)) return fail("dates");
    if (!plain(c.look) || Object.keys(c.look).length > LIMITS.look) return fail("look");
    for (const [k, v] of Object.entries(c.look)) if (!KEY.test(k) || !(finite(v) || typeof v === "boolean" || text(v, 64) || measures(v))) return fail("look." + k);
    if (c.voice !== undefined) {
      const v = c.voice;
      if (!plain(v) || !only(v, ["poke", "idle"]) || (v.poke !== undefined && !text(v.poke)) || (v.idle !== undefined
        && (!Array.isArray(v.idle) || v.idle.length > LIMITS.idle || !v.idle.every((line) => text(line))))) return fail("voice");
    }
    if (!Array.isArray(data.hooks) || data.hooks.length > HOOKS.length || !data.hooks.every((h) => HOOKS.includes(h)) || new Set(data.hooks).size !== data.hooks.length) return fail("hooks");
    const G = data.geometries, N = data.nodes;
    if (!Array.isArray(G) || G.length > LIMITS.geometries || !Array.isArray(N) || N.length < 1 || N.length > LIMITS.nodes) return fail("counts");
    const geo = (i) => Number.isInteger(i) && i >= 0 && i < G.length, node = (i) => Number.isInteger(i) && i >= 0 && i < N.length;
    let verts = 0, faces = 0;
    for (let g = 0; g < G.length; g++) {
      const x = G[g], where = "geometry " + g;
      if (!plain(x) || !only(x, ["verts", "sizes", "index", "colors", "emissive", "normals", "voxel", "pointing", "tinted", ...GEO_NUMBERS, ...GEO_FLAGS])) return fail(where + " fields");
      const v = fromBase64(x.verts, Float32Array), sizes = fromBase64(x.sizes, Uint8Array), index = fromBase64(x.index, Uint32Array), colors = fromBase64(x.colors, Uint8Array);
      if (!v || v.length % 3 || !sizes || !index || !colors || colors.length !== sizes.length * 3) return fail(where + " arrays");
      for (let i = 0; i < v.length; i++) if (!(Math.abs(v[i]) <= LIMITS.reach)) return fail(where + " reaches too far");
      let at = 0;
      for (let f = 0; f < sizes.length; f++) {
        if (sizes[f] < 3 || sizes[f] > LIMITS.faceVerts) return fail(where + " face size");
        at += sizes[f];
      }
      if (at !== index.length) return fail(where + " index length");
      for (let i = 0; i < index.length; i++) if (index[i] >= v.length / 3) return fail(where + " index range");
      if (x.emissive !== undefined) {
        const e = fromBase64(x.emissive, Float64Array);
        if (!e || e.length !== sizes.length || !e.every((n) => n === -1 || (n >= 0 && n <= 4))) return fail(where + " emissive");
      }
      if (x.normals !== undefined) { const n = fromBase64(x.normals, Float32Array); if (!n || n.length !== v.length || !n.every((k) => Math.abs(k) <= 2)) return fail(where + " normals"); }
      if (x.voxel !== undefined && !numbers(x.voxel, 4)) return fail(where + " voxel");
      for (const k of ["pointing", "tinted"]) if (x[k] !== undefined && (!geo(x[k]) || x[k] === g)) return fail(where + " " + k);
      for (const k of GEO_NUMBERS) if (x[k] !== undefined && !finite(x[k])) return fail(where + " " + k);
      for (const k of GEO_FLAGS) if (x[k] !== undefined && typeof x[k] !== "boolean") return fail(where + " " + k);
      verts += v.length / 3; faces += sizes.length;
    }
    if (verts > LIMITS.verts || faces > LIMITS.faces) return fail("too detailed");
    for (let n = 0; n < N.length; n++) {
      const x = N[n], where = "node " + n;
      if (!plain(x) || !only(x, ["parent", "position", "rotation", "scale", "quaternion", "geometry", "legs", "tail", "skins", ...NODE_NUMBERS, ...NODE_FLAGS, ...NODE_OBJECTS])) return fail(where + " fields");
      if (n === 0 ? x.parent !== -1 : !(Number.isInteger(x.parent) && x.parent >= 0 && x.parent < n)) return fail(where + " parent");
      if (!numbers(x.position, 3) || !numbers(x.rotation, 3) || !numbers(x.scale, 3)) return fail(where + " transform");
      if (!x.position.every((p) => Math.abs(p) <= LIMITS.reach) || !x.scale.every((s) => Math.abs(s) <= LIMITS.scale)) return fail(where + " transform range");
      if (x.quaternion !== undefined && !numbers(x.quaternion, 4)) return fail(where + " quaternion");
      if (x.geometry !== undefined && !geo(x.geometry)) return fail(where + " geometry");
      if (x.legs !== undefined && (!Array.isArray(x.legs) || x.legs.length > 8 || !x.legs.every(node))) return fail(where + " legs");
      if (x.tail !== undefined && !node(x.tail)) return fail(where + " tail");
      if (x.skins !== undefined && (!plain(x.skins) || Object.keys(x.skins).length > 8 || !Object.entries(x.skins).every(([k, g]) => KEY.test(k) && geo(g)))) return fail(where + " skins");
      for (const k of NODE_NUMBERS) if (x[k] !== undefined && !finite(x[k])) return fail(where + " " + k);
      for (const k of NODE_FLAGS) if (x[k] !== undefined && typeof x[k] !== "boolean") return fail(where + " " + k);
      for (const k of NODE_OBJECTS) if (x[k] !== undefined && !measures(x[k])) return fail(where + " " + k);
    }
    const P = data.parts;
    if (!plain(P) || Object.keys(P).length > 64) return fail("parts");
    for (const [k, v] of Object.entries(P)) if (!KEY.test(k) || !(node(v) || (Array.isArray(v) && v.length <= 32 && v.every(node)))) return fail("parts." + k);
    const b = data.build;
    if (!plain(b) || !only(b, ["modelled", "elbow", "back", "armScale", "fist", "hip", "headOffset", "headOpen", "headClosed", "portraitHead", "skins", "clubRest", "clubCarry", "tint", "gunHeadBounds", "height", "slim"])) return fail("build fields");
    if (typeof b.modelled !== "boolean" || !finite(b.hip) || !finite(b.headOffset)) return fail("build numbers");
    if ((b.height !== undefined && !(finite(b.height) && b.height > 0.5 && b.height < 2)) || (b.slim !== undefined && typeof b.slim !== "boolean")) return fail("build height");
    for (const k of ["back", "armScale"]) if (b[k] !== undefined && !finite(b[k])) return fail("build." + k);
    for (const k of ["elbow", "fist", "clubRest", "clubCarry", "gunHeadBounds"]) if (b[k] !== undefined && b[k] !== null && !measures(b[k])) return fail("build." + k);
    if (!geo(b.headOpen) || !geo(b.headClosed) || !geo(b.portraitHead)) return fail("build heads");
    if (!plain(b.skins) || !only(b.skins, ["club", "gun"])) return fail("build.skins");
    for (const s of Object.values(b.skins)) if (!plain(s) || Object.keys(s).length > 16 || !Object.entries(s).every(([k, g]) => KEY.test(k) && geo(g))) return fail("build.skins");
    if (b.tint !== null && (!Array.isArray(b.tint) || b.tint.length > G.length || !b.tint.every((p) => Array.isArray(p) && p.length === 2 && geo(p[0]) && geo(p[1])))) return fail("build.tint");
    if (data.bare !== null && (!plain(data.bare) || !only(data.bare, ["headOpen", "headClosed", "portraitHead"]) || !Object.values(data.bare).every(geo))) return fail("bare heads");
    return null;
  };

  // ---- baking (page only) ----
  const bake = (template, bare, character, worn) => {
    const geos = new Map(), G = [], nodes = new Map(), N = [];
    const geoId = (g) => {
      if (!g) return undefined;
      let id = geos.get(g);
      if (id !== undefined) return id;
      if (!Array.isArray(g.verts) && !ArrayBuffer.isView(g.verts)) throw new Error("bake: no vertices");
      id = G.length; geos.set(g, id);
      const out = {}; G.push(out);
      // A packed mesh (compact-geometry.js) gives its faces as fresh plain records, which leave its own cache empty.
      const packed = BL.compactGeometry?.storageOf(g), faces = packed ? Array.from({ length: packed.count }, (_, i) => BL.compactGeometry.copyFace(g, i)) : g.faces, sizes = new Uint8Array(faces.length), colors = new Uint8Array(faces.length * 3), emissive = new Float64Array(faces.length);
      let count = 0, glow = false;
      faces.forEach((f, i) => { sizes[i] = f.i.length; count += f.i.length; colors.set(f.color, i * 3); emissive[i] = f.emissive === undefined ? -1 : f.emissive; if (f.emissive !== undefined) glow = true; });
      const index = new Uint32Array(count);
      let at = 0;
      for (const f of faces) for (const k of f.i) index[at++] = k;
      out.verts = toBase64(Float32Array.from(g.verts)); out.sizes = toBase64(sizes); out.index = toBase64(index); out.colors = toBase64(colors);
      if (glow) out.emissive = toBase64(emissive);
      if (g.normals) out.normals = toBase64(Float32Array.from(g.normals));
      if (g.voxel) out.voxel = Array.from(g.voxel);
      for (const k of [...GEO_NUMBERS, ...GEO_FLAGS]) if (g[k] !== undefined) out[k] = g[k];
      if (typeof g.pointing === "function") out.pointing = geoId(g.pointing());
      if (g.tinted) out.tinted = geoId(g.tinted);
      if (g.lines && g.lines.length) throw new Error("bake: line geometry is not part of the standard");
      return id;
    };
    const visit = (n, parent) => {
      const id = N.length, out = { parent, position: [n.position.x, n.position.y, n.position.z], rotation: [n.rotation.x, n.rotation.y, n.rotation.z], scale: [n.scale.x, n.scale.y, n.scale.z] };
      nodes.set(n, id); N.push(out);
      if (n.quaternion) out.quaternion = Array.from(n.quaternion);
      if (n.geometry) out.geometry = geoId(n.geometry);
      const defaults = BL.scene.createNode();
      // A number the builder leaves infinite (a magazine banana's pop time) is a starting value the restore puts back.
      for (const k of NODE_NUMBERS) if (Number.isFinite(n[k]) && n[k] !== defaults[k]) out[k] = n[k];
      for (const k of NODE_FLAGS) if (n[k] !== undefined && n[k] !== defaults[k]) out[k] = n[k];
      for (const k of NODE_OBJECTS) if (n[k] !== undefined) out[k] = JSON.parse(JSON.stringify(n[k]));
      if (n.skins) out.skins = Object.fromEntries(Object.entries(n.skins).map(([k, g]) => [k, geoId(g)]));
      for (const child of n.children) visit(child, id);
    };
    visit(template.root, -1);
    // References to other nodes, once every node has its number.
    for (const [n, id] of nodes) {
      if (n.legs) N[id].legs = n.legs.map((leg) => nodes.get(leg));
      if (n.tail) N[id].tail = nodes.get(n.tail);
    }
    const parts = {};
    for (const [k, v] of Object.entries(template.parts)) parts[k] = Array.isArray(v) ? v.map((n) => nodes.get(n)) : nodes.get(v);
    const copy = (v) => v === undefined || v === null ? v : JSON.parse(JSON.stringify(v, (k, x) => ArrayBuffer.isView(x) ? Array.from(x) : x));
    const skins = {};
    for (const [kind, set] of Object.entries(template.skins)) skins[kind] = Object.fromEntries(Object.entries(set).map(([k, g]) => [k, geoId(g)]));
    const build = { modelled: !!template.modelled, elbow: copy(template.elbow), back: template.back, armScale: template.armScale, fist: copy(template.fist),
      hip: template.hip, headOffset: template.headOffset, headOpen: geoId(template.headOpen), headClosed: geoId(template.headClosed),
      portraitHead: geoId(template.portraitHead), skins, clubRest: copy(template.clubRest), clubCarry: copy(template.clubCarry),
      tint: template.tint ? [...template.tint].map(([a, b]) => [geoId(a), geoId(b)]) : null, gunHeadBounds: copy(template.gunHeadBounds),
      // The height and build it was drawn at, which a worn height or body changes: what reads an Ooga's height (its hat,
      // its eyes, its seat) reads this one.
      height: template.traits.height, slim: !!template.traits.slim };
    for (const k of Object.keys(build)) if (build[k] === undefined) delete build[k];
    // A bare head the same as the ordinary one is the ordinary one's mesh, not a second copy.
    const same = (a, b) => a === b || (!!a && !!b && a.verts.length === b.verts.length && a.faces.length === b.faces.length
      && a.verts.every((v, i) => v === b.verts[i]) && a.faces.every((f, i) => f.emissive === b.faces[i].emissive && f.color.join() === b.faces[i].color.join() && f.i.join() === b.faces[i].i.join()));
    const bareOf = (k) => same(bare[k], template[k]) ? geoId(template[k]) : geoId(bare[k]);
    const bareHeads = bare ? { headOpen: bareOf("headOpen"), headClosed: bareOf("headClosed"), portraitHead: bareOf("portraitHead") } : null;
    const who = { handle: character.handle, joined: character.joined, lastCommit: character.lastCommit, look: copy(character.look || {}) };
    if (character.github) who.github = character.github;
    if (character.display) who.display = character.display;
    if (character.voice) who.voice = copy(character.voice);
    const out = { standard: STANDARD, body: BODY, character: who, hooks: HOOKS.filter((h) => character.dress && character.dress[h]),
      geometries: G, nodes: N, parts, build, bare: bareHeads };
    // Made from the cast's own file: what to make it again from (`reproducible`).
    if (character.source) out.made = { source: character.source, worn: copy(worn || {}) };
    return out;
  };

  // ---- restoring (page only): the template, as models.buildCaveman returns it ----
  const restore = (data, traits) => {
    const { createNode, addChild } = BL.scene;
    const G = data.geometries.map((x) => {
      const v = fromBase64(x.verts, Float32Array), sizes = fromBase64(x.sizes, Uint8Array), index = fromBase64(x.index, Uint32Array), colors = fromBase64(x.colors, Uint8Array);
      const emissive = x.emissive ? fromBase64(x.emissive, Float64Array) : null, faces = new Array(sizes.length);
      let at = 0;
      for (let f = 0; f < sizes.length; f++) {
        const face = { i: Array.from(index.subarray(at, at + sizes[f])), color: [colors[f * 3], colors[f * 3 + 1], colors[f * 3 + 2]] };
        if (emissive && emissive[f] !== -1) face.emissive = emissive[f];
        faces[f] = face; at += sizes[f];
      }
      const g = { verts: Array.from(v), faces, lines: [] };
      if (x.normals) g.normals = Array.from(fromBase64(x.normals, Float32Array));
      if (x.voxel) g.voxel = Float32Array.from(x.voxel);
      for (const k of [...GEO_NUMBERS, ...GEO_FLAGS]) if (x[k] !== undefined) g[k] = x[k];
      return g;
    });
    data.geometries.forEach((x, i) => {
      if (x.pointing !== undefined) { const hand = G[x.pointing]; G[i].pointing = () => hand; }
      if (x.tinted !== undefined) G[i].tinted = G[x.tinted];
    });
    const N = data.nodes.map((x) => {
      const n = createNode({ position: { x: x.position[0], y: x.position[1], z: x.position[2] }, rotation: { x: x.rotation[0], y: x.rotation[1], z: x.rotation[2] },
        scale: { x: x.scale[0], y: x.scale[1], z: x.scale[2] }, geometry: x.geometry === undefined ? null : G[x.geometry] });
      if (x.quaternion) n.quaternion = Float32Array.from(x.quaternion);
      for (const k of [...NODE_NUMBERS, ...NODE_FLAGS]) if (x[k] !== undefined) n[k] = x[k];
      for (const k of NODE_OBJECTS) if (x[k] !== undefined) n[k] = JSON.parse(JSON.stringify(x[k]));
      if (x.skins) n.skins = Object.fromEntries(Object.entries(x.skins).map(([k, g]) => [k, G[g]]));
      return n;
    });
    data.nodes.forEach((x, i) => {
      if (x.parent >= 0) addChild(N[x.parent], N[i]);
      if (x.legs) N[i].legs = x.legs.map((l) => N[l]);
      if (x.tail !== undefined) N[i].tail = N[x.tail];
    });
    const parts = {};
    for (const [k, v] of Object.entries(data.parts)) parts[k] = Array.isArray(v) ? v.map((i) => N[i]) : N[v];
    for (const round of parts.gunBananas || []) if (round.ammoPopAt === undefined) round.ammoPopAt = -Infinity;
    const b = data.build, skins = { club: {}, gun: {} };
    for (const kind of ["club", "gun"]) for (const [k, g] of Object.entries(b.skins[kind] || {})) skins[kind][k] = G[g];
    let tint = null;
    if (b.tint) { tint = new Map(); for (const [x, y] of b.tint) tint.set(G[x], G[y]); }
    const fist = b.fist ? { ...b.fist, ...(b.fist.tip ? { tip: Float64Array.from(b.fist.tip) } : null) } : b.fist;
    const bare = data.bare ? { headOpen: G[data.bare.headOpen], headClosed: G[data.bare.headClosed], portraitHead: G[data.bare.portraitHead] } : null;
    if (b.height !== undefined) traits = { ...traits, height: b.height, slim: b.slim };
    return { root: N[0], parts, traits, modelled: b.modelled, elbow: b.elbow, back: b.back, armScale: b.armScale, fist, hip: b.hip, headOffset: b.headOffset,
      headOpen: G[b.headOpen], headClosed: G[b.headClosed], portraitHead: G[b.portraitHead], skins, clubRest: b.clubRest, clubCarry: b.clubCarry, tint,
      // The head's bounds come from the scene's own cache, as the builder takes them.
      gunHeadBounds: BL.scene.boundsOf(G[b.headOpen]), baked: true, bare };
  };

  // The registry row a baked file stands for: its character with the hooks it was baked from, by name only.
  // `digest`, the SHA-256 of its JSON, is what the Worker publishes it under (character-live.js compares it).
  const entry = (data, digest) => ({ ...data.character, dress: Object.freeze(Object.fromEntries(data.hooks.map((h) => [h, true]))), baked: data, ...(digest ? { digest } : null) });

  BL.characterBaked = Object.freeze({ STANDARD, BODY, LIMITS, HOOKS, validate, bake, restore, entry, reproducible });
})();
