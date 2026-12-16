/** Edit this file to customize the globe. No build step is required. */
export const CONFIG = {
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
    zoom: 0,
    minZoom: -1,
    maxZoom: 8,
    maxFocusZoom: 4.5,
    // Empty uses the bundled country basemap. Optional detailed vector map:
    // styleUrl: 'https://tiles.openfreemap.org/styles/dark',
    styleUrl: '',
    cooperativeGestures: true,
    autoRotate: false,
    degreesPerSecond: 3,
    ocean: '#0c2334',
    land: '#253d4c',
    borders: '#527083',
    countryLabels: '#a6bac7',
    airportLabels: '#edf4f7',
    selectedColor: '#ffdda0',
    hoverColor: '#ffffff'
  },

  atmosphere: {
    'sky-color': '#07131e',
    'horizon-color': '#70b9e8',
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
    'Star Alliance': '#70d2f0',
    'SkyTeam': '#98aaff',
    'oneworld': '#e0a5ec',
    'Unaffiliated': '#90d3b5',
    'Multiple alliances': '#d2bb90',
    'Unknown': '#b9c7cf'
  },
  aircraftDashes: {
    'Boeing': [],
    'Airbus': [4, 1.8],
    'Embraer': [1, 1.8],
    'Bombardier': [5, 1.8, 1, 1.8],
    'Bombardier/MHIRJ': [5, 1.8, 1, 1.8],
    'McDonnell Douglas': [8, 2],
    'De Havilland Canada': [2.5, 2],
    'ATR': [3, 1, 1, 1],
    'Multiple makes': [5, 1.5, 1, 1.5],
    'Unknown': [2, 2]
  }
};
