// The lying pose records lying.mjs measures and draws, in the rig's form (scripts/clanker/rig.mjs, LAYPOSES), the same two
// the game uses: A, the clanker collab's tuned pose on its side (b186), and E, on its back with its hands on the belly,
// whose angles `lying.mjs solve E` found from its reach (each hand on the belly, its elbow out on the ground at its side)
// against A's bars. lounge "back" for the pose that lies on the back (drawn once); a side pose is drawn on both sides.
// Angles in degrees: a negative swing reaches forward, an elbow folds negative and a knee positive, a roll turns a limb
// in across the body, a yaw turns it about the body's length.
const A = { title: "on its side (b186)", body: [84, 0, 90], sink: true, sinkFore: true,
  under: { arm: [-120, -60, -12, 0], leg: [0, 0, 15, 0] }, top: { arm: [30, -30, 15, 0], leg: [0, 0, 15, 0] },
  head: 0, nod: 0, spine: [0, 0], shin: 3, shfwd: 3, tshin: 0, hipdrop: 0, rests: ["legUNDER", "torso:1.3"] };
const at = (ref, off) => ({ ref, off });
const E = { title: "on its back, hands on the belly", lounge: "back", body: [0, -90, 0], sink: false, sinkFore: false,
  under: { arm: [21, -76, 27, 31], leg: [0, 0, 0, 0] }, top: { arm: [21, -76, 27, 31], leg: [0, 0, 0, 0] },
  head: 0, nod: 0, spine: [0, 0], shin: 0, shfwd: 0, tshin: 0, hipdrop: 0, toe: 35, rests: ["torso", "shinR:2", "shinL:2"],
  reaches: [{ limb: "both.arm", at: at("chest", [6, -6, 4]), pole: at("chest", [-3, -6, 9]) }], free: ["nod"] };
export const POSES = { A, E };
