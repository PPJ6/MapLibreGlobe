/** Edit this file to customize the globe. No build step is required. */
export const CONFIG = {
  appVersion: '1.2.0',
  dataUrl: './data/routes.json',
  worldUrl: './data/world.json',

  engine: {
    version: '6.22.0',
    // 'cdn' works immediately with an internet connection. For fully local
    // assets, run tools/download_maplibre.py, then change this to 'local'.
    mode: 'cdn',
    localBase: './vendor/maplibre/',
    cdnBases: [
      'https://unpkg.com/maplibre-gl@6.22.0/dist/',
      'https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/'
    ],
    timeoutMs: 20000
  },

  map: {
    center: [-45, 28],
    zoom: 1, // Seed/fallback; the initial scale setting below chooses the final zoom.
    initialScaleMiles: 1000, // Native scale-bar label on load and Reset view; null disables.
    scaleMaxWidth: 100,
    minZoom: -1,
    maxZoom: 8,
    maxFocusZoom: 4.5,
    // Empty uses the bundled country basemap. Optional detailed vector map:
    // styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    styleUrl: '',
    cooperativeGestures: true,
    autoRotate: false,
    degreesPerSecond: 3,
    // Light globe palette. UI and all button colors live in theme.css.
    ocean: '#d7ecf6',
    land: '#f2efe7',
    borders: '#849ba6',
    graticule: '#6f8a99',
    countryLabels: '#526570',
    airportLabels: '#163749',
    airportDots: '#234a5e',
    airportStroke: '#ffffff',
    airportGlow: '#8ec5df',
    airportLabelHalo: '#f5fafc',
    selectedColor: '#9a4d12',
    hoverColor: '#102c42'
  },

  atmosphere: {
    'sky-color': '#dceef8',
    'horizon-color': '#92c9e9',
    'sky-horizon-blend': 0.4,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 3, 0.75, 6, 0]
  },

  kml: {
    // Tolerate departure/arrival and UTC/local date differences. Clear
    // contradictions use a great-circle fallback and appear in diagnostics.
    dateToleranceDays: 2,
    maxEndpointDistanceKm: 200
  },

  allianceColors: {
    'Star Alliance': '#006b89',
    'SkyTeam': '#3855a6',
    'oneworld': '#863a9c',
    'Unaffiliated': '#19785c',
    'Multiple alliances': '#8b6626',
    'Unknown': '#5b6d78'
  }
};
