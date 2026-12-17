# Phlying Doctor — MapLibre Flight Atlas

A standalone static globe converted from your supplied Equal Earth route map.
It uses your flight records, airport coordinates, country basemap, and KML files.
There is no build step, database, account, or API key required for the default
configuration. Host the complete folder at its own URL, such as `/globe/`.

**Version 1.2:** a light interface and globe, a single master button theme in
`theme.css`, and startup protection for missing legend markup. All application
module URLs carry the same release version to reduce stale-file conflicts.
Solid alliance-colored routes and the **1,000 mi** opening/Reset view scale are
retained. See `UPDATE_v1_2.md` for the update instructions.

**Validation status:** you confirmed that the original globe renders with the
expected flight, route, and airport totals. This revision has code, data, and
simulated interaction checks. Native browser/WebGL testing remains unavailable
in the development workspace; check the light appearance and control states
locally. See `docs/VALIDATION.md` for the scope and results.

## 1. Run it on your Mac

1. Extract the ZIP. Keep the `MapLibreGlobe` folder together.
2. Open Terminal and change into that folder. If it is in Downloads:

   ```sh
   cd ~/Downloads/MapLibreGlobe
   ```

3. Start a local web server:

   ```sh
   python3 -m http.server 8000
   ```

4. Open **http://localhost:8000/** in a current browser.
5. Leave Terminal running while testing. Press **Control+C** there when finished.

If the folder is somewhere else, type `cd ` in Terminal, drag the folder from
Finder into Terminal, then press Return. If port 8000 is busy, use 8001 in both
the command and browser URL. Opening `index.html` by double-clicking cannot load
the data/module files correctly; the page now displays instructions for this.

The default engine loads MapLibre **6.22.0** from unpkg, with jsDelivr as a
fallback. An internet connection is needed for that download. Your country
basemap, flight records, and KML files are local. To remove the CDN dependency,
see **Optional: host the engine locally** below.

## 2. What the globe includes

- A static light theme across the globe, controls, details, and data report.
- One master button settings block for default, hover, selected, pressed,
  disabled, and focus states, including the native map controls.
- Dragging and zoom controls, with MapLibre's native globe atmosphere.
- Optional automatic rotation; it stops when you interact, open flight details,
  change filters, or move the page into the background.
- Year, carrier, aircraft type, alliance, and aircraft make filters.
- Directional-route count, flight count, airport count, and splitflap mileage.
- Solid route lines colored by alliance, with an alliance-only legend.
- Airport dots, with airport codes appearing as you zoom in.
- A temporary hover preview and persistent clicked flight-history panel.
- A route chooser for overlapping paths, plus a searchable **Browse routes**
  list that is also usable without pointing at a thin line.
- Every historical flight for the selected airport pair, grouped by direction.
  Flights outside the current filters stay readable and are labeled accordingly.
- Individual **Highlight this flight** actions for matching records, useful when
  a pair has both recorded tracks and great-circle estimates.
- Safe flight-review links. Existing “Coming soon!”/“Not reviewed” text stays text.
- KML per flight, with an explicit great-circle fallback when a usable matching
  track is unavailable.

Close details using **×**, **Escape**, or a click on empty map space. Dragging
the globe does not close a selection. **Reset view** restores the home center and
the **1,000 mi** opening scale;
**Reset filters** restores all flights and clears the selection.

With cooperative gestures enabled, desktop scroll-zoom requires the platform's
Ctrl/Command key. The on-map **+ / −** controls work without that modifier.
Touch users use two fingers to move/zoom the globe so the containing webpage can
still scroll naturally.

## 3. Expected starting values

| Measure | Supplied dataset |
|---|---:|
| Historical flights | 226 |
| Directional routes | 181 |
| Airport pairs, regardless of direction | 147 |
| Airports | 82 |
| Miles shown after rounding | 367,298 |
| Flights using accepted KML | 81 |
| Flights using great-circle paths | 145 |

The mileage sums **flight records**, including repeated trips. Five records
supply mileage; the other 221 use airport-to-airport great-circle distance.
The app does not treat KML track length as flown mileage. Rotation, zoom, the
back of the globe, and an open details panel do not change totals.

