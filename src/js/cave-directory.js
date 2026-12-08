// Reviewed links to independent lands. These are navigations, never imported code or remote previews.
// Adding a row lists it in ₿IFRÖST's Map (scene-bifrost.js `navigationLands`) without consuming a physical cave or an NPC
// work site.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const FIELDS = ["id", "name", "description", "repository", "url", "status"];
  const text = (value, max) => typeof value === "string" && value.length > 0 && value.length <= max && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
  const validate = (data) => {
    if (!data || data.schema !== 1 || Object.keys(data).some(key => key !== "schema" && key !== "entries") || !Array.isArray(data.entries) || data.entries.length > 64) throw new Error("Invalid cave directory schema or capacity");
    const ids = new Set();
    for (const row of data.entries) {
      if (!row || Object.keys(row).length !== FIELDS.length || FIELDS.some(key => !Object.hasOwn(row, key))
        || !text(row.id, 48) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.id) || ids.has(row.id)
        || !text(row.name, 64) || !text(row.description, 240) || !text(row.repository, 140)
        || !/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*$/i.test(row.repository) || !["open", "unavailable", "retired"].includes(row.status)
        || !text(row.url, 2048)) throw new Error("Invalid cave directory entry");
      const url = new URL(row.url);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.port || url.href !== row.url) throw new Error("Cave destinations must be canonical HTTPS URLs without credentials or payloads");
      ids.add(row.id);
    }
    return data;
  };
  const registry = validate({ schema: 1, entries: [
    // This is the existing lab display's external link, not a newly certified third-party release.
    { id: "entropylab", name: "EntropyLab site", description: "The independent EntropyLab project site, also linked from the mainland lab display.", repository: "OogaBoogaX/entropylab", url: "https://entropylab.online/", status: "open" }
  ] });
  for (const row of registry.entries) Object.freeze(row);
  Object.freeze(registry.entries); Object.freeze(registry);

  BL.caveDirectory = Object.freeze({ registry, validate });
})();
