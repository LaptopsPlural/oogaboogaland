# Proposed acceptance budgets for island NPCs and DSB rescue

Draft for issues [#377](https://github.com/OogaBoogaX/oogaboogaland/issues/377) and [#384](https://github.com/OogaBoogaX/oogaboogaland/issues/384). These limits are proposed for maintainer discussion. The staging comparison and load tests await agreement.

| Measure | Proposed target |
| --- | --- |
| Workload | Two signed-in clients, one busy route per scene, one baseline and one candidate. Use two minutes of warm-up and ten measured minutes per revision, one reconnect, and a five-minute observation after everyone leaves. |
| Frame time | Per device and quality tier, p95 frame time at most 10% above its matched baseline. Preserve the repository’s existing 55 FPS floor in its designated desktop test. Target at least 30 FPS on a physical phone. |
| Feature traffic received by each follower | Mean during the measured busy interval at most 12 KiB/s for the island or 24 KiB/s for DSB rescue. Record full join and reconnect snapshot bytes separately. Measure payload, message counts, each recipient’s bytes and total bytes sent by the host. |
| Simulation | Retain the island’s 10 Hz scheduler and DSB rescue’s 1 Hz world tick. Record host and client CPU, frame-time distribution, visible entities and renderer work on the same build and route. |
| Quiet world | Zero recurring simulation ticks or writes once disconnect and cleanup complete. Count the final disconnect write separately. The island host has no NPC checkpoint. |
| Active rescue persistence | At most one routine movement checkpoint per active minute. Count acknowledged actions and disconnect saves separately. Zero lost or duplicated acknowledged adoptions and scoops after reconnect or restoration. |
| Cloudflare usage | Report requests, active duration, storage operations and saved bytes by object. Identify the build, interval, host count and shared billing plan. Ten active minutes for one 128 MB object correspond to about 77 GB-s. Account-level rounding and shared allowances determine actual charges. |

Capture device, browser, quality, resolution, thermal or power state, revisions and route with every run. Identify the physical-phone, deployed sign-in and per-object analytics evidence separately. Deployments and production restarts are outside the proposal.

The billing reference distinguishes raw WebSocket message counts from billed requests and explains duration rounding. [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
