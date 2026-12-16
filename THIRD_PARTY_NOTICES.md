# Third-party components and data

- **MapLibre GL JS 6.22.0** is loaded from a version-pinned CDN by default.
  MapLibre is distributed under its BSD 3-Clause license; see
  https://github.com/maplibre/maplibre-gl-js/blob/main/LICENSE.txt.
  The optional local download tool retains the release's license files.
- **Country GeoJSON** is the `data/world.json` supplied in RouteMap.zip. Its
  attributes identify the Natural Earth country dataset; the map displays a
  Natural Earth attribution. See https://www.naturalearthdata.com/about/terms-of-use/.
- **Flight records, airport coordinates, review URLs, and KML tracks** are
  supplied by the user and preserved in this derived package. This notice does
  not assign ownership of them.
- **OpenFreeMap** is an optional external basemap setting, disabled by default.
  When enabled, its style's native provider/data attribution is retained. See
  https://openfreemap.org/quick_start/.

The application uses no external interface fonts, analytics, or tracking code.
Default runtime external requests are for the MapLibre engine, CSS, and worker
from the selected CDN. Using a remote basemap adds its map-resource requests.
