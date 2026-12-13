(function () {
  "use strict";

  const DATA = window.SITELINE_DEMO;
  const DAY = 86400000;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dateAt = (offset) => new Date(today.getTime() + offset * DAY);
  const fmt = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const daysBetween = (a, b) => Math.round((b - a) / DAY);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Show / hide with an exit animation. Entry animations are plain CSS (they run when an element appears).
  const reduceMotion = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isShown = (el) => !el.hidden && !el.classList.contains("leaving");
  function setShown(el, on) {
    if (on) { el.classList.remove("leaving"); el.hidden = false; return; }
    if (!isShown(el)) return;
    if (reduceMotion) { el.hidden = true; return; }
    el.classList.add("leaving");
    const done = () => { clearTimeout(t); el.removeEventListener("animationend", end); if (el.classList.contains("leaving")) { el.classList.remove("leaving"); el.hidden = true; } };
    const end = (e) => { if (e.target === el) done(); };
    const t = setTimeout(done, 400); // in case the animation doesn't run
    el.addEventListener("animationend", end);
  }

  const COLORS = {
    closure: "#d7263d", roadworks: "#f08a24", construction: "#2b6cb0",
    pending: "#8b5cf6", approved: "#15803d", refused: "#6b7280"
  };
  const LABELS = {
    closure: "Road closure", roadworks: "Roadworks", construction: "Building site",
    pending: "Planning – awaiting decision", approved: "Planning – approved", refused: "Planning – refused"
  };

  // ---------- map ----------
  const map = L.map("map", { zoomControl: false, zoomSnap: 0.5 }).setView(DATA.center, DATA.zoom);
  window.SITELINE_MAP = map; // handy for debugging in the browser console

  const baseRoadLayers = [];
  const loadState = { done: false, kb: 0, listeners: [] };
  // Real map first: OpenStreetMap tiles cover the whole country. If they can't load (e.g. inside a
  // page viewer that blocks outside images), fall back to the sketched city map.
  // Before launch, switch to a tile provider (MapTiler, Stadia, Protomaps): the public OSM tile
  // server's usage policy does not allow heavy app traffic.
  const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  const BASEMAPS = {
    // OpenStreetMap with colours toned down (CSS filter), so works stand out
    soft: { label: "Default", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", opts: { maxZoom: 19, attribution: OSM, className: "tiles-soft" } },
    standard: { label: "Detailed", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", opts: { maxZoom: 19, attribution: OSM } },
    light: { label: "Light", url: ESRI + "Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      overlay: ESRI + "Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      opts: { maxZoom: 19, maxNativeZoom: 16, className: "tiles-greens", attribution: "Basemap &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors" } },
    satellite: { label: "Satellite", url: ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}",
      opts: { maxZoom: 19, maxNativeZoom: 18, attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics" } },
    terrain: { label: "Terrain", url: "https://tile.opentopomap.org/{z}/{x}/{y}.png",
      opts: { maxZoom: 17, attribution: OSM + ', SRTM | style &copy; <a href="https://opentopomap.org">OpenTopoMap</a>' } }
  };
  let baseName = "soft";
  try { if (BASEMAPS[localStorage.getItem("siteline-basemap")]) baseName = localStorage.getItem("siteline-basemap"); } catch (e) { /* storage unavailable */ }
  let overlay = null;
  const makeBase = (name) => {
    const b = BASEMAPS[name];
    overlay = b.overlay ? L.tileLayer(b.overlay, { ...b.opts, attribution: "", pane: "overlayPane", className: "tiles-labels" }) : null;
    return L.tileLayer(b.url, b.opts);
  };
  let tiles = makeBase(baseName);
  let mapDecided = false;
  function useTiles() {
    if (mapDecided) return; mapDecided = true;
    loadState.mode = "tiles"; loadState.done = true;
    map.getContainer().classList.add("real-map");
    loadState.listeners.forEach((f) => f());
  }
  function useSketch() {
    if (mapDecided) return; mapDecided = true;
    map.removeLayer(tiles);
    if (overlay) map.removeLayer(overlay);
    loadState.mode = "sketch";
    if (DATA.schematic) { drawSchematicBasemap(DATA.basemap); loadDetail(); }
    loadState.listeners.forEach((f) => f());
  }
  tiles.on("tileload", useTiles);
  tiles.on("tileerror", useSketch);
  setTimeout(useSketch, 5000); // nothing loaded at all: treat as blocked
  tiles.addTo(map);
  if (overlay) overlay.addTo(map);

  // Detailed streets for the city, fetched in the background (e.g. while the welcome screen is up).
  // Streets are rebuilt from postcode points, so they're approximate. Live version: vector map tiles.
  function loadDetail() {
    if (!DATA.detailUrl) return;
    fetch(DATA.detailUrl).then(async (res) => {
      const reader = res.body && res.body.getReader ? res.body.getReader() : null;
      let text = "";
      if (reader) {
        const dec = new TextDecoder(); let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          got += value.length; text += dec.decode(value, { stream: true });
          loadState.kb = Math.round(got / 1024); loadState.listeners.forEach((f) => f());
        }
      } else text = await res.text();
      const parsed = JSON.parse(text);
      loadState.bbox = parsed.bbox;
      drawDetail(parsed);
      if (typeof ukReady !== "undefined" && ukReady) addDistrictLabels();
      loadState.done = true; loadState.listeners.forEach((f) => f());
    }).catch(() => { loadState.failed = true; loadState.listeners.forEach((f) => f()); });
  }

  let detailLabels = null, detailNames = [], detailRoadNames = [];
  function drawDetail(d) {
    const canvas = L.canvas({ pane: "base", padding: 0.3 });
    const opts = { renderer: canvas, interactive: false, lineCap: "round", lineJoin: "round" };
    // swap the hand-drawn roads for the traced ones; keep rivers, parks and area names
    baseRoadLayers.forEach((l) => map.removeLayer(l));
    // built-up areas: a soft patch under every postcode (each postcode is roughly 15 homes)
    d.dots.forEach((pt) => L.circle(pt, { ...opts, radius: 70, stroke: false, fillColor: "#e6e0d5", fillOpacity: 0.9 }).addTo(map));
    d.roads.forEach(([, ln]) => L.polyline(ln, { ...opts, color: "#dcc78f", weight: 7 }).addTo(map));
    d.roads.forEach(([, ln]) => L.polyline(ln, { ...opts, color: "#fff3d1", weight: 5 }).addTo(map));
    detailNames = d.labels;
    detailRoadNames = d.roads.map(([name, ln]) => [name, ...ln[Math.floor(ln.length / 2)]]);
    detailLabels = L.layerGroup().addTo(map);
    map.on("moveend zoomend", labelStreets); labelStreets();
  }
  // names: main roads from zoom 14, every street from zoom 16, only those in view
  function labelStreets() {
    if (!detailLabels) return;
    detailLabels.clearLayers();
    const z = map.getZoom(); if (z < 14) return;
    const b = map.getBounds().pad(0.05);
    const add = (name, la, ln, cls) => L.marker([la, ln], { pane: "base", interactive: false, keyboard: false,
      icon: L.divIcon({ className: "map-label " + cls, html: esc(name), iconSize: null }) }).addTo(detailLabels);
    const majors = new Set();
    detailRoadNames.forEach(([n, la, ln]) => { if (b.contains([la, ln]) && !majors.has(n)) { majors.add(n); add(n, la, ln, "road-label major"); } });
    if (z >= 15.5) {
      let k = 0;
      for (const [n, la, ln] of detailNames) if (!majors.has(n) && b.contains([la, ln]) && k++ < 150) add(n, la, ln, "road-label");
    }
  }

  // Hand-drawn simplified base map, used where map tiles can't load.
  function drawSchematicBasemap(b) {
    map.attributionControl.addAttribution("Simplified base map – not to scale");
    const base = map.createPane("base"); base.style.zIndex = 250;
    const opts = { pane: "base", interactive: false };
    b.parks.forEach((p) => L.polygon(p.ring, { ...opts, color: "#c7e6c1", weight: 1, fillColor: "#d8efd3", fillOpacity: 1 }).addTo(map));
    b.rivers.forEach((r) => L.polyline(r.line, { ...opts, color: "#a9cfee", weight: 7, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(map));
    b.roads.forEach((r) => {
      const w = r.major ? 11 : 7;
      baseRoadLayers.push(L.polyline(r.line, { ...opts, color: "#d3d7de", weight: w + 2, lineCap: "round", lineJoin: "round" }).addTo(map));
      baseRoadLayers.push(L.polyline(r.line, { ...opts, color: r.major ? "#fff3d1" : "#ffffff", weight: w, lineCap: "round", lineJoin: "round",
        dashArray: r.pedestrian ? "1 6" : null }).addTo(map));
    });
    const label = (text, at, cls) => L.marker(at, { pane: "base", interactive: false, keyboard: false,
      icon: L.divIcon({ className: "map-label " + cls, html: esc(text), iconSize: null }) }).addTo(map);
    b.roads.forEach((r) => {
      const mid = r.line[Math.floor(r.line.length / 2)];
      baseRoadLayers.push(label(r.name, mid, "road-label"));
    });
    b.rivers.forEach((r) => label(r.name, r.line[Math.floor(r.line.length / 3)], "water-label"));
    b.labels.forEach((l) => label(l.text, l.at, l.big ? "area-label big" : l.small ? "area-label small" : "area-label"));
  }

  const layers = {
    closure: L.layerGroup().addTo(map),
    roadworks: L.layerGroup().addTo(map),
    construction: L.layerGroup().addTo(map),
    planning: L.layerGroup().addTo(map)
  };

  function pinIcon(cls, glyph) {
    const n = /big/.test(cls) ? 32 : 24;
    return L.divIcon({
      className: "", iconSize: [n, n], iconAnchor: [n / 2, n / 2],
      html: `<div class="pin ${cls}">${glyph}</div>`
    });
  }

  let selected = null;
  const items = new Map(); // id -> item, everything loaded so far
  const allItems = () => [...items.values()];
  const worksRenderer = L.canvas({ padding: 0.3, tolerance: 6 });

  // Turn an item into map shapes. Lines: wide invisible line underneath makes thin lines easy to tap.
  function addItem(item) {
    if (items.has(item.id)) return;
    items.set(item.id, item);
    let layer;
    const color = COLORS[item.type];
    if (item.line) {
      const base = { color, weight: item.type === "closure" ? 7 : 6, opacity: 0.9, lineCap: "round", renderer: worksRenderer };
      const style = item.type === "roadworks" ? { ...base, dashArray: "2 10" } : base;
      const hit = L.polyline(item.line, { color, weight: 24, opacity: 0, renderer: worksRenderer });
      // white casing underneath so lines stand out on any map style
      const casing = L.polyline(item.line, { color: "#fff", weight: base.weight + 4, opacity: 0.85, lineCap: "round", renderer: worksRenderer });
      const line = L.polyline(item.line, style);
      layer = L.featureGroup([hit, casing, line]);
      layer.bindTooltip(() => `${daysLeftText(item)} · ${esc(item.why)}`, { sticky: true, className: "line-tip" });
      item._highlight = (on) => { line.setStyle({ weight: on ? base.weight + 4 : base.weight }); casing.setStyle({ weight: (on ? base.weight + 4 : base.weight) + 4 }); };
    } else if (item.type === "closure" || item.type === "roadworks") {
      // works recorded as a single point
      const dot = L.circleMarker(item.point, { renderer: worksRenderer, radius: 6, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1 });
      layer = L.featureGroup([L.circleMarker(item.point, { renderer: worksRenderer, radius: 13, opacity: 0, fillOpacity: 0 }), dot]);
      layer.bindTooltip(() => `${daysLeftText(item)} · ${esc(item.why)}`, { className: "line-tip" });
      item._highlight = (on) => dot.setRadius(on ? 9 : 6);
    } else {
      const cls = item.type === "planning" ? item.status : "construction";
      const glyph = item.type === "construction" ? "⚒" : item.status === "approved" ? "✓" : item.status === "refused" ? "✕" : "?";
      layer = L.marker(item.point, { icon: pinIcon(cls + (item.big ? " big" : ""), glyph), title: item.title, keyboard: true, riseOnHover: true });
      item._highlight = (on) => { const el = layer.getElement(); if (el) el.classList.toggle("sel", on); if (on) layer.setZIndexOffset(1000); else layer.setZIndexOffset(0); };
    }
    layer.on("click", (e) => { L.DomEvent.stopPropagation(e); open(item); });
    item._layer = layer.addTo(layers[item.type]);
    scheduleClusters();
  }

  // ---------- real data sources ----------
  const dayOf = (iso) => { if (!iso) return null; const d = new Date(iso.slice(0, 10) + "T00:00:00"); return isNaN(d) ? null : d; };
  const offset = (iso) => { const d = dayOf(iso); return d ? daysBetween(today, d) : null; };
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : "");
  const CATEGORY = {
    major: "Major works (more than 10 days, or needs a road closure or traffic lights)",
    standard: "Standard works (4–10 days)", minor: "Minor works (up to 3 days)",
    "immediate - urgent": "Urgent works", "immediate - emergency": "Emergency works", hs2_highway: "HS2 works"
  };

  // 1) Roadworks, closures and building activity (scaffolding, hoardings, cranes):
  //    DfT Street Manager open data, pre-processed into tiles by scripts/build_roadworks.py.
  const RW = window.SITELINE_RW_INDEX || null;
  const rwLoaded = new Map(); // tile key -> Promise
  window.SITELINE_RW_TILE = (key, list) => {
    list.forEach((r) => addItem(fromStreetManager(r)));
    const done = rwLoaded.get(key); if (done && done.resolve) done.resolve(list.length);
  };
  function fromStreetManager(r) {
    const place = [r.street, r.town].filter(Boolean).join(", ");
    const g = r.g.length > 1 ? { line: r.g } : { point: r.g[0] };
    const base = { id: r.id, type: r.k, ref: r.ref, startOffset: offset(r.start), endOffset: offset(r.end), real: true, ...g };
    if (r.k === "construction") {
      return { ...base, title: r.act + " · " + place, why: r.act + (r.desc ? " – " + r.desc : ""),
        plain: `A licence from ${r.auth || "the council"} for ${lower(r.act)} on ${r.street || "this street"}` +
          `${r.loc ? " (" + r.loc.toLowerCase() + ")" : ""}. Usually part of building or repair work on the property next to it.`,
        stage: r.act, who: null, hours: null, licence: r.ref, auth: r.auth, tm: r.tm };
    }
    const cat = CATEGORY[(r.cat || "").toLowerCase()] || r.cat;
    return { ...base, title: place || "Roadworks", why: r.act || "Street works",
      plain: `${r.who || "A utility or the council"} has a permit for ${lower(r.act || "works")} on ${r.street || "this street"}` +
        `${r.loc ? " (" + r.loc.toLowerCase() + ")" : ""}. ` +
        (r.status === "in_progress" ? "Work has started." : r.start <= todayIso ? "It was due to start on " + fmt(dayOf(r.start)) + "." : "Work is planned."),
      who: r.who, tm: r.tm, cat, auth: r.auth, status: r.status };
  }
  const tileKey = (la, ln) => Math.floor(la / RW.tile[0]) + "_" + Math.floor(ln / RW.tile[1]);
  function rwTilesFor(b) {
    if (!RW) return [];
    const out = [];
    for (let la = Math.floor(b.getSouth() / RW.tile[0]); la <= Math.floor(b.getNorth() / RW.tile[0]); la++)
      for (let ln = Math.floor(b.getWest() / RW.tile[1]); ln <= Math.floor(b.getEast() / RW.tile[1]); ln++)
        if (RW.tiles[la + "_" + ln]) out.push(la + "_" + ln);
    return out;
  }
  function loadRoadworks(b) {
    if (!RW) return Promise.reject(new Error("no roadworks index"));
    if (!rwTilesFor(b).length) return Promise.resolve("nocover");
    return Promise.all(rwTilesFor(b).map((key) => {
      if (rwLoaded.has(key)) return rwLoaded.get(key);
      let resolve, reject;
      const pr = new Promise((res, rej) => { resolve = res; reject = rej; });
      pr.resolve = resolve; rwLoaded.set(key, pr);
      const sc = document.createElement("script");
      sc.src = "data/rw/" + key + ".js"; sc.async = true;
      sc.onerror = () => { rwLoaded.delete(key); reject(new Error("tile " + key)); };
      document.body.appendChild(sc);
      return pr;
    }));
  }
  const rwNeeds = (b) => rwTilesFor(b).some((k) => !rwLoaded.has(k));

  // 2) Planning applications: PlanIt (planit.org.uk), which collects every council's planning
  //    portal across the UK. Called live from the browser for the area on screen.
  const PLANIT = "https://www.planit.org.uk/api/applics/json";
  const planFetched = []; // bounds already fetched
  const PLAN_STATE = { Undecided: "pending", Referred: "pending", Unresolved: "pending", Permitted: "approved", Conditions: "approved", Rejected: "refused" };
  function fromPlanIt(a) {
    const o = a.other_fields || {};
    const status = PLAN_STATE[a.app_state];
    const c = a.location && a.location.coordinates;
    if (!status || !c) return null;
    const addr = (a.address || "").replace(/\s+/g, " ").trim();
    const short = addr.replace(new RegExp("\\s*,?\\s*" + (a.postcode || "@@") + "\\s*$"), "").replace(new RegExp(",?\\s*(" + (a.area_name || "@@") + "|England)\\s*$", "i"), "");
    const received = o.date_received || a.start_date;
    const decided = a.decided_date || o.decision_date;
    const expires = o.permission_expires_date || (decided ? new Date(dayOf(decided).getTime() + 3 * 365 * DAY).toISOString() : null);
    return {
      id: "pl-" + a.name, type: "planning", status, real: true, point: [c[1], c[0]],
      title: short || a.uid, ref: a.uid, why: o.application_type || a.app_type || "Planning application",
      plain: a.description || "", council: a.area_name, ward: o.ward_name, decision: o.decision,
      receivedOffset: offset(received), commentsCloseOffset: offset(o.comment_date || o.consultation_end_date || o.site_notice_end_date),
      decisionOffset: offset(o.target_decision_date), decidedOffset: offset(decided), expiresOffset: offset(expires),
      big: a.app_size === "Large" || a.app_size === "Medium", dwellings: o.n_dwellings,
      url: a.url, docsUrl: o.docs_url, commentUrl: o.comment_url, planitUrl: a.link
    };
  }
  const planCovered = (b) => planFetched.some((f) => f.contains(b));
  // big areas would return thousands of applications: only fetch for a town-sized view
  const planAllowed = (b) => b.getNorth() - b.getSouth() < 0.2 && b.getEast() - b.getWest() < 0.4;
  // One request at a time, snapped to a grid so nearby views reuse results. On failure: one quick retry,
  // then a short pause before trying again automatically (PlanIt is a free service with rate limits).
  let planQueue = Promise.resolve(), planPauseUntil = 0;
  const snap = (n, step, up) => (up ? Math.ceil(n / step) : Math.floor(n / step)) * step;
  function fetchPlanIt(bbox) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 25000);
    return fetch(`${PLANIT}?bbox=${bbox}&recent=90&pg_sz=500&compress=on`, { signal: ctl.signal, cache: "default" })
      .then((r) => {
        clearTimeout(timer);
        if (!r.ok) { const e = new Error("PlanIt " + r.status); e.reason = r.status === 429 || r.status >= 500 ? "busy" : "error"; throw e; }
        return r.json();
      }, (err) => { clearTimeout(timer); const e = new Error(String(err)); e.reason = err.name === "AbortError" ? "slow" : "offline"; throw e; });
  }
  function loadPlanning(b) {
    const run = () => {
      if (planCovered(b)) return Promise.resolve();
      const p = b.pad(0.25);
      const q = L.latLngBounds([snap(p.getSouth(), 0.02), snap(p.getWest(), 0.03)], [snap(p.getNorth(), 0.02, true), snap(p.getEast(), 0.03, true)]);
      const bbox = [q.getWest(), q.getSouth(), q.getEast(), q.getNorth()].map((n) => n.toFixed(3)).join(",");
      return fetchPlanIt(bbox)
        .catch((e) => (e.reason === "slow" ? Promise.reject(e) : new Promise((res) => setTimeout(res, 1500)).then(() => fetchPlanIt(bbox))))
        .then((d) => {
          (d.records || []).forEach((a) => { const it = fromPlanIt(a); if (it) addItem(it); });
          planFetched.push(q);
          planPauseUntil = 0;
        }, (e) => { planPauseUntil = Date.now() + 20000; throw e; });
    };
    const next = planQueue.then(run, run);
    planQueue = next.catch(() => {});
    return next;
  }

  // street names only when zoomed in, so labels don't pile up
  const zoomClass = () => {
    const el = map.getContainer();
    el.classList.toggle("z-roads", map.getZoom() >= 15);
    el.classList.toggle("z-areas", map.getZoom() >= 13.5);
    el.classList.toggle("z-close", map.getZoom() >= 15.5);
  };
  map.on("zoomend", zoomClass); zoomClass();

  // ---------- clustering ----------
  // Zoomed out, works are grouped into count bubbles so the map stays readable and fast:
  //  - below zoom 10: bubbles for the whole of England from the roadworks summary (RW.sum), plus planning already loaded
  //  - zoom 10 to 13: bubbles built from everything loaded for the area
  //  - zoom 13 and closer: every line and pin
  const CLUSTER_BELOW = 14, SUMMARY_BELOW = 10, CELL_PX = 100;
  const clusterLayer = L.layerGroup().addTo(map);
  const TYPE_ORDER = ["closure", "roadworks", "construction", "planning"];
  const PLURAL = { closure: ["road closure", "road closures"], roadworks: ["roadworks", "roadworks"],
    construction: ["building site", "building sites"], planning: ["planning application", "planning applications"] };
  let clusterFrame = null, prevCells = new Set();
  function scheduleClusters() {
    if (clusterFrame) return;
    clusterFrame = requestAnimationFrame(() => { clusterFrame = null; drawClusters(); });
  }
  const short = (n) => (n >= 10000 ? Math.round(n / 1000) + "k" : n >= 1000 ? (n / 1000).toFixed(1).replace(".0", "") + "k" : String(n));

  function drawClusters() {
    if (typeof shown === "undefined") return; // still starting up
    const z = map.getZoom();
    const clustered = z < CLUSTER_BELOW;
    // individual items: only when zoomed in, and only the switched-on types
    Object.entries(layers).forEach(([k, g]) => {
      const want = !clustered && shown.has(k);
      if (want && !map.hasLayer(g)) g.addTo(map);
      if (!want && map.hasLayer(g)) map.removeLayer(g);
    });
    clusterLayer.clearLayers();
    if (!clustered) { prevCells = new Set(); return; }

    const view = map.getBounds().pad(0.3);
    const cells = new Map();
    const add = (la, ln, counts) => {
      if (!view.contains([la, ln])) return;
      const p = map.project([la, ln], z);
      const key = Math.floor(p.x / CELL_PX) + "," + Math.floor(p.y / CELL_PX);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { la: 0, ln: 0, n: 0, t: {}, b: L.latLngBounds([]) }));
      TYPE_ORDER.forEach((k, i) => { const v = counts[i]; if (v && shown.has(k)) { c.t[k] = (c.t[k] || 0) + v; c.n += v; c.la += la * v; c.ln += ln * v; } });
      c.b.extend([la, ln]);
    };
    const useSummary = z < SUMMARY_BELOW && RW && RW.sum;
    if (useSummary) RW.sum.forEach(([la, ln, cl, rw, bs]) => add(la, ln, [cl, rw, bs, 0]));
    items.forEach((i) => {
      if (useSummary && i.type !== "planning") return;
      const c = centreOf(i);
      add(c.lat, c.lng, TYPE_ORDER.map((k) => (k === i.type ? 1 : 0)));
    });

    const keyOf = new Map([...cells].map(([k, c]) => [c, k]));
    const nowCells = new Set();
    cells.forEach((c) => {
      if (!c.n) return;
      const ck = z + ":" + keyOf.get(c); nowCells.add(ck);
      const at = [c.la / c.n, c.ln / c.n];
      // ring split by type, so you can see at a glance whether it's mostly closures, roadworks, etc.
      let acc = 0;
      const stops = TYPE_ORDER.filter((k) => c.t[k]).map((k) => {
        const col = COLORS[k === "planning" ? "pending" : k], from = acc; acc += (c.t[k] / c.n) * 360;
        return `${col} ${from}deg ${acc}deg`;
      }).join(",");
      const size = Math.round(34 + Math.min(26, Math.log10(c.n) * 10));
      const label = TYPE_ORDER.filter((k) => c.t[k]).map((k) => `${c.t[k]} ${PLURAL[k][c.t[k] === 1 ? 0 : 1]}`).join(" · ");
      const m = L.marker(at, {
        icon: L.divIcon({ className: "", iconSize: [size, size], iconAnchor: [size / 2, size / 2],
          html: `<div class="cluster${prevCells.has(ck) ? "" : " fresh"}" style="width:${size}px;height:${size}px;background:conic-gradient(${stops})"><span>${short(c.n)}</span></div>` }),
        title: label, keyboard: true, riseOnHover: true
      });
      m.bindTooltip(label + (c.t.planning === undefined && z < 12.5 ? "<br><small>Zoom in to see planning applications</small>" : ""), { direction: "top", offset: [0, -size / 2], className: "line-tip" });
      m.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        // zoom into the group; small groups go straight to street level
        const target = c.n <= 6 && c.b.isValid() ? Math.max(CLUSTER_BELOW, z + 2) : Math.min(z + 2, CLUSTER_BELOW);
        if (c.b.isValid() && c.b.getNorthEast().distanceTo(c.b.getSouthWest()) > 50 && target < CLUSTER_BELOW)
          map.flyToBounds(c.b, { maxZoom: target, padding: [60, 60], duration: 0.6 });
        else map.flyTo(at, target, { duration: 0.6 });
      });
      m.addTo(clusterLayer);
    });
    prevCells = nowCells;
  }
  map.on("zoomend moveend", scheduleClusters);

  // ---------- key / filters (collapsible, top right) ----------
  // counts in the filter panel are for the area on screen
  function countInView() {
    const b = map.getBounds(), c = {};
    items.forEach((i) => { if (b.contains(centreOf(i))) c[i.type] = (c[i.type] || 0) + 1; });
    KEY_ROWS.forEach((r) => { const el = fPanel.querySelector(`input[data-layer="${r.layer}"] ~ .key-count`); if (el) el.textContent = c[r.layer] || 0; });
  }
  const KEY_ROWS = [
    { layer: "closure", label: "Road closures", short: "Closures", sw: "sw-closure" },
    { layer: "roadworks", label: "Roadworks", short: "Roadworks", sw: "sw-roadworks" },
    { layer: "construction", label: "Building sites", short: "Building", sw: "sw-construction" },
    { layer: "planning", label: "Planning applications", short: "Planning", sw: "sw-planning" }
  ];
  const shown = new Set(KEY_ROWS.map((r) => r.layer));

  // Key: one slim strip under the search bar, listing only what's switched on.
  // Filter: icon button inside the search bar.
  L.control.zoom({ position: "topright" }).addTo(map);

  // ---------- map style (layers button) ----------
  const lBtn = document.getElementById("layers-btn"), lPanel = document.getElementById("layers-panel");
  lPanel.innerHTML = `<p class="key-head">Map style</p><div class="style-grid">${Object.entries(BASEMAPS).map(([k, b]) => `
    <button type="button" class="style-opt" data-base="${k}" aria-pressed="${k === baseName}">
      <i class="style-sw sw-${k}"></i><span>${b.label}</span></button>`).join("")}</div>`;
  function setBase(name) {
    if (loadState.mode === "sketch") return toast("Map styles need an internet connection to the map servers.");
    if (name === baseName) return;
    map.removeLayer(tiles);
    if (overlay) map.removeLayer(overlay);
    tiles = makeBase(name).addTo(map);
    if (overlay) overlay.addTo(map);
    baseName = name;
    try { localStorage.setItem("siteline-basemap", name); } catch (e) { /* storage unavailable */ }
    map.getContainer().classList.toggle("sat", name === "satellite");
    lPanel.querySelectorAll(".style-opt").forEach((b) => b.setAttribute("aria-pressed", b.dataset.base === name));
  }
  map.getContainer().classList.toggle("sat", baseName === "satellite");
  const setLayersOpen = (on) => { setShown(lPanel, on); lBtn.setAttribute("aria-expanded", on); };
  lBtn.addEventListener("click", (e) => { e.stopPropagation(); setLayersOpen(!isShown(lPanel)); });
  lPanel.addEventListener("click", (e) => { e.stopPropagation(); const b = e.target.closest("[data-base]"); if (b) { setBase(b.dataset.base); setLayersOpen(false); } });
  document.addEventListener("click", () => setLayersOpen(false));
  map.on("click", () => setLayersOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isShown(lPanel)) { setLayersOpen(false); lBtn.focus(); } });
  const keyStrip = document.getElementById("keystrip");
  const fBtn = document.getElementById("filter-btn");
  const fPanel = document.getElementById("filter-panel");
  fPanel.innerHTML = `
    <p class="key-head">Show on map</p>
    ${KEY_ROWS.map((r) => `
      <label class="key-row">
        <input type="checkbox" data-layer="${r.layer}" checked>
        <i class="sw ${r.sw}"></i>
        <span class="key-label">${r.label}</span>
        <b class="key-count">0</b>
      </label>`).join("")}
    <p class="key-sub">Planning pins:
      <span><i class="dot" style="background:${COLORS.pending}"></i>awaiting decision</span>
      <span><i class="dot" style="background:${COLORS.approved}"></i>approved</span>
      <span><i class="dot" style="background:${COLORS.refused}"></i>refused</span></p>
    <button class="key-all" type="button">Show everything</button>`;

  function renderKey() {
    const rows = KEY_ROWS.filter((r) => shown.has(r.layer));
    keyStrip.innerHTML = rows.length
      ? rows.map((r) => `<li><i class="sw ${r.sw}"></i>${r.short}</li>`).join("")
      : `<li class="none">Nothing shown – use the filter</li>`;
    const hidden = KEY_ROWS.length - shown.size;
    fBtn.querySelector(".f-badge").textContent = hidden ? shown.size : "";
    fBtn.classList.toggle("filtered", hidden > 0);
    fBtn.setAttribute("aria-label", hidden ? `Filter: ${shown.size} of ${KEY_ROWS.length} shown` : "Filter what's shown");
  }
  function setFilterOpen(open) {
    setShown(fPanel, open);
    fBtn.setAttribute("aria-expanded", open);
    if (open) setShown(document.getElementById("results"), false);
  }
  function setLayer(layer, on) {
    on ? shown.add(layer) : shown.delete(layer);
    drawClusters();
    fPanel.querySelector(`input[data-layer="${layer}"]`).checked = on;
    renderKey();
  }

  fBtn.addEventListener("click", (e) => { e.stopPropagation(); setFilterOpen(!isShown(fPanel)); });
  keyStrip.addEventListener("click", (e) => { e.stopPropagation(); setFilterOpen(true); });
  fPanel.addEventListener("click", (e) => e.stopPropagation());
  fPanel.addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-layer]");
    if (cb) setLayer(cb.dataset.layer, cb.checked);
  });
  fPanel.querySelector(".key-all").addEventListener("click", () => KEY_ROWS.forEach((r) => setLayer(r.layer, true)));
  map.on("click", () => setFilterOpen(false));
  document.addEventListener("click", () => setFilterOpen(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isShown(fPanel)) { setFilterOpen(false); fBtn.focus(); } });
  renderKey();
  drawClusters();

  // ---------- loading: fetching each data source for the area on screen ----------
  const SOURCES = [
    { id: "planning", types: ["planning"], label: "Planning applications", from: "Council planning portals, via PlanIt",
      load: (b) => (planAllowed(b) ? loadPlanning(b) : Promise.resolve("zoom")), needs: (b) => planAllowed(b) && !planCovered(b) && Date.now() > planPauseUntil },
    { id: "roads", types: ["closure", "roadworks"], label: "Roadworks & road closures", from: "DfT Street Manager permits (England)",
      load: loadRoadworks, needs: rwNeeds },
    { id: "sites", types: ["construction"], label: "Building work", from: "Scaffolding, hoarding & crane licences (Street Manager)",
      load: loadRoadworks, needs: rwNeeds }
  ];
  const loader = document.getElementById("loader");
  loader.innerHTML = `
    <div class="ld-head"><span class="spinner" aria-hidden="true"></span><span class="ld-title">Searching for works in this area</span></div>
    <ul class="ld-list">${SOURCES.map((src) => `
      <li data-src="${src.id}"><span class="ld-state"><span class="spinner small" aria-hidden="true"></span></span>
        <span class="ld-text"><b>${src.label}</b><small>${src.from}</small></span><span class="ld-count"></span></li>`).join("")}
    </ul>`;
  let checkToken = 0;
  const failed = {};

  // area: L.LatLngBounds, { at, radius }, or a function returning one of those (measured when each source finishes).
  // Resolves with the number of items found in the area, or null if a newer check took over.
  function runCheck(area, title) {
    const token = ++checkToken;
    const get = () => (typeof area === "function" ? area() : area);
    const boundsOf = (a) => (a.at ? a.at.toBounds(a.radius * 2) : a);
    const inArea = (i) => { const a = get(); return a.at ? centreOf(i).distanceTo(a.at) <= a.radius : a.contains(centreOf(i)); };
    loader.querySelector(".ld-title").textContent = title || "Searching for works in this area";
    loader.querySelector(".ld-head .spinner").hidden = false;
    loader.classList.remove("done");
    loader.querySelectorAll("li").forEach((li) => {
      li.classList.remove("ok", "bad");
      li.querySelector(".ld-state").innerHTML = '<span class="spinner small" aria-hidden="true"></span>';
      li.querySelector(".ld-count").textContent = "";
    });
    setShown(loader, true);
    const b = boundsOf(get());
    return Promise.all(SOURCES.map((src) => src.load(b).then((r) => r, (err) => { console.warn(src.id, err); src.why = err.reason; return "fail"; }).then((r) => {
      if (token !== checkToken) return 0;
      const li = loader.querySelector(`li[data-src="${src.id}"]`);
      const n = r === "fail" || r === "zoom" || r === "nocover" ? 0 : allItems().filter((i) => src.types.includes(i.type) && inArea(i)).length;
      failed[src.id] = r === "fail";
      li.classList.add(r === "fail" ? "bad" : "ok");
      li.querySelector(".ld-state").textContent = r === "fail" ? "!" : "✓";
      const why = { busy: "busy, try again", slow: "too slow, try again", offline: "couldn't connect" }[src.why] || "couldn't connect";
      li.querySelector(".ld-count").innerHTML = r === "fail" ? `${why} <button type="button" class="ld-retry">Retry</button>` : esc(r === "zoom" ? "zoom in to see" : r === "nocover" ? "England only" : n ? n + " found" : "none here");
      return n;
    }))).then((ns) => {
      if (token !== checkToken) return null;
      const total = ns.reduce((x, y) => x + y, 0);
      countInView();
      loader.classList.add("done");
      loader.querySelector(".ld-head .spinner").hidden = true;
      const anyFail = SOURCES.some((src) => failed[src.id]);
      loader.querySelector(".ld-title").textContent = (anyFail ? "Some sources couldn't be reached" : "✓ Up to date") + (total ? ` · ${total} found` : "");
      setTimeout(() => { if (token === checkToken && !loader.matches(":hover")) setShown(loader, false); }, anyFail ? 9000 : 1600);
      return total;
    });
  }

  loader.addEventListener("click", (e) => {
    if (!e.target.closest(".ld-retry")) return;
    e.stopPropagation();
    planPauseUntil = 0;
    runCheck(() => map.getBounds(), "Trying again");
  });

  // Load more as the map moves. Only shows the loader when something new has to be fetched.
  let busySearch = false, moveTimer = null;
  map.on("moveend", () => {
    countInView();
    if (busySearch) return;
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      const b = map.getBounds();
      if (map.getZoom() < 10) return;
      if (SOURCES.some((src) => src.needs(b))) runCheck(() => map.getBounds());
    }, 500);
  });
  // first load: starts straight away, behind the welcome screen
  runCheck(() => map.getBounds());

  // ---------- detail panel ----------
  const panel = document.getElementById("panel");
  const body = document.getElementById("panel-body");

  function daysLeftText(item) {
    if (item.startOffset > 0) return `Starts in ${item.startOffset} day${item.startOffset === 1 ? "" : "s"}`;
    const left = item.endOffset;
    if (left <= 0) return "Due to finish today";
    return `${left} day${left === 1 ? "" : "s"} left`;
  }

  function progressBlock(item, color) {
    const start = dateAt(item.startOffset), end = dateAt(item.endOffset);
    if (item.startOffset > 0) {
      const n = item.startOffset;
      return `
      <div class="countdown" style="--c:${color}"><span class="big">${n}</span><span class="unit">${n === 1 ? "day" : "days"} until it starts</span></div>
      <div class="bar-labels"><span>Starts ${fmt(start)}</span><span>ends ${fmt(end)} (${Math.max(1, daysBetween(start, end))} days)</span></div>`;
    }
    const total = Math.max(1, daysBetween(start, end));
    const done = Math.min(total, Math.max(0, daysBetween(start, today)));
    const pct = Math.round((done / total) * 100);
    const left = daysBetween(today, end);
    const big = left > 90 ? `${Math.round(left / 30.4)}` : `${Math.max(0, left)}`;
    const unit = left > 90 ? "months left (approx.)" : left === 1 ? "day left" : "days left";
    return `
      <div class="countdown" style="--c:${color}"><span class="big">${big}</span><span class="unit">${unit}</span></div>
      <div class="bar" style="--c:${color}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <div class="bar-labels"><span>Started ${fmt(start)}</span><span>${pct}% · ends ${fmt(end)}</span></div>`;
  }

  // "More info" links: the item's own official records first, then general pages for this kind of item
  function moreInfo(item) {
    const kind = item.type === "closure" ? "roadworks" : item.type;
    const own = [];
    if (item.url) own.push({ label: "Application on the council website", url: item.url, note: (item.council || "Council") + " planning record " + item.ref });
    if (item.docsUrl) own.push({ label: "Plans and documents", url: item.docsUrl, note: "Drawings, forms and reports submitted with it" });
    if (item.planitUrl) own.push({ label: "PlanIt record", url: item.planitUrl, note: "Summary and history from planit.org.uk" });
    if (item.line || item.point) {
      const c = centreOf(item);
      if (item.type !== "planning") own.push({ label: "See it on OpenStreetMap", url: `https://www.openstreetmap.org/?mlat=${c.lat.toFixed(5)}&mlon=${c.lng.toFixed(5)}#map=18/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}`, note: "Exact location" });
    }
    const links = [...own, ...((DATA.links || {})[kind] || [])];
    if (!links.length) return "";
    return `
      <section class="more">
        <h3>More info</h3>
        <ul>${links.map((l) => `
          <li><a href="${esc(l.url)}" target="_blank" rel="noopener">
            <span class="more-label">${esc(l.label)} <span aria-hidden="true">↗</span></span>
            <span class="more-note">${esc(l.note)}</span></a></li>`).join("")}
        </ul>
        <p class="more-demo">${item.type === "planning" ? "Source: the council's planning portal, collected by PlanIt (planit.org.uk)."
          : "Source: DfT Street Manager open data (Open Government Licence). Prototype copy, last updated " + esc((RW && RW.generated) || "") + "; works may have changed since."}</p>
      </section>`;
  }

  const fact = (k, v) => (v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : "");

  function render(item) {
    if (item.type === "closure" || item.type === "roadworks") {
      const c = COLORS[item.type];
      return `
        <div class="kind" style="--c:${c}">${LABELS[item.type]}</div>
        <h2>${esc(item.title)}</h2>
        <p class="why">Why: ${esc(item.why)}</p>
        ${progressBlock(item, c)}
        <p class="plain">${esc(item.plain)}</p>
        <dl class="facts">
          ${fact("Carried out by", item.who)}
          ${fact("Traffic control", item.tm && item.tm.charAt(0).toUpperCase() + item.tm.slice(1))}
          ${fact("Type of works", item.cat)}
          ${fact("Highway authority", item.auth)}
          ${fact("Permit number", item.ref)}
        </dl>
        ${moreInfo(item)}`;
    }

    if (item.type === "construction") {
      const c = COLORS.construction;
      return `
        <div class="kind" style="--c:${c}">${LABELS.construction}</div>
        <h2>${esc(item.title)}</h2>
        <p class="why">${esc(item.why)}</p>
        ${progressBlock(item, c)}
        <p class="plain">${esc(item.plain)}</p>
        <dl class="facts">
          ${fact("What's there", item.stage)}
          ${fact("Licensed by", item.auth)}
          ${fact("Traffic control", item.tm)}
          ${fact("Licence number", item.licence)}
        </dl>
        <div class="note">Dates are the licence dates. The building work itself may run longer.</div>
        ${moreInfo(item)}`;
    }

    // planning
    const c = COLORS[item.status];
    const d = (o) => (o === null || o === undefined ? null : fmt(dateAt(o)));
    let timeline = "";
    if (item.status === "pending") {
      const closes = item.commentsCloseOffset;
      const open = closes !== null && closes >= 0;
      const due = item.decisionOffset;
      timeline = `
        ${open ? `<div class="countdown" style="--c:${c}"><span class="big">${closes}</span><span class="unit">${closes === 1 ? "day" : "days"} left to comment</span></div>`
          : due !== null && due >= 0 ? `<div class="countdown" style="--c:${c}"><span class="big">${due}</span><span class="unit">days until decision due</span></div>` : ""}
        <dl class="facts" style="margin-bottom:14px">
          ${fact("Received", d(item.receivedOffset))}
          ${fact(open ? "Comments close" : "Comments closed", d(closes))}
          ${fact(due !== null && due < 0 ? "Decision was due" : "Decision due", d(due))}
        </dl>`;
    } else if (item.status === "approved") {
      timeline = `
        <dl class="facts" style="margin-bottom:14px">
          ${fact("Approved", d(item.decidedOffset))}
          ${fact("Must start by", d(item.expiresOffset))}
        </dl>`;
    } else {
      timeline = `<dl class="facts" style="margin-bottom:14px">${fact("Refused", d(item.decidedOffset))}</dl>`;
    }
    return `
      <div class="kind" style="--c:${c}">${LABELS[item.status]}</div>
      <h2>${esc(item.title)}</h2>
      <p class="why">${esc(item.why)} · ${esc(item.ref)}</p>
      ${timeline}
      <p class="plain">${esc(item.plain)}</p>
      <dl class="facts">
        ${fact("Council", item.council)}
        ${fact("Ward", item.ward)}
        ${fact("Homes", item.dwellings ? String(item.dwellings) : null)}
        ${fact("Decision", item.status !== "pending" ? item.decision : null)}
      </dl>
      ${item.status === "pending" && item.commentUrl ? `<a class="cta" href="${esc(item.commentUrl)}" target="_blank" rel="noopener">Comment on the council website ↗</a>` : ""}
      ${moreInfo(item)}`;
  }

  function open(item) {
    if (selected) selected._highlight(false);
    selected = item;
    item._highlight(true);
    body.innerHTML = render(item);
    if (isShown(panel)) { body.classList.remove("swap"); void body.offsetWidth; body.classList.add("swap"); } // new content: quick cross-fade
    setShown(panel, true);
    document.body.classList.add("panel-open");
    map.invalidateSize();
    // on phones the bottom sheet covers the lower part of the map: move the item into the visible top part
    if (window.innerWidth <= 700) {
      const ll = item.point ? L.latLng(item.point) : L.polyline(item.line).getBounds().getCenter();
      const pt = map.latLngToContainerPoint(ll);
      const target = L.point(map.getSize().x / 2, map.getSize().y * 0.2);
      map.panBy(pt.subtract(target), { animate: true });
    }
  }

  function close() {
    if (selected) selected._highlight(false);
    selected = null;
    setShown(panel, false);
    document.body.classList.remove("panel-open");
    map.invalidateSize();
  }

  document.getElementById("panel-close").addEventListener("click", close);
  map.on("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  function toast(msg, ms) {
    const t = document.getElementById("toast");
    t.textContent = msg; setShown(t, true);
    clearTimeout(toast.timer); toast.timer = setTimeout(() => setShown(t, false), ms || 4000);
  }

  // ---------- near me ----------
  document.getElementById("locate").addEventListener("click", () => {
    if (!navigator.geolocation) return toast("Location isn't available in this browser.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const ll = [pos.coords.latitude, pos.coords.longitude];
        map.setView(ll, 15);
        L.circle(ll, { radius: 500, color: "#1a1d23", weight: 1, fillOpacity: 0.05 }).addTo(map);
      },
      () => toast("Location isn't available here. Allow location access, or open the app outside this viewer.")
    );
  });

  // ---------- welcome card + guided tour ----------
  const intro = document.getElementById("intro");
  const introLoad = document.getElementById("intro-load");
  const showLoad = () => {
    introLoad.textContent = loadState.mode === "tiles" ? "✓ Map of the whole UK ready"
      : loadState.failed ? "Couldn't load the detailed map – the simple one is shown instead."
      : loadState.done ? "✓ " + DATA.city + " map ready"
      : !loadState.mode ? "Loading the map…"
      : "Loading the " + DATA.city + " map in the background… " + (loadState.kb ? loadState.kb + " KB" : "");
    introLoad.classList.toggle("ready", !!loadState.done);
  };
  loadState.listeners.push(showLoad); showLoad();
  const markSeen = () => { try { localStorage.setItem("siteline-intro-seen", "1"); } catch (e) { /* storage unavailable */ } };
  function openIntro() {
    close(); setFilterOpen(false); setLayersOpen(false); setShown(results, false);
    setShown(intro, true);
    setTimeout(() => intro.querySelector(".intro-next").focus(), 50);
  }
  function closeIntro() { setShown(intro, false); markSeen(); }
  intro.addEventListener("click", (e) => {
    const a = e.target.closest("[data-intro]");
    if (a && a.dataset.intro === "skip") return closeIntro();
    if (a && a.dataset.intro === "next") { closeIntro(); return setTimeout(startTour, 180); }
    if (e.target === intro) closeIntro();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isShown(intro)) closeIntro(); });
  document.getElementById("help").addEventListener("click", openIntro);

  // The tour blurs and dims the app, cuts a glowing window around one control at a time,
  // and explains it in a glass card. It ends on where the data comes from.
  const visible = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width && r.height && getComputedStyle(el).visibility !== "hidden" ? el : null; };
  const onScreenPin = () => {
    const W = innerWidth, H = innerHeight;
    let best = null, bestD = 1e9;
    document.querySelectorAll("#map .pin, #map .cluster").forEach((el) => {
      const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (x < 60 || x > W - 60 || y < 170 || y > H - 120) return;
      const d = Math.hypot(x - W * 0.6, y - H * 0.5);
      if (d < bestD) { bestD = d; best = el; }
    });
    return best;
  };
  const months = (RW && RW.months || []).map((m) => new Date(m + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }));
  const rwWhen = months.length ? months[0] + (months.length > 1 ? " to " + months[months.length - 1] : "") : "recent months";
  const TOUR = [
    { target: () => visible(keyStrip), title: "Reading the map", html: `
        <ul class="intro-key">
          <li><i class="k k-closure"></i><span><b>Red line</b>: road closed</span></li>
          <li><i class="k k-roadworks"></i><span><b>Dotted orange</b>: roadworks or lane closures</span></li>
          <li><i class="k k-site">⚒</i><span><b>Blue square</b>: building work (scaffolding, hoardings, cranes)</span></li>
          <li><i class="k k-plan">?</i><span><b>Round pin</b>: planning application. Purple is undecided, green approved, grey refused</span></li>
        </ul>` },
    { target: () => visible(q), title: "Search anywhere in the UK", text: "Type an address, postcode, street or town. SiteLine jumps there and checks every source for works nearby." },
    { target: () => visible(fBtn), title: "Choose what you see", text: "Switch road closures, roadworks, building work or planning on and off. The numbers show how many are in view." },
    { target: () => visible(lBtn), title: "Change the map style", text: "Pick Default, Detailed, Light (with parks in green), Satellite or Terrain. SiteLine remembers your choice." },
    { target: onScreenPin, pad: 12, title: "Tap anything for the details", text: "See what it is, why it's happening, who's doing it and how many days are left, with a link to the official record." },
    { target: () => visible(document.querySelector(".leaflet-control-zoom")), title: "Zoom out for the big picture",
      text: "Zoom out and works group into bubbles. The coloured ring shows the mix, and tapping a bubble zooms in. You can go right out to the whole of England." },
    { target: () => visible(document.getElementById("locate")), title: "What's near me?", text: "Jump to where you are. Your location stays on your device and is never sent to SiteLine." },
    { target: () => null, wide: true, title: "Where the data comes from", html: `
        <p class="tour-lead">Everything on SiteLine comes from official public records, and every item links back to its source so you can check it.</p>
        <ul class="src-list">
          <li><i class="sw sw-planning"></i><div><b>Planning applications</b>
            <span>Each council's own planning register, collected by PlanIt. Loaded live every time you look, covering the last 90 days.</span>
            <a href="https://www.planit.org.uk" target="_blank" rel="noopener">planit.org.uk ↗</a></div></li>
          <li><i class="sw sw-closure"></i><div><b>Road closures and roadworks</b>
            <span>Department for Transport <i>Street Manager</i>: the system councils and utility companies must use to get permission to work on a road. England only. This copy is from the ${esc(rwWhen)} records.</span>
            <a href="https://opendata.manage-roadworks.service.gov.uk" target="_blank" rel="noopener">DfT open data ↗</a></div></li>
          <li><i class="sw sw-construction"></i><div><b>Building work</b>
            <span>Street Manager licences for scaffolding, hoardings, cranes and site compounds on the street.</span></div></li>
          <li><i class="sw sw-map"></i><div><b>Map, addresses and postcodes</b>
            <span>OpenStreetMap, Esri imagery, and postcodes from ONS and Royal Mail via postcodes.io.</span></div></li>
        </ul>
        <p class="tour-note"><b>How accurate is it?</b> Dates are what the council, utility company or applicant gave the authorities. Work can finish early or overrun and plans can change, so check the <b>More info</b> link on any item for the latest official record.</p>
        <p class="version">${esc(document.querySelector("#intro .version").textContent)}</p>` }
  ];

  const tour = document.createElement("div");
  tour.className = "tour"; tour.hidden = true;
  tour.innerHTML = `
    <div class="tour-veil"></div>
    <div class="tour-ring" aria-hidden="true"></div>
    <section class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div class="tour-top"><span class="tour-count"></span><button type="button" class="tour-skip">Skip tour</button></div>
      <div class="tour-content"><h2 id="tour-title"></h2><div class="tour-body"></div></div>
      <div class="tour-foot"><div class="tour-dots" aria-hidden="true"></div>
        <button type="button" class="tour-back">Back</button><button type="button" class="tour-next intro-next">Next</button></div>
    </section>`;
  document.body.appendChild(tour);
  const veil = tour.querySelector(".tour-veil"), ring = tour.querySelector(".tour-ring"), card = tour.querySelector(".tour-card");
  let tourSteps = [], tourAt = 0, hole = null, tween = 0;

  // dim + blur everything except a rounded window (an SVG mask with a hole in it)
  function paintHole(r) {
    const W = innerWidth, H = innerHeight;
    let d = `M0 0H${W}V${H}H0Z`;
    if (r && r.w > 1 && r.h > 1) {
      const k = Math.min(r.rad, r.w / 2, r.h / 2);
      d += `M${r.x + k} ${r.y}H${r.x + r.w - k}A${k} ${k} 0 0 1 ${r.x + r.w} ${r.y + k}V${r.y + r.h - k}A${k} ${k} 0 0 1 ${r.x + r.w - k} ${r.y + r.h}` +
        `H${r.x + k}A${k} ${k} 0 0 1 ${r.x} ${r.y + r.h - k}V${r.y + k}A${k} ${k} 0 0 1 ${r.x + k} ${r.y}Z`;
    }
    const url = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}'><path fill-rule='evenodd' d='${d}'/></svg>`)}")`;
    veil.style.webkitMaskImage = veil.style.maskImage = url;
    if (r && r.w > 1) Object.assign(ring.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px", borderRadius: r.rad + "px", opacity: 1 });
    else ring.style.opacity = 0;
  }
  function moveHole(to) {
    const from = hole || (to ? { x: to.x + to.w / 2, y: to.y + to.h / 2, w: 0, h: 0, rad: to.rad } : null);
    hole = to;
    cancelAnimationFrame(tween);
    if (reduceMotion || !from || !to) { paintHole(to); return; }
    const t0 = performance.now(), dur = 520;
    const ease = (t) => 1 - Math.pow(1 - t, 4);
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = ease(t), mix = (a, b) => a + (b - a) * e;
      paintHole({ x: mix(from.x, to.x), y: mix(from.y, to.y), w: mix(from.w, to.w), h: mix(from.h, to.h), rad: mix(from.rad, to.rad) });
      if (t < 1) tween = requestAnimationFrame(step);
    };
    tween = requestAnimationFrame(step);
  }
  function rectFor(el, pad) {
    const b = el.getBoundingClientRect(), p = pad == null ? 8 : pad;
    const rad = parseFloat(getComputedStyle(el).borderRadius) || 10;
    return { x: b.x - p, y: b.y - p, w: b.width + p * 2, h: b.height + p * 2, rad: Math.min(rad + p, 28) };
  }
  function placeCard(r) {
    const W = innerWidth, H = innerHeight, m = 12;
    card.classList.toggle("wide", !!tourSteps[tourAt].wide);
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let x, y;
    if (!r) { x = (W - cw) / 2; y = Math.max(m, (H - ch) / 2); }
    else {
      x = Math.min(Math.max(m, r.x + r.w / 2 - cw / 2), W - cw - m);
      if (r.y + r.h + 14 + ch <= H - m) y = r.y + r.h + 14;
      else if (r.y - 14 - ch >= m) y = r.y - 14 - ch;
      else y = r.y + r.h / 2 < H / 2 ? H - ch - m : m;
    }
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  function showTourStep(i) {
    tourAt = i;
    const s = tourSteps[i], el = s.target(), r = el ? rectFor(el, s.pad) : null;
    tour.querySelector(".tour-count").textContent = `${i + 1} of ${tourSteps.length}`;
    tour.querySelector("#tour-title").textContent = s.title;
    tour.querySelector(".tour-body").innerHTML = s.html || `<p>${esc(s.text)}</p>`;
    tour.querySelector(".tour-dots").innerHTML = tourSteps.map((_, k) => `<span class="${k === i ? "on" : ""}"></span>`).join("");
    tour.querySelector(".tour-back").hidden = i === 0;
    const last = i === tourSteps.length - 1;
    tour.querySelector(".tour-next").textContent = last ? "Start exploring" : "Next";
    tour.querySelector(".tour-skip").hidden = last;
    const content = tour.querySelector(".tour-content");
    content.classList.remove("swap"); void content.offsetWidth; content.classList.add("swap");
    tour.classList.toggle("no-target", !r);
    moveHole(r);
    placeCard(r);
    tour.querySelector(".tour-next").focus({ preventScroll: true });
  }
  function startTour() {
    close(); setFilterOpen(false); setLayersOpen(false); setShown(results, false);
    tourSteps = TOUR.filter((s, k) => k === TOUR.length - 1 || s.target());
    hole = null; tour.hidden = false; tour.classList.remove("leaving");
    card.style.transition = "none"; showTourStep(0);
    requestAnimationFrame(() => (card.style.transition = ""));
    markSeen();
  }
  function endTour() { cancelAnimationFrame(tween); setShown(tour, false); }
  tour.addEventListener("click", (e) => {
    if (e.target.closest(".tour-skip")) return endTour();
    if (e.target.closest(".tour-back")) return showTourStep(Math.max(0, tourAt - 1));
    if (e.target.closest(".tour-next")) return tourAt < tourSteps.length - 1 ? showTourStep(tourAt + 1) : endTour();
  });
  document.addEventListener("keydown", (e) => {
    if (tour.hidden || tour.classList.contains("leaving")) return;
    if (e.key === "Escape") endTour();
    else if (e.key === "ArrowRight") tour.querySelector(".tour-next").click();
    else if (e.key === "ArrowLeft" && tourAt > 0) showTourStep(tourAt - 1);
  });
  addEventListener("resize", () => { if (!tour.hidden) { const s = tourSteps[tourAt], el = s.target(); const r = el ? rectFor(el, s.pad) : null; hole = r; paintHole(r); placeCard(r); } });


  // ---------- search ----------
  // Postcodes (districts + sectors) and towns: data/uk-places.json, derived from ONSPD + OS Open Names.
  // Streets, areas, landmarks and items: the city demo file. Live version: postcodes.io / OS Places for exact addresses.
  const form = document.getElementById("search");
  const q = document.getElementById("q");
  const results = document.getElementById("results");
  const clearBtn = document.getElementById("q-clear");
  let matches = [], active = -1, searchPin = null, searchRing = null, lastPlace = null;

  const norm = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const centreOf = (i) => i._c || (i._c = i.point ? L.latLng(i.point) : L.polyline(i.line).getBounds().getCenter());

  const local = [
    ...(DATA.places || []).map((p) => ({ name: p.name, meta: p.kind + " · " + DATA.city, at: L.latLng(p.at), r: 750 })),
    ...DATA.basemap.roads.map((r) => ({ name: r.name, meta: "Street · " + DATA.city,
      at: L.latLng(r.line[Math.floor(r.line.length / 2)]), r: 750 })),
    ...DATA.basemap.labels.filter((l) => !l.small && l.text !== "City Centre").map((l) => ({ name: l.text, meta: "Area · " + DATA.city, at: L.latLng(l.at), r: 750 }))
  ];

  let ukReady = false;
  function addDistrictLabels() {
    const [la0, ln0, la1, ln1] = loadState.bbox;
    UK.districts.forEach(([c, la, ln]) => {
      if (la > la0 && la < la1 && ln > ln0 && ln < ln1)
        L.marker([la, ln], { pane: "base", interactive: false, keyboard: false,
          icon: L.divIcon({ className: "map-label district-label", html: esc(c), iconSize: null }) }).addTo(map);
    });
  }
  // UK places load in the background; local search works straight away
  let UK = null;
  const districts = new Map(), sectors = new Map();
  new Promise((resolve, reject) => {
    const sc = document.createElement("script");
    sc.src = "data/uk-places.js"; sc.async = true;
    sc.onload = () => (window.SITELINE_UK_PLACES ? resolve(window.SITELINE_UK_PLACES) : reject());
    sc.onerror = reject;
    document.body.appendChild(sc);
  }).then((d) => {
    UK = d;
    map.attributionControl.addAttribution("Postcodes © ONS, Royal Mail, OS 2026");
    d.districts.forEach(([c, la, ln, town]) => districts.set(c, { la, ln, town }));
    d.sectors.forEach(([c, la, ln]) => sectors.set(c, { la, ln }));
    if (q.value) renderResults();
    if (DATA.schematic && loadState.bbox) addDistrictLabels();
    ukReady = true;
  }).catch(() => { UK = { towns: [] }; });

  function postcodeMatch(text) {
    if (!districts.size) return null;
    const parts = text.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim().split(/\s+/);
    // with a space the user has told us where the outward code ends ("S6 2" is S6 sector 2, not S62)
    if (parts.length === 2 && districts.has(parts[0]) && /^\d[A-Z]{0,2}$/.test(parts[1])) return build(parts[0], parts[1]);
    const t = parts.join("");
    // try every split: outward code is 2–4 chars, then an optional digit (sector) and up to two letters
    for (let n = Math.min(4, t.length); n >= 2; n--) {
      const out = t.slice(0, n), rest = t.slice(n);
      if (!districts.has(out) || !/^(\d[A-Z]{0,2})?$/.test(rest)) continue;
      return build(out, rest);
    }
    return null;
  }

  function build(out, rest) {
    {
      const dist = districts.get(out);
      const town = dist.town ? " · " + dist.town : "";
      if (rest) {
        const sec = sectors.get(out + " " + rest[0]);
        const full = rest.length === 3;
        if (sec) return { name: out + " " + rest, at: L.latLng(sec.la, sec.ln), r: 500, place: out + " " + rest,
          meta: (full ? "Postcode" : "Postcode sector") + town + (full ? " · located to within a few hundred metres" : "") };
      }
      return { name: out, at: L.latLng(dist.la, dist.ln), r: 1200, place: out, meta: "Postcode district" + town };
    }
  }

  function find(text) {
    const t = norm(text);
    if (!t) return [];
    const out = [];
    const pc = postcodeMatch(text);
    if (pc) out.push(pc);
    const words = t.split(" ");
    // things already loaded on the map, by address / street / reference
    let k = 0;
    for (const i of items.values()) {
      if (k >= 3) break;
      const n = norm(i.title + " " + (i.ref || ""));
      if (words.every((w) => n.includes(w))) { k++; out.push({ name: i.title, meta: LABELS[i.type === "planning" ? i.status : i.type] + " · on the map", at: centreOf(i), item: i, score: 2 }); }
    }
    local.forEach((e) => {
      const n = norm(e.name + " " + e.meta);
      if (words.every((w) => n.includes(w))) out.push({ ...e, score: norm(e.name).startsWith(t) ? 0 : 1 });
    });
    out.sort((a, b) => (a.score || 0) - (b.score || 0));
    if (UK && t.length >= 2) {
      const towns = UK.towns.filter(([name]) => norm(name).startsWith(t)).slice(0, 4)
        .map(([name, la, ln, n]) => ({ name, meta: "Town / city" + (n > 5000 ? " · large city" : ""), at: L.latLng(la, ln),
          r: n > 5000 ? 2500 : 1500 }));
      // exact town name goes first
      towns.forEach((tw) => (norm(tw.name) === t ? out.unshift(tw) : out.push(tw)));
    }
    const seen = new Set();
    return out.filter((m) => !seen.has(m.name + m.meta) && seen.add(m.name + m.meta)).slice(0, 7);
  }

  // ---------- address search across the UK ----------
  // Full postcodes: postcodes.io (exact, free). Addresses, streets and places: Photon (photon.komoot.io),
  // a free search over OpenStreetMap. Both are asked after a short pause in typing.
  const FULL_PC = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
  const UK_BBOX = "-8.7,49.8,1.9,60.9";
  let remote = { text: "", list: [], busy: false, failed: false }, remoteTimer = null, submitWaiting = false;
  const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : "");

  function lookupRemote(text) {
    const t = text.trim();
    if (FULL_PC.test(t)) {
      return fetch("https://api.postcodes.io/postcodes/" + encodeURIComponent(t.replace(/\s+/g, "")))
        .then((r) => (r.ok ? r.json() : { result: null }))
        .then((d) => {
          const p = d.result;
          if (!p || p.latitude == null) return [];
          return [{ name: p.postcode, meta: "Postcode · " + [p.admin_ward, p.admin_district].filter(Boolean).join(", "),
            at: L.latLng(p.latitude, p.longitude), r: 400, exact: true }];
        });
    }
    const c = map.getCenter();
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(t)}&limit=8&lang=en&bbox=${UK_BBOX}` +
      `&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&location_bias_scale=0.6&zoom=12`;
    const get = () => fetch(url).then((r) => { if (!r.ok) throw new Error("search " + r.status); return r.json(); });
    const retry = () => new Promise((res) => setTimeout(res, 500)).then(get);
    return get().catch(retry).catch(retry).then((d) =>
      (d.features || []).filter((f) => f.properties.countrycode === "GB").map((f) => {
        const p = f.properties, [ln, la] = f.geometry.coordinates;
        const street = [p.housenumber, p.street].filter(Boolean).join(" ");
        const name = p.name ? (p.housenumber && !p.name.includes(p.housenumber) ? p.name + ", " + street : p.name) : street || p.city || "";
        const kind = p.type === "house" ? (p.name ? cap(p.osm_value.replace(/_/g, " ")) : "Address")
          : p.type === "street" ? "Street" : p.type === "city" ? "Town / city" : ["district", "locality"].includes(p.type) ? "Area" : cap(p.type || "Place");
        const where = [p.name && street && !name.includes(street) ? street : null, p.district || p.locality, p.city || p.county, p.postcode]
          .filter((x, i, a) => x && x !== name && a.indexOf(x) === i);
        const r = p.type === "city" ? 2500 : ["district", "locality", "county"].includes(p.type) ? 1200 : p.type === "street" ? 400 : 300;
        return { name, meta: [kind, ...where].join(" · "), at: L.latLng(la, ln), r };
      }).filter((m) => m.name));
  }

  function scheduleRemote() {
    clearTimeout(remoteTimer);
    const text = q.value;
    if (norm(text).length < 3) { remote = { text: "", list: [], busy: false }; return; }
    remote.busy = true;
    remoteTimer = setTimeout(() => {
      lookupRemote(text).then((list) => ({ list, failed: false }), () => ({ list: [], failed: true })).then(({ list, failed }) => {
        if (q.value !== text) return; // user kept typing
        remote = { text, list, busy: false, failed };
        renderResults();
        if (submitWaiting) { submitWaiting = false; if (matches[active]) choose(matches[active]); }
      });
    }, FULL_PC.test(text.trim()) ? 50 : 300);
  }

  // local matches (postcode areas, towns, things on the map) merged with the address search
  function allMatches(text) {
    const local = find(text);
    const rem = remote.text === text ? remote.list : [];
    let out;
    if (rem.length && rem[0].exact) out = [rem[0], ...local.filter((m) => !/^Postcode/.test(m.meta)), ...rem.slice(1)];
    else {
      // things on the map and local postcode areas first, then addresses, then town names
      const t = norm(text);
      const first = local.filter((m) => m.item || /^Postcode/.test(m.meta) || m.score === 0 || (/^Town/.test(m.meta) && norm(m.name) === t));
      out = [...first, ...rem, ...local.filter((m) => !first.includes(m))];
    }
    const kept = [];
    out.forEach((m) => { if (!kept.some((k) => norm(k.name) === norm(m.name) && k.at.distanceTo(m.at) < 1500)) kept.push(m); });
    return kept.slice(0, 8);
  }

  function renderResults() {
    const t = norm(q.value);
    clearBtn.hidden = !q.value;
    if (!t) { setShown(results, false); return; }
    matches = allMatches(q.value);
    active = matches.length ? 0 : -1;
    const busy = remote.busy && t.length >= 3;
    results.innerHTML = (matches.length
      ? matches.map((m, i) =>
          `<li role="option" id="r${i}" aria-selected="${i === active}" data-i="${i}">
             <span class="r-name">${esc(m.name)}</span><span class="r-meta">${esc(m.meta)}</span></li>`).join("")
      : busy ? "" : `<li class="r-empty">${remote.failed ? "Address search isn't reachable right now. Try a postcode or town." : "No match. Try a full postcode (S11 8YL), an address, a street or a town."}</li>`) +
      (busy ? `<li class="r-empty r-busy"><span class="spinner small" aria-hidden="true"></span> Searching addresses…</li>` : "");
    setShown(results, true);
  }

  function choose(m) {
    setShown(results, false);
    q.value = m.name; clearBtn.hidden = false;
    q.blur();
    if (searchPin) map.removeLayer(searchPin);
    if (searchRing) map.removeLayer(searchRing);
    if (m.item) {
      map.flyTo(m.at, Math.max(map.getZoom(), 16), { duration: 0.6 });
      map.once("moveend", () => open(m.item));
      return;
    }
    close();
    lastPlace = { name: m.name, at: m.at };
    const radius = m.r || 750;
    searchPin = L.marker(m.at, { interactive: false, keyboard: false,
      icon: L.divIcon({ className: "", html: '<div class="search-pin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map);
    searchRing = L.circle(m.at, { radius, color: "#1a1d23", weight: 1, dashArray: "4 6", fillOpacity: 0.04, interactive: false }).addTo(map);
    const wide = window.innerWidth > 700;
    map.flyToBounds(searchRing.getBounds(), { duration: 0.8,
      paddingTopLeft: [wide ? 20 : 10, 70], paddingBottomRight: [wide ? 20 : 10, 80] });
    const dist = radius >= 1000 ? radius / 1000 + "km" : radius + "m";
    busySearch = true;
    runCheck({ at: m.at, radius }, "Checking " + m.name).then((near) => {
      busySearch = false;
      if (near === null) return; // a newer search took over
      toast(near
        ? `${near} thing${near === 1 ? "" : "s"} happening within ${dist} of ${m.name}`
        : `Nothing found within ${dist} of ${m.name} right now.`, 5500);
    });
  }

  function clearSearch() {
    q.value = ""; clearBtn.hidden = true; setShown(results, false);
    if (searchPin) map.removeLayer(searchPin), (searchPin = null);
    if (searchRing) map.removeLayer(searchRing), (searchRing = null);
    q.focus();
  }

  q.addEventListener("input", () => { setShown(fPanel, false); submitWaiting = false; scheduleRemote(); renderResults(); });
  q.addEventListener("focus", () => { if (q.value) renderResults(); });
  q.addEventListener("keydown", (e) => {
    if (!isShown(results) || !matches.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      results.querySelectorAll("li").forEach((li, i) => li.setAttribute("aria-selected", i === active));
      q.setAttribute("aria-activedescendant", "r" + active);
    } else if (e.key === "Escape") { setShown(results, false); }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    renderResults();
    // an exact address search is on its way: wait for it rather than jumping to a rough match
    if (remote.busy && norm(q.value).length >= 3 && !(matches[active] && matches[active].item)) { submitWaiting = true; return; }
    if (matches[active]) choose(matches[active]);
  });
  results.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus while clicking
  results.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-i]");
    if (li) choose(matches[+li.dataset.i]);
  });
  clearBtn.addEventListener("click", clearSearch);
  document.addEventListener("click", (e) => { if (!form.contains(e.target)) setShown(results, false); });


  // first visit: welcome card (declared last so every control above exists)
  let seen = false;
  try { seen = localStorage.getItem("siteline-intro-seen") === "1"; } catch (e) { /* storage unavailable */ }
  if (!seen) openIntro();
})();
