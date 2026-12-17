# Version 1.2 — light theme and shared button controls

## What changed

- Light page, panels, filters, splitflap mileage tiles, hover preview, flight
  details, route chooser, native map controls, and data-report pages.
- Pale blue globe oceans and atmosphere, light land, darker alliance colors,
  and readable airport dots/labels and selected-route highlights.
- A new `theme.css` file centralizes the UI palette. Its **`#buttonTheme`** block
  controls all button background, text, border, hover, selected, pressed,
  disabled, and focus colors. It also controls border width, corner radius,
  and font weight. Existing button IDs remain available to JavaScript.
- Static light appearance for now. Visitor-time or location-based switching
  is not enabled in this release.
- Optional legend rendering no longer stops startup when a legend container
  is absent. Required markup errors name the missing IDs.
- Matching release queries on CSS, entry scripts, and module dependencies
  reduce conflicts between cached JavaScript and updated HTML.

Solid route lines, alliance coloring, the Aircraft make filter, and the
**1,000 mi** opening/Reset view scale are retained. Source flight data and KML
files are unchanged.

## Install the update into your existing globe folder

1. Keep a backup of your working folder and any custom configuration edits.
2. Extract `MapLibreGlobe_update_v1_2.zip`.
3. Copy the **contents** of `MapLibreGlobe_update` into the existing published
   globe folder. Replace matching files. Add the two new stylesheets:
   `theme.css` and `diagnostics.css`.
4. Copy the **complete `js` folder** included in this update. It contains all
   eight modules, so replacing the folder will not remove a needed helper.
   Copy the included `tests` and `docs` folders and README as well.
5. Keep the existing `data` folder, KML files, and `routes_joined.csv`. They are
   intentionally omitted from this small update. If you customized `config.js`,
   reconcile your starting center, engine mode, or other preferences with the
   new configuration before publishing.
6. Run your normal local HTTP server, then refresh the page. In Chrome on a
   Mac, use **Command+Shift+R**. Check the items below.
7. Upload all update contents in one deployment to the same globe directory
   in your repository. Keep the same paths and file names. The ZIP itself is
   not a replacement for extracting and uploading the files.

The globe URL and Google Sites embed URL can stay the same. A fresh full copy
is also available as `MapLibreGlobe.zip`; it includes the supplied dataset.
Use the small update if your live flight data has changed since the upload.

## Files included in the update

- `index.html`, `theme.css`, `styles.css`
- `diagnostics.html`, `diagnostics.css`
- Complete `js/` folder
- Complete `tests/` folder
- `README.md`, `UPDATE_v1_2.md`, complete `docs/` folder
- `PACKAGE_SHA256.json` (manifest for the full v1.2 package)

## Change every button in one place

Open `theme.css` and find `#buttonTheme` under **MASTER BUTTON SETTINGS**.
Edit the normal, hover, selected, selected-hover, active, disabled, and focus
variables in that existing block. Do not assign the same ID to each button:
the page body already holds the master ID, and all nested buttons inherit the
settings. Dynamically generated flight buttons and native map controls are
included. See `docs/CONFIGURATION.md` for examples.

For overall page colors, edit `:root` in that same stylesheet. Globe oceans,
land, atmosphere, airport colors, and alliance colors are in `js/config.js`.

## About the earlier replaceChildren error

The old UI code expected a `makeLegend` element that was removed when the
line-style legend was removed. Serving that older JavaScript with newer HTML
can reproduce the reported error. The published site and console stack were
not available here, so that specific deployment cause has not been confirmed.

This release includes a hidden compatibility element, an optional alliance
legend, consistent application asset versions, and clearer required-element
errors. Upload the complete update and reload the standalone globe URL. If a
startup error remains, capture its filename/line number and the published URL.

## Local checks

- The page, globe, popups, details, and diagnostics should all appear light.
- Hover Reset view; select Rotate globe; highlight a flight. Verify distinct
  hover/selected colors, readable text, and a visible keyboard focus ring.
- Zoom/compass icons should remain visible in every state. Test the close
  button and the route chooser as well.
- With the supplied dataset, expect **181 routes, 226 flights, 82 airports**
  and **367,298 mi**. Filter totals should still update normally.
- After loading and Reset view, the native scale bar should read **1000 mi**.
- Check the existing Google Sites embed after the standalone page works.

Code/data/simulation results and browser-testing limits are recorded in
`docs/VALIDATION.md`. This workspace cannot execute native browser/WebGL
rendering, so a visual browser acceptance check is still required.
