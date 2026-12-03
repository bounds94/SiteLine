#!/usr/bin/env python3
"""Build SiteLine's roadworks + building-activity tiles from the DfT Street Manager open data archive.

Source: https://opendata.manage-roadworks.service.gov.uk (public monthly zips, Open Government Licence v3.0).
Each zip holds one JSON event per member; we replay events in time order to get each permit's latest state,
keep works that are in progress or start within LOOKAHEAD_DAYS, convert British National Grid to lat/lng,
and write one small JavaScript file per map tile so the app only loads the area on screen.

Usage:
  pip install pyproj
  python3 scripts/build_roadworks.py --today 2026-12-03 --months 2026-09 2026-10 2026-11 --out data/rw --cache /tmp/sm

Coverage: England (Street Manager). The archive is published monthly, so the newest events are up to a month old.
"""
import argparse, datetime as dt, json, math, os, re, subprocess, sys, zipfile
from collections import defaultdict
from pyproj import Transformer

BASE = "https://opendata.manage-roadworks.service.gov.uk"
LOOKAHEAD_DAYS = 28
TILE_LAT, TILE_LNG = 0.2, 0.3          # roughly 22 x 20 km
BUILD_ACTIVITIES = {"scaffolding": "Scaffolding", "hoarding": "Hoarding", "compound": "Site compound",
                    "crane_mobile_platform": "Crane or mobile platform"}
DEAD_PERMIT = {"cancelled", "refused", "revoked", "closed"}
DEAD_WORK = {"completed", "cancelled"}
KEEP = {"permit_status", "work_status_ref", "actual_start_date_time", "actual_end_date_time", "proposed_start_date",
        "proposed_end_date", "works_location_coordinates", "traffic_management_type", "traffic_management_type_ref",
        "street_name", "town", "highway_authority", "promoter_organisation", "activity_type", "work_category",
        "works_location_type", "work_reference_number"}
to_ll = Transformer.from_crs(27700, 4326, always_xy=True)


def fetch(topic, month, cache):
    y, m = month.split("-")
    path = os.path.join(cache, f"{topic}-{y}-{m}.zip")
    if not os.path.exists(path):
        print(f"downloading {topic} {month}…", flush=True)
        subprocess.run(["curl", "-sS", "--fail", "-m", "900", "-o", path + ".part", f"{BASE}/{topic}/{y}/{m}.zip"], check=True)
        os.rename(path + ".part", path)
    return path


def events(path):
    z = zipfile.ZipFile(path)
    for name in z.namelist():
        try:
            yield json.loads(z.read(name))
        except ValueError:
            continue


def parse_wkt(wkt):
    """WKT in British National Grid -> list of [lat, lng]. Polygons become their outline."""
    if not wkt:
        return None
    nums = re.findall(r"(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)", wkt)
    if not nums:
        return None
    first_part = wkt.split("),")[0]  # first part of MULTI* geometries
    nums = re.findall(r"(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)", first_part) or nums
    pts = []
    for e, n in nums:
        lng, lat = to_ll.transform(float(e), float(n))
        pts.append([round(lat, 5), round(lng, 5)])
    if len(pts) > 24:  # keep lines light
        step = math.ceil(len(pts) / 24)
        pts = pts[::step] + [pts[-1]]
    return pts


def day(s):
    return s[:10] if s else None


def nice(s):
    return " ".join(w.capitalize() if w.isupper() or w.islower() else w for w in (s or "").split())


