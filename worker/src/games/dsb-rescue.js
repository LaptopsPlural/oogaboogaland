// The outdoor world sleeps without players. Persistent account data never enters its public snapshot.
import { RESCUE_ROUTES as routes, RESCUE_ROUTE_REVISION as layout } from "../rescue-routes.js";
import { addPile, initialRescue, validateRescue, advanceRescue, projectRescue, rescueCommand, validAction } from "../rescue-world.js";

const { exact, integer, zoneId, delta } = globalThis.BL.rescueShared;
const poses = new Set(["follow", "sit", "eat", "poop", "sleep", "fly", "land"]);
const emptyOwner = () => ({ dog: null, sequence: 0, command: "", result: null, scooped: 0, migrated: false, lastDrop:0 });

function parse(m) {
  if (!m || typeof m !== "object") return false;
  if (m.t === "sync") return exact(m, ["t"]) ? m : false;
  if (m.t === "zone") return exact(m, ["t","zone"]) && zoneId(m.zone) ? m : false;
  if (m.t !== "pose") return validAction(m) ? m : false;
  const p = m.pose;
  return exact(m, ["t","zone","pose","dog"]) && zoneId(m.zone) && typeof m.dog === "string" &&
    exact(p, ["sequence","x","y","z","yaw","activity"]) && integer(p.sequence) && p.sequence > 0 &&
    [p.x,p.y,p.z].every(v => Number.isFinite(v) && Math.abs(v) <= 200) &&
    Number.isFinite(p.yaw) && Math.abs(p.yaw) <= 2*Math.PI && poses.has(p.activity) ? m : false;
}

function create(start, env, world) {
  const peers = new Map(), writes = new Map();
  let sim = initialRescue(start, routes), epoch = start, revision = 1, roster = 1, generation = 0;
  let publicFrame = null, patch = null;
  const invalidate = () => { revision++; };
  const frame = now => {
    if (publicFrame?.revision !== revision) {
      const next = projectRescue(sim, routes, { world, epoch, revision, at: now });
      patch = publicFrame && delta(publicFrame, next);
      publicFrame = next;
    }
    return publicFrame;
  };
  return {
    join(p, now, kept) {
      const owner = kept ? { dog: kept.dog, sequence: kept.sequence, command: kept.command, result: kept.result, scooped: kept.scooped, migrated: kept.migrated, lastDrop:kept.lastDrop || 0 } : emptyOwner();
      // Earlier private saves used an account-derived desk dog id. Keep outstanding
      // owner commands valid and give visiting peers a separate public dog id.
      const legacyDog = /^adopted:[0-9]+:/.test(owner.dog?.id) ? {...owner.dog, id:"adopted:"+crypto.randomUUID()} : null;
      peers.set(p.id, {owner, legacyDog, generation: ++generation, zone: "dsb-outside", pose: null, at: 0, sent: 0});
      if (peers.size === 1) advanceRescue(sim, routes, now, true);
      roster++;
    },
    leave(p, now) {
      peers.delete(p.id);
      roster++;
      if (!peers.size) advanceRescue(sim, routes, now, false);
      return false; // Remaining followers hear the removal on the next tick.
    },
    running: () => peers.size > 0,
    step(now) {
      if (peers.size && advanceRescue(sim, routes, now, true, new Date(now).getUTCHours() < 6)) invalidate();
      return false; // One state per tick. Ordinary movement uses the slower checkpoint interval.
    },
    motion: () => false,
    message(p, m, now) {
      const peer = peers.get(p.id);
      if (!peer || p.watcher) return false;
      if (m.t === "sync") { peer.sent = 0; return false; }
      if (m.t === "zone") {
        if (m.zone !== peer.zone) { peer.zone = m.zone; peer.pose = null; roster++; }
        return false;
      }
      if (m.t === "pose") {
        if (peer.owner.dog?.id === m.dog && peer.zone === m.zone && (!peer.pose || m.pose.sequence > peer.pose.sequence)) {
          const squat = m.pose.activity === "poop" && peer.pose?.activity !== "poop";
          peer.pose = m.pose; peer.at = now;
          if (squat && peer.zone === "dsb-outside" && now - peer.owner.lastDrop >= 120000) {
            addPile(sim, [m.pose.x, m.pose.y, m.pose.z].map(n => Math.round(n * 100)));
            peer.owner.lastDrop = now; writes.set(p.id, {...peer.owner}); invalidate();
            return true;
          }
        }
        return false;
      }
      if (!rescueCommand(sim, peer.owner, m)) return false;
      writes.set(p.id, {...peer.owner});
      if (peer.owner.result.ok) {
        if (m.t !== "scoop") { peer.pose = null; peer.legacyDog = null; roster++; }
        if (m.t === "scoop" || m.stray) invalidate();
      }
      return true;
    },
    stateFor(p, now) {
      const peer = peers.get(p.id), snapshot = frame(now), companions = [];
      for (const [id, other] of peers) {
        if (id === p.id || !other.owner.dog || !other.pose || other.zone !== peer.zone || now-other.at > 2000) continue;
        const dog = other.legacyDog || other.owner.dog;
        companions.push({sessionId:other.generation, generation:other.generation, bodyId:"player:"+other.generation, zone:other.zone, dog, pose:other.pose, at:other.at});
      }
      const context = {world, epoch, revision:roster, rescueRevision:revision, sessionId:peer.generation, generation:peer.generation, bodyId:"player:"+peer.generation, zone:peer.zone};
      const state = {owner:peer.owner, context, companions:{v:1, world, epoch, revision:roster, rescueRevision:revision, zone:peer.zone, at:now, companions}};
      if (peer.sent !== revision) {
        if (patch && peer.sent === patch.base) state.delta = patch;
        else state.frame = snapshot;
        peer.sent = revision;
      }
      return state;
    },
    summary: now => frame(now),
    accountWrites() { const changes = [...writes]; writes.clear(); return changes; },
    save: () => ({layout, sim}),
    restore(data, now) {
      if (data.layout !== layout) throw Error("DSB rescue route migration required");
      sim = validateRescue(data.sim, routes);
      // A crash may lose uncheckpointed movement or pile births. Old picks must
      // never refer to a different pile after recovery.
      sim.nextPile = Math.max(sim.nextPile, now * 512);
      sim.active = false; sim.wallAt = now; publicFrame = null;
    }
  };
}

export const rescue = {
  id:"dsb-rescue", venues:["dsb"], version:1, accounts:true, durable:true,
  // The edge authenticated this hash. Check it against the primary again when the socket actually arrives.
  admit: async (env, id, hash) => !!(hash && await env.DB.prepare(
    "SELECT 1 FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ?1 AND p.id = ?2 AND p.rescue_deleting = 0 AND s.expires_at > ?3"
  ).bind(hash,id,Math.floor(Date.now()/1000)).first()),
  enabled: env => env.DSB_RESCUE === "1", keepMs:Infinity, accountKeepMs:Infinity, saveMs:60000,
  stateOnTick:true, tickMs:1000, stateEvery:1, limits:{sockets:64, chars:512},
  buckets:{action:{rate:2, burst:3}, pose:{rate:4, burst:5}, zone:{rate:2, burst:3}},
  bucketOf:t => t === "zone" || t === "pose" ? t : "action", parse, create
};