Two opposite directions count as two routes but may share one surface line.
Repeated coincident paths are consolidated visually; their historical flights
remain separate in the details panel. A shared path can have **Multiple
alliances**, which has its own color. All paths are solid. Filters and
individual-flight highlighting let you inspect the underlying records.

## 4. Review the supplied KML references

Your data contains 99 KML references. Of those, 81 pass matching/validation:

- **1** references a file missing from the uploaded ZIP.
- **9** have keys absent from the supplied usable KML Placemarks.
- **8** match tracks with conflicting dates outside the two-day tolerance.

Those 18 flights remain counted and selectable using great-circle paths. The
127 flights without a KML reference also use great circles. The source records
and KML files have been preserved; no flight date or mapping was guessed.

Open **http://localhost:8000/diagnostics.html** for a searchable, live data report
and a downloadable JSON report. Read **`DATA_REVIEW.md`** for the exact affected
rows, duplicate IDs, date-label differences, and the one accepted flight-number
discrepancy to verify. This report is also provided as `data-audit.json`.

## 5. Put it at a separate website URL

### Use your existing static host

Create a `globe` folder in the published website directory and put the contents
of `MapLibreGlobe` inside it. The result should include:

- `globe/index.html`
- `globe/theme.css` and `globe/styles.css`
- `globe/js/main.js` and the other JavaScript modules
- `globe/data/routes.json`, `globe/data/world.json`, and `globe/data/kml/`

Then open the new URL, for example **https://YOUR-DOMAIN/globe/**. Relative paths
allow the same files to run in a subdirectory. Upload the extracted files,
rather than a ZIP file alone. Hosting does not require the Python utilities.

### Or use a separate GitHub Pages repository

1. Create a repository such as `flight-globe`.
2. Upload the package contents so **`index.html` is at the repository root**.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Choose the publishing branch, usually `main`, and the **/(root)** folder;
   save the settings.
6. Wait for the deployment to complete, then open the URL shown by GitHub,
   commonly **https://YOUR-USERNAME.github.io/flight-globe/**.