def summarise(items, cell=(0.1, 0.15)):
    """Counts per ~11 km cell for the zoomed-out view: [lat, lng, closures, roadworks, building]."""
    cells = defaultdict(lambda: [0.0, 0.0, 0, 0, 0, 0])
    for it in items:
        lat, lng = it["g"][0]
        c = cells[(math.floor(lat / cell[0]), math.floor(lng / cell[1]))]
        c[0] += lat; c[1] += lng; c[5] += 1
        c[{"closure": 2, "roadworks": 3, "construction": 4}[it["k"]]] += 1
    return [[round(c[0] / c[5], 3), round(c[1] / c[5], 3), c[2], c[3], c[4]] for c in cells.values()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--today", default=dt.date.today().isoformat())
    ap.add_argument("--months", nargs="+", required=True)
    ap.add_argument("--out", default="data/rw")
    ap.add_argument("--cache", default="/tmp/sm")
    ap.add_argument("--delete-after", action="store_true", help="delete each zip once processed")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True); os.makedirs(a.cache, exist_ok=True)
    today = dt.date.fromisoformat(a.today)
    horizon = (today + dt.timedelta(days=LOOKAHEAD_DAYS)).isoformat()

    # ---- permits: replay events, newest state wins ----
    state, when = {}, {}
    for month in a.months:
        path = fetch("permit", month, a.cache)
        n = 0
        for ev in events(path):
            od = ev.get("object_data") or {}
            ref = ev.get("object_reference") or od.get("permit_reference_number")
            if not ref:
                continue
            t = ev.get("event_time") or ""
            if ref in when and when[ref] > t:   # older event arriving late: only fill gaps
                for k in KEEP:
                    if od.get(k) is not None:
                        state[ref].setdefault(k, od[k])
                continue
            merged = state.get(ref, {})
            merged.update({k: od[k] for k in KEEP if od.get(k) is not None})
            if ev.get("event_type") in ("PERMIT_CANCELLED", "PERMIT_REFUSED", "PERMIT_REVOKED"):
                merged["permit_status"] = ev["event_type"].split("_")[1].lower()
            state[ref], when[ref] = merged, t
            n += 1
        print(f"  {month}: {n} permit events, {len(state)} permits so far", flush=True)
        if a.delete_after:
            os.remove(path)

    items = []
    for ref, p in state.items():
        if p.get("permit_status") in DEAD_PERMIT or p.get("work_status_ref") in DEAD_WORK or p.get("actual_end_date_time"):
            continue
        start = day(p.get("actual_start_date_time") or p.get("proposed_start_date"))
        end = day(p.get("proposed_end_date"))
        if not start or not end or end < a.today or start > horizon:
            continue
        geom = parse_wkt(p.get("works_location_coordinates"))
        if not geom:
            continue
        tm = p.get("traffic_management_type_ref") or ""
        items.append({
            "id": "sm-" + ref,
            "k": "closure" if tm == "road_closure" else "roadworks",
            "ref": ref,
            "street": nice(p.get("street_name")), "town": nice(p.get("town")),
            "auth": nice(p.get("highway_authority")), "who": nice(p.get("promoter_organisation")),
            "act": p.get("activity_type"), "cat": p.get("work_category"),
            "tm": p.get("traffic_management_type") or tm.replace("_", " "),
            "loc": p.get("works_location_type"),
            "status": p.get("work_status_ref"), "start": start, "end": end, "g": geom,
        })

    # ---- building activity licences (scaffolding, hoardings, cranes, compounds) ----
    act = {}
    for month in a.months[-2:]:
        path = fetch("activity", month, a.cache)
        for ev in events(path):
            od = ev.get("object_data") or {}
            ref = ev.get("object_reference")
            if not ref or od.get("activity_type") not in BUILD_ACTIVITIES:
                continue
            if ev.get("event_type") == "ACTIVITY_CANCELLED" or od.get("cancelled") == "Yes":
                act.pop(ref, None); continue
            act[ref] = od
    for ref, o in act.items():
        start, end = day(o.get("start_date")), day(o.get("end_date"))
        if not start or not end or end < a.today or start > horizon:
            continue
        geom = parse_wkt(o.get("activity_coordinates"))
        if not geom:
            continue
        items.append({
            "id": "sa-" + ref, "k": "construction", "ref": ref,
            "street": nice(o.get("street_name")), "town": nice(o.get("town")), "auth": nice(o.get("highway_authority")),
            "act": BUILD_ACTIVITIES[o["activity_type"]], "desc": o.get("activity_location_description"),
            "loc": o.get("activity_location_type"), "tm": (o.get("traffic_management_type") or "").replace("_", " "),
            "start": start, "end": end, "g": geom,
        })

    # ---- write tiles ----
    tiles = defaultdict(list)
    for it in items:
        lat, lng = it["g"][0]
        tiles[f"{math.floor(lat / TILE_LAT)}_{math.floor(lng / TILE_LNG)}"].append(it)
    for f in os.listdir(a.out):
        if f.endswith(".js"):
            os.remove(os.path.join(a.out, f))
    for key, lst in tiles.items():
        with open(os.path.join(a.out, key + ".js"), "w") as fh:
            fh.write(f'SITELINE_RW_TILE("{key}",{json.dumps(lst, separators=(",", ":"))});\n')
    index = {"generated": a.today, "months": a.months, "tile": [TILE_LAT, TILE_LNG],
             "tiles": {k: len(v) for k, v in tiles.items()}, "sum": summarise(items),
             "source": "DfT Street Manager open data archive (Open Government Licence v3.0)"}
    with open(os.path.join(a.out, "index.js"), "w") as fh:
        fh.write("window.SITELINE_RW_INDEX=" + json.dumps(index, separators=(",", ":")) + ";\n")
    kinds = defaultdict(int)
    for it in items:
        kinds[it["k"]] += 1
    print(f"done: {len(items)} items in {len(tiles)} tiles {dict(kinds)}", flush=True)


if __name__ == "__main__":
    main()
