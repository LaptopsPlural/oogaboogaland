// The sliding doors at the back of the EntropyLab cave's room, between the island and its clean room
// (scene-cleanroom.js): one rig in each scene's copy of the same doorway, in the door's frame with +z out of the clean
// room toward the island. They fill the room's back wall: a steel portal with a lit header, a fixed frosted light
// either side, and two leaves that part sideways behind them. `create` builds a rig; `build` is the island's side of
// it (the rig, the walk through it into the clean room and back out, its prompts), on arcade-entrance.js's pattern: a
// visitor hands over with the doors still shut, so what they open on is the clean room itself. Allocates nothing a
// frame.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { createNode, addChild } = BL.scene;
  const { clamp } = BL.math;
  const { box, merge, noShadow } = BL.models;
  // The doorway: half its width and its height, how far each leaf slides and in how many seconds, how far in front of
  // the room's back wall the leaves' plane stands, and how deep the portal is.
  const DOOR = { half: 1.6, top: 2.9, slide: 1.5, seconds: 0.9, inset: 0.2, depth: 0.3, clear: 0.35 };
  const INK = { steel: "#dfe5ea", steelDk: "#a9b3bc", graphite: "#242a31", frost: "#b9e2e7", etch: "#8fe8d6", led: "#58f0c0", amber: "#ffb43a", red: "#ff5a4a", sign: "#0f151c", paper: "#eef6f8" };
  const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  const SCENE = "cleanroom";
  // Where the island's side asks to go through, how near, and how near the mouth a visitor must be before the clean
  // room's code is asked for.
  const ACTION = 0.9, REACH = 1.9, NEAR_SQ = 400;
  // Coming out with a third-person view, the Ooga walks on at most to `ROOM_LEFT` short of the room's mouth.
  const ROOM_LEFT = 1.2;
  const smooth = (t) => t * t * (3 - 2 * t);

  // A picture `w` by `h` metres facing +z, painted once on `px` pixels a metre by `paint(g, W, H)`, as bright as
  // `bright` says.
  const picture = (w, h, px, paint, bright = 0.9) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * px); canvas.height = Math.round(h * px);
    paint(canvas.getContext("2d"), canvas.width, canvas.height);
    const image = new Image();
    image.src = canvas.toDataURL("image/png");
    const geo = { verts: [-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0], faces: [{ i: [0, 1, 2, 3], color: [0, 0, 0], emissive: 0 }], lines: [], castShadow: false };
    geo.imageSurface = { asset: { width: canvas.width, height: canvas.height, load: () => image }, rect: [-w / 2, -h / 2, w, h], bright };
    return geo;
  };
  // Words centred on a dark plate, narrowed to fit rather than cut, with a line of small print under them.
  const plate = (words, small) => (g, W, H) => {
    g.fillStyle = INK.sign; g.fillRect(0, 0, W, H);
    g.textAlign = "center"; g.textBaseline = "middle";
    let px = H * 0.5;
    g.font = `bold ${px}px ${FONT}`;
    const wide = g.measureText(words).width, room = W * 0.9;
    if (wide > room) { px *= room / wide; g.font = `bold ${px}px ${FONT}`; }
    g.fillStyle = INK.paper; g.fillText(words, W / 2, H * 0.4);
    g.fillStyle = INK.led; g.fillRect(W * 0.08, H * 0.7, W * 0.84, Math.max(1, H * 0.018));
    g.font = `600 ${H * 0.15}px ${FONT}`;
    g.fillText(small, W / 2, H * 0.86);
  };
  // What shows behind the island's leaves as they part: the clean room's lobby, bright and out of focus.
  const glimpse = (g, W, H) => {
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#f4fbfc"); sky.addColorStop(0.55, "#dff3f5"); sky.addColorStop(1, "#c4e2e6");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const vx = W / 2, vy = H * 0.5;
    // The floor running away to the far wall, and the light strips over it.
    g.fillStyle = "#eaf5f6";
    g.beginPath(); g.moveTo(0, H); g.lineTo(W, H); g.lineTo(vx + W * 0.16, vy + H * 0.1); g.lineTo(vx - W * 0.16, vy + H * 0.1); g.closePath(); g.fill();
    g.strokeStyle = "rgba(88, 240, 192, 0.55)"; g.lineWidth = Math.max(1, W * 0.012);
    for (const s of [-1, 1]) for (const k of [0.34, 0.6]) {
      g.beginPath(); g.moveTo(vx + s * W * k, 0); g.lineTo(vx + s * W * 0.1, vy - H * 0.12); g.stroke();
    }
    // The far gallery's glass and its rail.
    g.fillStyle = "rgba(120, 200, 215, 0.35)"; g.fillRect(vx - W * 0.16, vy - H * 0.12, W * 0.32, H * 0.22);
    g.fillStyle = "#9fb4bd"; g.fillRect(vx - W * 0.16, vy + H * 0.02, W * 0.32, Math.max(1, H * 0.012));
  };

  // The rig's meshes for a wall `w` wide and `h` high: the portal (`frame`, in walkers' way), what lies on it and
  // lights it (`trim`), a leaf (the left one, its meeting edge toward +x; the right one is the same turned round), the
  // header's plates and logo screen, the lamp in its three states, and the backdrop behind the leaves.
  const meshes = BL.models.scopedMap();
  const parts = (w, h) => {
    const key = Math.round(w * 100) * 10000 + Math.round(h * 100);
    let made = meshes.get(key);
    if (!made) meshes.set(key, made = make(w, h));
    return made;
  };
  const make = (w, h) => {
    const D = DOOR, hw = w / 2 + 0.05, head = h + 0.05 - D.top, frame = [], trim = [], leaf = [];
    // The header over the whole wall, and the leaves' track housing under it.
    frame.push(box({ w: hw * 2, h: head - 0.16, d: D.depth, color: INK.steel, offset: { y: D.top + 0.16 + (head - 0.16) / 2 } }));
    frame.push(box({ w: hw * 2, h: 0.16, d: D.depth + 0.08, color: INK.graphite, offset: { y: D.top + 0.08 } }));
    for (const s of [-1, 1]) {
      // A jamb at the wall, the post beside the doorway, and between them a fixed light: a kick plate, two rails and a
      // frosted pane with three etched bands at eye level, which run on across the leaves.
      frame.push(box({ w: 0.16, h: D.top, d: D.depth, color: INK.steel, offset: { x: s * (hw - 0.08), y: D.top / 2 } }));
      frame.push(box({ w: 0.12, h: D.top, d: 0.16, color: INK.steel, offset: { x: s * (D.half + 0.06), y: D.top / 2, z: 0.07 } }));
      const x0 = D.half + 0.12, x1 = hw - 0.16, cx = s * (x0 + x1) / 2, pw = x1 - x0;
      frame.push(box({ w: pw, h: 0.42, d: 0.05, color: INK.steelDk, offset: { x: cx, y: 0.21, z: 0.07 } }));
      frame.push(box({ w: pw, h: 0.08, d: 0.07, color: INK.steel, offset: { x: cx, y: 0.46, z: 0.07 } }));
      frame.push(box({ w: pw, h: 0.08, d: 0.07, color: INK.steel, offset: { x: cx, y: D.top - 0.04, z: 0.07 } }));
      frame.push(box({ w: pw, h: D.top - 0.58, d: 0.025, color: INK.frost, emissive: 0.42, offset: { x: cx, y: 0.5 + (D.top - 0.58) / 2, z: 0.07 } }));
      for (const y of [1.3, 1.5, 1.7]) trim.push(box({ w: pw - 0.004, h: 0.05, d: 0.035, color: INK.etch, emissive: 0.75, offset: { x: cx, y, z: 0.07 } }));
      // A hands-free switch on the post, as a clean room's doors have: a steel plate with a lit ring.
      trim.push(box({ w: 0.1, h: 0.16, d: 0.02, color: INK.steelDk, offset: { x: s * (D.half + 0.06), y: 1.15, z: 0.16 } }));
      trim.push(box({ w: 0.05, h: 0.05, d: 0.025, color: INK.led, emissive: 1, offset: { x: s * (D.half + 0.06), y: 1.15, z: 0.165 } }));
    }
    // The threshold: a steel plate across the wall, a line of light across the doorway and hazard dashes before it.
    trim.push(box({ w: hw * 2 - 0.01, h: 0.02, d: 0.46, color: INK.steelDk, offset: { y: 0.01 } }));
    trim.push(box({ w: D.half * 2, h: 0.024, d: 0.05, color: INK.led, emissive: 1, offset: { y: 0.012, z: 0.26 } }));
    for (let i = 0; i < 16; i++) trim.push(box({ w: D.half * 2 / 16 - 0.02, h: 0.023, d: 0.1, color: i % 2 ? INK.graphite : "#f5c518", offset: { x: -D.half + (i + 0.5) * D.half * 2 / 16, y: 0.0115, z: 0.36 } }));
    // The sensor's eye under the header, and the plates' frames on it.
    trim.push(box({ w: 0.22, h: 0.07, d: 0.1, color: INK.graphite, offset: { y: D.top - 0.035, z: 0.19 } }));
    const signY = D.top + 0.16 + (head - 0.16) / 2, signH = Math.min(0.62, head - 0.34), logoH = signH + 0.08, logoW = logoH * BL.labWallpaper.width / BL.labWallpaper.height;
    const plateW = Math.min(2.1, hw - logoW / 2 - 0.5), plateX = logoW / 2 + 0.22 + plateW / 2;
    trim.push(box({ w: logoW + 0.1, h: logoH + 0.1, d: 0.04, color: INK.graphite, offset: { y: signY, z: D.depth / 2 + 0.02 } }));
    for (const s of [-1, 1]) trim.push(box({ w: plateW + 0.08, h: signH + 0.08, d: 0.03, color: INK.graphite, offset: { x: s * plateX, y: signY, z: D.depth / 2 + 0.015 } }));
    // A leaf: stiles, a kick plate with three ribs, a mid rail with a pull bar on each face, frosted panes with the
    // etched bands, and a line of light down its meeting edge.
    const lw = D.half;
    leaf.push(box({ w: 0.09, h: D.top - 0.02, d: 0.06, color: INK.steel, offset: { x: -lw / 2 + 0.045, y: D.top / 2 } }));
    leaf.push(box({ w: 0.11, h: D.top - 0.02, d: 0.06, color: INK.steel, offset: { x: lw / 2 - 0.055, y: D.top / 2 } }));
    leaf.push(box({ w: lw - 0.2, h: 0.1, d: 0.06, color: INK.steel, offset: { y: D.top - 0.07 } }));
    leaf.push(box({ w: lw - 0.2, h: 0.46, d: 0.05, color: INK.steelDk, offset: { y: 0.24 } }));
    for (const y of [0.14, 0.26, 0.38]) leaf.push(box({ w: lw - 0.34, h: 0.02, d: 0.06, color: INK.steel, offset: { y } }));
    leaf.push(box({ w: lw - 0.2, h: 0.07, d: 0.06, color: INK.steel, offset: { y: 1.02 } }));
    leaf.push(box({ w: lw - 0.2, h: 0.5, d: 0.025, color: INK.frost, emissive: 0.42, offset: { y: 0.735 } }));
    leaf.push(box({ w: lw - 0.2, h: D.top - 1.175, d: 0.025, color: INK.frost, emissive: 0.42, offset: { y: 1.055 + (D.top - 1.175) / 2 } }));
    for (const y of [1.3, 1.5, 1.7]) leaf.push(box({ w: lw - 0.204, h: 0.05, d: 0.035, color: INK.etch, emissive: 0.75, offset: { y } }));
    leaf.push(box({ w: 0.025, h: D.top - 0.6, d: 0.066, color: INK.led, emissive: 1, offset: { x: lw / 2 - 0.02, y: D.top / 2 + 0.1 } }));
    for (const z of [-0.045, 0.045]) leaf.push(box({ w: lw - 0.56, h: 0.05, d: 0.03, color: INK.graphite, offset: { y: 1.02, z } }));
    const logo = { verts: [-logoW / 2, -logoH / 2, 0, logoW / 2, -logoH / 2, 0, logoW / 2, logoH / 2, 0, -logoW / 2, logoH / 2, 0], faces: [{ i: [0, 1, 2, 3], color: [0, 0, 0], emissive: 0 }], lines: [], castShadow: false };
    logo.imageSurface = { asset: BL.labWallpaper, rect: [-logoW / 2, -logoH / 2, logoW, logoH] };
    const lamp = (color) => noShadow(box({ w: 0.1, h: 0.035, d: 0.03, color, emissive: 1, offset: { y: D.top - 0.035, z: 0.245 } }));
    return {
      // Lit from within, the wall casts no shadow: a post's would only streak the leaf sliding behind it.
      frame: noShadow(merge(...frame)), trim: noShadow(merge(...trim)), leaf: noShadow(merge(...leaf)), logo, signY, plateX, plateZ: D.depth / 2 + 0.032,
      plates: [picture(plateW, signH, 220, plate("ENTROPYLAB", "FULLY OFFLINE · AIR-GAPPED")), picture(plateW, signH, 220, plate("LAB FLOOR", "SUIT UP DOWNSTAIRS"))],
      lamps: [lamp(INK.led), lamp(INK.amber), lamp(INK.red)],
      backdrop: picture(D.half * 2, D.top, 96, glimpse, 0.85)
    };
  };

  // A rig under `parent` at (x, y, z) turned `turn` there, for a wall `width` wide and `height` high: the portal, its
  // two leaves and the lamp over the doorway. `signs` hangs the header's plates and logo screen on its island side, and
  // `backdrop` the lobby's glimpse behind the leaves, for a side with only rock there.
  const create = ({ parent, x = 0, y = 0, z = 0, turn = 0, width, height = 4, solids = null, signs = true, backdrop = false }) => {
    const D = DOOR, P = parts(width, height);
    const node = createNode({ position: { x, y, z }, rotation: { x: 0, y: turn, z: 0 } });
    const frame = createNode({ geometry: P.frame }), trim = createNode({ geometry: P.trim, sightHidden: true });
    const left = createNode({ position: { x: -D.half / 2, y: 0, z: -0.05 }, geometry: P.leaf });
    const right = createNode({ position: { x: D.half / 2, y: 0, z: -0.05 }, rotation: { x: 0, y: Math.PI, z: 0 }, geometry: P.leaf });
    const lamp = createNode({ geometry: P.lamps[0], sightHidden: true });
    addChild(node, frame, trim, left, right, lamp);
    let logo = null;
    const plates = [];
    if (signs) {
      logo = createNode({ geometry: P.logo, position: { x: 0, y: P.signY, z: P.plateZ + 0.012 }, sightHidden: true, matrixNative: true });
      addChild(node, logo);
      P.plates.forEach((geometry, i) => {
        const plate = createNode({ geometry, position: { x: (i ? 1 : -1) * P.plateX, y: P.signY, z: P.plateZ }, sightHidden: true });
        addChild(node, plate); plates.push(plate);
      });
    }
    if (backdrop) addChild(node, createNode({ geometry: P.backdrop, position: { x: 0, y: D.top / 2, z: -0.13 }, sightHidden: true }));
    addChild(parent, node);
    if (solids) solids.add(frame);
    let k = 0, opening = false, shown = 0;
    const pose = () => {
      const e = smooth(k) * D.slide;
      left.position.x = -D.half / 2 - e;
      right.position.x = D.half / 2 + e;
    };
    const update = (dt, open) => {
      opening = open;
      const was = k;
      k = clamp(k + (open ? dt : -dt) / D.seconds, 0, 1);
      if (k !== was) pose();
    };
    const set = (open) => { opening = open; k = open ? 1 : 0; pose(); };
    // The lamp over the doorway: 0 ready, 1 readying what lies beyond, 2 stuck, or shut with nothing behind yet.
    const light = (state) => { if (state !== shown) { shown = state; lamp.geometry = P.lamps[state]; } };
    // Sliding leaves have no side to swing to (the shared walk asks).
    const away = () => {};
    const liveGeometry = (out) => { for (const g of P.lamps) out.add(g); };
    return { node, frame, left, right, logo, plates, update, set, away, light, liveGeometry, get k() { return k; }, get open() { return k > 0.65; }, get opening() { return opening; } };
  };

  // The island's side, under the lab mouth's group: the rig against the room's back wall, and the walk through it.
  const build = ({ group, mouth: m, solids, addTarget, removeTarget }) => {
    const sr = Math.sin(m.ry), cr = Math.cos(m.ry), doorZ = -m.room.to + DOOR.inset;
    const door = create({ parent: group, z: doorZ, width: m.room.w, height: m.room.h, solids, backdrop: true });
    const frame = { x: m.x, z: m.z, sr, cr, ry: m.ry, plane: doorZ, floor: m.floorY };
    const actions = { enter: { kind: "lab-door", state: "enter" }, loading: { kind: "lab-door", state: "loading" }, retry: { kind: "lab-door", state: "retry" }, closed: { kind: "lab-door", state: "closed" } };
    const owner = { kind: "lab-door", priority: 2, weaponType: "none" };
    let visit = null, walk = null, barrier = false, prefetch = 0;
    const open = () => !!(BL.scenes[SCENE] && BL.scenes[SCENE].buildSteps || BL.scenes[SCENE] && BL.scenes[SCENE].prepare);
    const setBarrier = (on) => {
      if (on === barrier) return;
      barrier = on;
      if (on) { solids.add(door.left); solids.add(door.right); } else { solids.remove(door.left); solids.remove(door.right); }
    };
    setBarrier(true);

    // The clean room a visitor is about to walk into: its code, then its models, built behind the shut doors while
    // the visitor keeps walking the lab. What the director builds for the switch is then already there.
    const prepare = () => {
      const scene = BL.scenes[SCENE], models = BL.models, ctx = visit.ctx;
      const asked = models.withScope(SCENE, () => scene.prepare ? scene.prepare(null, ctx, SCENE) : null);
      const built = () => {
        if (!scene.buildSteps) return null;
        return BL.buildTasks.run(models.withScope(SCENE, () => scene.buildSteps(ctx)), SCENE, ctx.signal);
      };
      return asked && asked.then ? asked.then(built) : built();
    };
    const onThrough = (crossing) => {
      const { pilot, world, go, hud, input } = visit;
      world.cleanroomCrossing = crossing;
      // The clean room builds its copy of this room to the island's own measure.
      world.cleanroomRoom = { w: m.room.w, h: m.room.h, from: m.room.from, to: m.room.to };
      visit.grab();
      world.pilot = pilot.player.traits.name;
      pilot.controls.reset(); input.reset(); pilot.setActive(false); hud.tooltip.hide();
      visit.setEntering(true);
      if (!go(SCENE, null, true)) { world.cleanroomCrossing = null; visit.setEntering(false); pilot.setActive(true); return false; }
      return true;
    };

    const bind = (v) => {
      visit = v;
      walk = BL.arcadeDoors.walk({ door, frame, sign: -1, pilot: v.pilot, crew: v.crew, camera: v.camera, prepare, onThrough, followMin: v.followMin, shut: true, half: DOOR.half, keepView: true, keptReach: m.room.to - m.room.from - DOOR.inset - ROOM_LEFT });
      door.set(false);
      door.light(0);
      setBarrier(true);
      for (const plate of door.plates) addTarget(plate, owner);
    };
    const unbind = () => {
      if (!visit) return;
      for (const plate of door.plates) removeTarget(plate);
      // A walk handed over to the clean room ends here: the island may be kept for the way back, so its Ooga gets its
      // head back.
      if (walk) walk.reset();
      visit = walk = null;
    };
    const update = (dt, elapsed, player) => {
      if (!walk) return;
      // With no place behind them yet the doors stand shut and ready nothing: a load could only fail, and the lamp
      // would call that stuck while the prompt says not open yet.
      if (!open()) { door.light(2); return; }
      walk.update(dt, player);
      setBarrier(door.k === 0);
      door.light(walk.state.failed ? 2 : walk.state.busy ? 1 : 0);
      const near = player ? (player.root.position.x - m.x) ** 2 + (player.root.position.z - m.z) ** 2 < NEAR_SQ : false;
      if (near && elapsed >= prefetch) { prefetch = elapsed + 1; BL.deferred.prefetchScene(SCENE); }
    };
    // Once the camera is final for the frame: the view through a door walk.
    const afterCamera = (camera, dt) => { if (walk) walk.view(dt); };
    const nearby = (x, y, z) => {
      if (!walk || walk.holding) return null;
      const at = doorZ + ACTION, dx = x - (m.x + sr * at), dz = z - (m.z + cr * at);
      if (Math.hypot(dx, dz) >= REACH || Math.abs(dx * cr - dz * sr) >= DOOR.half - 0.4 || Math.abs(y - 1.1 - m.floorY) > 0.9) return null;
      return !open() ? actions.closed : walk.state.failed ? actions.retry : walk.state.busy ? actions.loading : actions.enter;
    };
    // Asked while the clean room is still loading, the walk starts as soon as it is ready.
    const use = (action) => { if (action.state !== "closed") walk.ask(); else visit.hud.toast("These doors are not open yet."); };
    const prompt = (action, hud, coarse) => {
      if (action.state === "loading") { hud.hint("Opening the doors…"); hud.setAct("WAIT"); }
      else if (action.state === "retry") { hud.hint(coarse ? "The doors stuck. Tap RETRY" : "The doors stuck. Press Space to try again"); hud.setAct("RETRY"); }
      else if (action.state === "closed") { hud.hint("These doors are not open yet"); hud.setAct("CLOSED"); }
      else { hud.hint(coarse ? "Tap ENTER LAB to go in" : "Press Space to go through the doors"); hud.setAct("ENTER LAB"); }
    };
    const tip = () => "EntropyLab · walk up to its doors";
    // A way back that was cancelled: the doors are walkable again.
    const stay = () => { if (walk && walk.holding) walk.reset(); };
    // Coming back out through the doors: the Ooga and the view as they stood when the clean room let go, both past
    // the doors already, walking on with the doors open behind them.
    // Coming back out of the clean room: on from where the walk left off, but no further back than the Ooga can stand,
    // since the rock begins `inset` behind these doors and it would be held in it.
    const arrive = (crossing) => {
      const { pilot } = visit, along = doorZ + Math.max(crossing.past, DOOR.clear), across = clamp(crossing.across, -DOOR.half + 0.5, DOOR.half - 0.5);
      pilot.navigate({ position: { x: m.x + sr * along + cr * across, y: m.floorY, z: m.z + cr * along - sr * across }, yaw: m.ry + Math.PI, pitch: crossing.pitch, dist: crossing.dist, framed: true });
      setBarrier(false);
      walk.arrive(crossing, pilot.player, m.ry + Math.PI);
    };
    // Back by Escape or the Leave button: inside the room `out` in front of the doors, facing the mouth, the view
    // behind it.
    const standBefore = (out) => {
      const along = doorZ + out;
      visit.pilot.navigate({ position: { x: m.x + sr * along, y: m.floorY, z: m.z + cr * along }, yaw: m.ry + Math.PI, pitch: 0.18, dist: out - 0.7 });
    };
    // Where the doors stand in the world, for a route's first step and the island's picture taken from them.
    const at = { x: m.x + sr * doorZ, y: m.floorY + 1.1, z: m.z + cr * doorZ };
    const liveGeometry = (set) => door.liveGeometry(set);
    return { door, frame, at, doorZ, bind, unbind, update, afterCamera, nearby, use, prompt, tip, stay, arrive, standBefore, liveGeometry, dispose: unbind, get walk() { return walk; }, get warming() { return !!walk && walk.state.busy; } };
  };

  BL.labDoors = { DOOR, SCENE, create, build, picture };
})();