The supplied `.nojekyll` file marks the package as a plain static site.
See the official [GitHub Pages publishing-source instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

If your existing site already uses GitHub Pages, adding a `globe` folder to that
published repository is sufficient; you can keep its existing Pages settings.

## 6. Embed the public URL in Google Sites

1. Open the Google Sites editor for your website.
2. Choose **Insert → Embed**.
3. Paste the public **HTTPS page URL**, not a GitHub repository/file URL.
4. Insert it and enlarge the embed. Start with roughly **900 pixels of height**
   to accommodate the header, filters, map, legend, and footer, then adjust in
   Preview. Narrow layouts need more vertical space.
5. Test desktop and phone previews, then publish the Sites changes.

For a dedicated map page, **Pages → Add → Full page embed** is another option.
Add an ordinary “Open the globe” link beside the embed for a larger standalone
view. Google documents these options in [Sites Help](https://support.google.com/sites/answer/90569?hl=en).

Your host must permit iframe embedding. A custom `X-Frame-Options: DENY` or
`SAMEORIGIN` header, or a restrictive CSP `frame-ancestors`, can prevent embedding
even when the standalone URL works. The package itself sets no blocking headers.

## 7. Update your flights

The browser reads **`data/routes.json`**. Editing the CSV alone does not update it.

1. Update `routes_joined.csv` using your existing airport-join workflow. The
   supplied file already has coordinates, so no airport rejoin is needed now.
2. Add new KML files under `data/kml/` and set each row's `kml_file`/`kml_key`.
3. From this folder, run:

   ```sh
   python3 tools/csv_to_routes.py
   python3 tools/audit_data.py
   ```

4. Reload the local page and review `diagnostics.html`.
5. Upload the changed `data/routes.json` and any new/changed KML files.

The conversion and audit tools use only Python's standard library. Full field,
KML, mileage, and ID guidance is in **`docs/DATA_WORKFLOW.md`**.

## 8. Customize its appearance and behavior

Use **`theme.css`** for the light interface palette and all button colors. The
**`#buttonTheme`** block is the master control: edit its variables to change
button backgrounds, text, borders, hover, selection, and focus in one place.
The ID belongs once to the page body; individual button IDs still handle clicks.

Use **`js/config.js`** for the starting scale/view, globe/atmosphere/route colors,
rotation, KML validation tolerances, and an optional detailed basemap. Use
**`styles.css`** for layout and **`index.html`** for headings/labels. The data
report uses **`diagnostics.css`** plus the same shared theme. A time-of-day theme
is a future enhancement; this release stays light for every visitor.
See **`docs/CONFIGURATION.md`** for examples and asset-versioning instructions.

The default local basemap has country boundaries and the same geographic detail
as the supplied world file. It is suitable for flight-route exploration, but
zooming does not create street-level geography. An optional OpenFreeMap style
is described in the configuration guide. Routes remain surface paths; this
package does not raise them into decorative 3D arcs or use KML altitude.

### Optional: host the engine locally

Run once with an internet connection:

```sh
python3 tools/download_maplibre.py
```

Then change **`engine.mode` to `'local'`** in `js/config.js`, test again, and upload
the generated `vendor/maplibre/` directory too. This downloads the exact pinned
npm release, checks its published integrity, and includes its worker/runtime
files and license. No npm build is required. The downloader could not be run in
the development workspace, so local engine files are not included in this ZIP.

## 9. Checks and troubleshooting

Open **http://localhost:8000/tests/data-checks.html** to run the 11 browser data
checks. They do not need MapLibre or WebGL. Then follow the interactive checks
in **`docs/VALIDATION.md`**; passing data tests does not prove the globe rendered.

| Symptom | What to check |
|---|---|
| `replaceChildren` / missing required elements error | Upload matching `index.html` and the complete `js` folder from v1.2; clear the old page cache. A decorative legend is now optional. |
| Theme is partly dark or controls do not match | Upload both `theme.css` and `styles.css`, the current HTML, and the complete `js` folder. |
| File opens but data/globe do not load | Use `http://localhost:8000/`, not `file://`. |
| Map engine download error | Allow unpkg/jsDelivr, or use the local-engine option. |
| WebGL error | Use a current browser with graphics acceleration/WebGL 2. Browse routes still exposes the history. |
| Flight changes do not appear | Regenerate `data/routes.json`, upload it, then hard-refresh. |
| A flight shows a great circle | Open its details/diagnostics; check file path, key, date, and endpoint match. |
| A great circle remains near a recorded path | Another historical flight on that pair may lack KML. Highlight one flight to inspect it. |
| No flights after filtering | Filters combine with AND; reset or broaden the selections. |
| Tiny or cropped Google Sites view | Increase the embed dimensions or use a full-page embed. |
| Hosted assets return 404 | Preserve filename capitalization and the complete directory layout. |

For support, open the globe URL with **`?debug=1`**, then inspect
`window.flightAtlas.getSnapshot()` in the browser console. It returns the app version, counts,
selection/filter state, and diagnostics. This optional diagnostic interface is
absent on the normal URL.

## Package guide

| File | Purpose |
|---|---|
| `index.html`, `styles.css` | Page and responsive layout |
| `theme.css` | Shared light palette and master button appearance |
| `js/config.js` | User-editable settings |
| `js/main.js` | Filter/selection/camera coordination |
| `js/engine-loader.js` | Pinned MapLibre loading and dependency errors |
| `js/globe-map.js` | Native map sources, layers, atmosphere, picking, camera |
| `js/route-data.js` | Flight normalization, identity, filtering, totals |
| `js/route-geometry.js` | KML matching, surface geometry, great-circle fallback |
| `js/route-ui.js` | Controls, splitflap counter, legend, history panel |
| `data/` | Preserved flight JSON, KML files, and country GeoJSON |
| `routes_joined.csv` | Editable joined flight records |
| `diagnostics.html`, `diagnostics.css`, `js/diagnostics.js` | Live flight-data report, using the shared theme |
| `tools/` | CSV conversion, offline data audit, optional engine download |
| `tests/` | Browser data/geometry checks |
| `docs/` | Configuration, maintenance, validation |
| `DATA_REVIEW.md`, `data-audit.json` | Supplied-data findings |

The implementation follows MapLibre's official [globe atmosphere example](https://maplibre.org/maplibre-gl-js/docs/examples/display-a-globe-with-an-atmosphere/)
and [v6 migration guidance](https://maplibre.org/maplibre-gl-js/docs/guides/v5-to-v6-migration-guide/).
