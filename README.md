# SiteLine – prototype

A map of what's being built near you: road closures (red lines), roadworks (dotted orange lines),
active building sites (blue squares) and planning applications (purple = awaiting decision,
green = approved, grey = refused). Tap anything to see what it's for and how long is left.

**The map shows real data:**

| Layer | Source | How it loads |
|---|---|---|
| Planning applications (whole UK) | [PlanIt](https://www.planit.org.uk), which collects every council's planning portal | Live from the browser for the area on screen, each time you pan or search (town-sized view or closer) |
| Road closures and roadworks (England) | [DfT Street Manager open data](https://opendata.manage-roadworks.service.gov.uk), Open Government Licence | Prototype copy, processed once by `scripts/build_roadworks.py` into small area files in `data/rw/`. The app loads only the files for the area on screen |
| Building work (England) | Street Manager licences for scaffolding, hoardings, cranes and site compounds | Same as roadworks |

The roadworks copy is a one-off snapshot for the prototype (generated from the October and November 2026
archives), so it can be up to a month out of date. Re-run the script to refresh it:

```
pip install pyproj
python3 scripts/build_roadworks.py --today 2026-12-03 --months 2026-10 2026-11 --out data/rw --delete-after
```

It downloads about 1 GB per month of archive. For the live app, replace it with a small server that
subscribes to the Street Manager live feed (free, needs DfT registration) and answers
`GET /works?bbox=…` per map view, the same way the app already asks PlanIt for planning.

The live requests don't work inside the Claude artifact preview (it blocks outside requests);
open `index.html` locally instead.

## Clustering

Zoomed out (below neighbourhood level), works are grouped into count bubbles. The coloured ring
shows the mix: red closures, orange roadworks, blue building work, purple planning. Tap a bubble to zoom in.
Below city level the bubbles cover all of England, using a summary of counts in `data/rw/index.js`
(`sum`: [lat, lng, closures, roadworks, building] per ~11 km cell). Planning applications only
appear in bubbles for areas you've already looked at, because PlanIt is queried per area.

## Search

Search finds any address, street, place or postcode in the UK:
- full postcodes: [postcodes.io](https://postcodes.io) (exact location, free)
- addresses, streets and places: [Photon](https://photon.komoot.io), a free search over OpenStreetMap
- postcode areas and towns: `data/uk-places.js`, so they still work offline

Photon and postcodes.io are free public services with fair-use limits. Before launch, move to a paid
geocoder (e.g. OS Places, Mapbox, or self-hosted Photon).

## Map

The app uses real OpenStreetMap map tiles, so you can browse anywhere in the UK. If the tiles
can't load, it falls back to the sketched Sheffield map (`data/sheffield-detail.json`).
The layers button (top right) switches between Default (OpenStreetMap with toned-down colours),
Detailed (OpenStreetMap as-is), Light (Esri Light Gray), Satellite (Esri World Imagery) and Terrain
(OpenTopoMap). The choice is remembered. Esri basemaps are free for non-commercial use; a commercial
launch needs an ArcGIS account or a paid tile provider. (CARTO's free tiles now need an API key.)

Opening and closing animations live at the end of `styles.css` ("look & feel"). They switch off for
people who have "reduce motion" turned on in their device settings.

## Run it

Double-click `index.html` to open it in your browser (needs an internet connection for the
map). No build step. Or serve the folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

| File | What it does |
|---|---|
| `index.html` | Page layout: top bar, search, filters, map, detail panel |
| `styles.css` | Styling; detail panel is a sidebar on desktop and a bottom sheet on phones |
| `app.js` | Map, lines and pins, countdowns, progress bars, filters, "Near me" |
| `data/rw/` | Roadworks and building-licence area files (`index.js` lists them) |
| `scripts/build_roadworks.py` | Builds `data/rw/` from the Street Manager archive |
| `vendor/leaflet/` | Leaflet 1.9.4 map library, bundled so there's no CDN dependency |

## Data shape

Each item in `data/demo.js` has a `type` (`closure`, `roadworks`, `construction`, `planning`)
and either a `line` (list of `[lat, lng]`) or a `point`. Roadworks and building sites use
`startOffset` / `endOffset`; planning applications use `status` plus received, comment and
decision dates. For real data, swap the offsets for actual ISO dates.

## Next steps to make it real

1. **Roadworks and closures – DfT Street Manager** (England, Open Government Licence).
   Write a small script that pulls permits for one council area, converts each one to the
   item shape above (works location → `line`, proposed start/end → dates, traffic management
   type → `closure` vs `roadworks`), and writes a JSON file the app loads.
2. **Planning applications** – start with one council's planning portal, or an aggregator
   if one offers an affordable API. Use AI to rewrite the jargon descriptions into the
   plain-English `plain` field.
3. **Building site progress** – no public dataset gives finish dates. Start with estimates
   from planning documents (marked "Estimated dates"), then let developers claim and
   verify their site pages.
4. **Map tiles** – the prototype uses the public OpenStreetMap tile server, which is fine
   for testing but not allowed for heavy app traffic. Switch to MapTiler, Stadia or
   self-hosted Protomaps before launch.
5. **Ads (later)** – removed for launch, so SiteLine counts as a non-commercial project on
   the free map and planning services. Before adding ads or sponsors, move the maps to a paid
   plan or self-hosted Protomaps, and add a UK cookie consent banner for personalised ads.
6. **Search** – `data/uk-places.js` holds every UK postcode district and sector plus
   1,752 towns and cities, averaged from ONSPD (Feb 2026) and OS Open Names (Open Government
   Licence; extracted from the `uk-address-lookup` npm package's bundled data). Full postcodes
   resolve to their sector, within a few hundred metres. For exact addresses in the live
   version, use postcodes.io (free) or a geocoder such as OS Places.
7. **Alerts (later)** – the email sign-up was removed so no personal data is collected for
   now (no privacy policy or data storage needed). To bring it back (it's in the git history): store sign-ups on a server, send a confirmation email
   (double opt-in), email new works inside each radius (e.g. via Postmark or Resend), add a
   one-click unsubscribe link, and publish a privacy notice (UK GDPR).

## Detailed Sheffield map (demo)

`data/sheffield-detail.json` (60 KB compressed) covers central Sheffield out to S12/S13. It is
built from the same postcode data as search: a shaded patch under every postcode shows
built-up areas, street names sit at their real positions, and about 90 main roads are traced
and smoothed from the postcodes along them. It's approximate: no minor street lines, and
some main-road segments are missing. It loads in the background while the welcome screen
is up. A real street map needs OpenStreetMap or OS data (see below).

## Scaling to the whole country

Nothing is stored on the phone up front. The app only fetches the part of the country in
view, in small square chunks ("tiles"), and caches what it has already seen.

1. **Base map:** vector map tiles (OpenStreetMap or OS Open Zoomstack), served as a single
   PMTiles file from cheap cloud storage/CDN (e.g. Protomaps on Cloudflare R2). The browser
   requests only the tiles for the area on screen, around 20–50 KB each.
2. **Works data:** a backend keeps everything up to date:
   - Roadworks/closures: DfT Street Manager event feed (England), updated within minutes.
   - Planning: nightly collection from the ~330 council planning portals, or a commercial
     aggregator API.
   - Building sites: approved applications that have started, plus developer-claimed pages.
   It's stored in a spatial database (Postgres + PostGIS) and the app asks for one area at a
   time, e.g. `GET /api/items?tile=13/4050/2650`. Each tile response is small (a city-centre
   tile is a few hundred items, ~20–50 KB) and can be cached on a CDN for a few minutes.
3. **Welcome screen pre-loading:** while the user reads the two welcome screens, the app
   guesses where they are (approximate location from their IP address, a saved postcode, or
   the location prompt if they allow it) and quietly fetches the map and works tiles for
   that area, so the map is ready when they tap "Open the map". Everything else loads only
   when they pan or search.
4. **Search:** postcodes.io (free) for postcodes and an address geocoder (e.g. OS Places) for
   streets and addresses, called as the user types, so no postcode list is shipped.
5. **Offline/repeat visits:** a service worker keeps recently viewed tiles, so reopening
   the app shows the last area instantly while fresh data loads.
6. **Alerts:** run on the server. When new items arrive, match them against each
   subscriber's saved point and radius (a PostGIS query) and send emails.

## Guided tour

First visit (or the **?** button) shows a welcome card, then "Show me around" runs a spotlight tour:
the app blurs and dims, a glowing window moves from control to control (key, search, filters, map
styles, a pin, zoom, Near me) and a glass card explains each one. Steps whose control isn't on screen
(e.g. zoom on phones) are skipped. The last card lists where each kind of data comes from and how to
check it. Code: "welcome card + guided tour" in `app.js`, "v11: guided tour" in `styles.css`.
