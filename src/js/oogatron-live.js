// Live OogaBoogaX stats from the deployed oogatron worker: one poller for the
// page life, every minute while the tab is visible. Subscribers get plain
// events: { type: "stats", stats } for every good poll (the full /v2/stats
// payload, schema 3), and { type: "contribution", delta, activity } when the
// org's commits+prs+reviews+issues+comments rose since the previous poll — the
// fireworks signal. The baseline is the first successful poll, never the baked
// snapshot: a stale bake must not fire celebration on every page load.
// Network errors are silent (counted in state); the page always keeps the
// baked board. Like the mempool feed, this stays off under nosim and can be
// disabled with oogatron=0.
//
// The director feeds stats to `contributors.applySnapshot` for the page life;
// the hub subscribes separately for its jumbotron. Exports start, subscribe,
// dispose and state.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const ENDPOINT = "https://oogatron.wickedsmartbitcoin.workers.dev/v2/stats";
  const POLL_MS = 60000;
  const subscribers = new Set();
  const state = { enabled: false, polls: 0, failures: 0, activity: -1, contributions: 0, lastAt: 0, lastError: "" };
  let timer = 0, inFlight = false, dueAt = 0, latestStats = null;

  const emit = (event) => {
    for (const fn of subscribers) fn(event);
  };

  const poll = async () => {
    if (inFlight) return;
    inFlight = true;
    dueAt = Date.now() + POLL_MS;
    try {
      const res = await fetch(ENDPOINT, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const stats = await res.json();
      if (!stats || !stats.meta || stats.meta.schema_version !== 3 || !stats.totals) {
        throw new Error("unexpected stats shape");
      }
      const t = stats.totals;
      const activity = (t.commits | 0) + (t.prs | 0) + (t.reviews | 0) + (t.issues | 0) + (t.comments | 0);
      state.polls++;
      state.lastAt = Date.now();
      state.lastError = "";
      if (state.activity >= 0 && activity > state.activity) {
        state.contributions++;
        emit({ type: "contribution", delta: activity - state.activity, activity });
      }
      state.activity = activity;
      latestStats = { type: "stats", stats };
      emit(latestStats);
    } catch (e) {
      state.failures++;
      state.lastError = e && e.message || String(e);
    } finally {
      inFlight = false;
    }
  };

  // Background tabs skip their polls; coming back polls at once when one was
  // missed, so a returning visitor sees fresh numbers (and any fireworks due).
  const tick = () => {
    if (document.hidden) return;
    poll();
  };
  const onVisibility = () => {
    if (!document.hidden && state.enabled && Date.now() >= dueAt) poll();
  };

  const start = () => {
    if (state.enabled) return;
    state.enabled = true;
    if (!document.hidden) poll();
    timer = window.setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
  };

  const subscribe = (fn) => {
    subscribers.add(fn);
    // The first poll can finish while the hub is still building. Give a late
    // subscriber that reading before it places the crew from the baked roster.
    if (latestStats) fn(latestStats);
    return () => subscribers.delete(fn);
  };

  const dispose = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
    document.removeEventListener("visibilitychange", onVisibility);
    state.enabled = false;
    subscribers.clear();
    latestStats = null;
  };

  BL.oogatronLive = { start, subscribe, dispose, state, ENDPOINT };
})();
