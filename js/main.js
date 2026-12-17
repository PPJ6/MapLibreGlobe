import { CONFIG } from './config.js?v=1.2.0';
import { normalizeFlights, filterFlights, summarizeFlights, buildIndexes } from './route-data.js?v=1.2.0';
import { prepareFlightGeometry } from './route-geometry.js?v=1.2.0';
import { createUI, createHoverContent } from './route-ui.js?v=1.2.0';
import { loadMapLibre } from './engine-loader.js?v=1.2.0';
import { createGlobe, buildDisplayFeatures } from './globe-map.js?v=1.2.0';

// Filter state never depends on the camera or queryRenderedFeatures results.
const state = {
  flights: [], filtered: [], features: [], indexes: null, geometryById: new Map(),
  diagnostics: [], geometryStats: null, total: null,
  selectedPair: null, selectedFlightId: null, chooserOpen: false,
  chooserPairs: null, rotating: false, ready: false
};
let globe = null;
let animationFrame = null;
let previousFrame = null;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let ui;
try {
  ui = createUI({
    onFilter() { stopRotation(); applyFilters(); },
    onResetFilters() { stopRotation(); clearSelection(); ui.resetFilters(); applyFilters(); },
    onResetView() { stopRotation(); globe?.resetView(reducedMotion.matches); },
    onToggleRotation(enabled) { setRotation(enabled); },
    onCloseSelection() { clearSelection(true); },
    onBrowseRoutes() { openChooser(null); },
    onChoosePair(pairKey) { selectPair(pairKey, true); },
    onChooseFlight(flightId) { selectFlight(flightId); }
  });
  window.flightAtlasBootStarted = true;
} catch (error) {
  // Keep the useful missing-element message instead of a generic module error.
  window.flightAtlasBootStarted = true;
  window.showAtlasStartupError?.(error.message);
  throw error;
}

function visibleFeatures() {
  const ids = new Set(state.filtered.map(flight => flight.id));
  return state.features.filter(feature => ids.has(feature.properties.flightId));
}

function candidates(pairKeys = null) {
  const wanted = pairKeys ? new Set(pairKeys) : null;
  const groups = new Map();
  for (const flight of state.filtered) {
    if (wanted && !wanted.has(flight.pairKey)) continue;
    if (!groups.has(flight.pairKey)) groups.set(flight.pairKey, []);
    groups.get(flight.pairKey).push(flight);
  }
  return [...groups].map(([pairKey, flights]) => ({
    pairKey,
    label: pairKey.replace('↔', ' ↔ '),
    matchingCount: flights.length,
    flightCount: state.indexes?.byPair.get(pairKey)?.length || flights.length,
    searchText: [...new Set(flights.flatMap(flight => [flight.originName, flight.destinationName]))].join(' ')
  }));
}

function renderLegend(features) {
  const displayed = globe ? globe.getDisplayFeatures() : buildDisplayFeatures(features);
  const alliances = [...new Set(displayed.map(feature => feature.properties.alliance))].sort();
  ui.renderLegend({
    alliances: alliances.map(label => ({ label, color: CONFIG.allianceColors[label] || CONFIG.allianceColors.Unknown }))
  });
}

function renderDetails() {
  if (!state.selectedPair) return;
  ui.showDetails({
    pairKey: state.selectedPair,
    flights: state.indexes.byPair.get(state.selectedPair) || [],
    matchedIds: new Set(state.filtered.map(flight => flight.id)),
    selectedFlightId: state.selectedFlightId,
    geometryById: state.geometryById
  });
}

function dataStatus() {
  if (!state.geometryStats) return 'Flight history loaded.';
  const { kmlCount, greatCircleCount } = state.geometryStats;
  return `${kmlCount} flights with recorded tracks · ${greatCircleCount} with great-circle paths. Select a flight to inspect its path.`;
}

function applyFilters() {
  if (!state.total) return;
  state.filtered = filterFlights(state.flights, ui.getFilters());
  const features = visibleFeatures();
  ui.renderStats(summarizeFlights(state.filtered), state.total);
  const matchingPair = state.selectedPair && state.filtered.some(flight => flight.pairKey === state.selectedPair);
  if (state.selectedPair && !matchingPair) clearSelection();
  if (state.selectedFlightId && !state.filtered.some(flight => flight.id === state.selectedFlightId)) state.selectedFlightId = null;
  globe?.setData(features, state.filtered);
  globe?.setSelection(state.selectedPair, state.selectedFlightId);
  renderLegend(features);
  if (state.selectedPair) renderDetails();
  else if (state.chooserOpen) ui.showChooser(candidates(state.chooserPairs), { browse: !state.chooserPairs, title: state.chooserPairs ? 'Choose a route' : 'Browse routes' });
}

function clearSelection(restoreFocus = false) {
  state.selectedPair = null;
  state.selectedFlightId = null;
  state.chooserOpen = false;
  state.chooserPairs = null;
  globe?.setSelection(null);
  ui.clearSelection({ restoreFocus });
}

function openChooser(pairKeys) {
  if (!state.total) return;
  stopRotation();
  clearSelection();
  state.chooserOpen = true;
  state.chooserPairs = pairKeys;
  ui.showChooser(candidates(pairKeys), { browse: !pairKeys, title: pairKeys ? 'Choose a route' : 'Browse routes' });
}

function selectPair(pairKey, focus = false) {
  const matches = state.filtered.filter(flight => flight.pairKey === pairKey);
  if (!matches.length) return;
  stopRotation();
  state.chooserOpen = false;
  state.chooserPairs = null;
  state.selectedPair = pairKey;
  state.selectedFlightId = null;
  globe?.setSelection(pairKey);
  renderDetails();
  if (focus) globe?.focusFlights(matches, reducedMotion.matches);
}

function selectFlight(flightId) {
  if (!state.selectedPair) return;
  if (flightId && !state.filtered.some(flight => flight.id === flightId && flight.pairKey === state.selectedPair)) return;
  state.selectedFlightId = flightId;
  globe?.setSelection(state.selectedPair, flightId);
  renderDetails();
}

function handlePick({ pairKeys }) {
  stopRotation();
  if (!pairKeys.length) { clearSelection(); return; }
  if (pairKeys.length === 1) selectPair(pairKeys[0]);
  else openChooser(pairKeys);
}

function handleHover({ pairKeys, lngLat }) {
  if (!globe || state.selectedPair || state.chooserOpen || state.rotating) return;
  if (!pairKeys.length) { globe.setHover(null); return; }
  // This is a preview only. Ambiguous clicks always open the chooser.
  const pairKey = pairKeys[0];
  const flights = state.filtered.filter(flight => flight.pairKey === pairKey);
  globe.setHover(pairKey, lngLat, createHoverContent({ pairKey, flights, moreRoutes: pairKeys.length - 1 }));
}

function rotateFrame(timestamp) {
  if (!state.rotating || !globe) return;
  if (previousFrame !== null) globe.rotate(Math.min((timestamp - previousFrame) / 1000, 0.1) * CONFIG.map.degreesPerSecond);
  previousFrame = timestamp;
  animationFrame = requestAnimationFrame(rotateFrame);
}

function stopRotation() {
  state.rotating = false;
  previousFrame = null;
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  ui.setRotation(false);
}

function setRotation(enabled) {
  if (!enabled) { stopRotation(); return; }
  if (!globe) return;
  if (state.selectedPair || state.chooserOpen) {
    ui.setStatus('Close the flight panel before starting globe rotation.');
    return;
  }
  stopRotation();
  globe.setHover(null);
  state.rotating = true;
  ui.setRotation(true);
  ui.setStatus(dataStatus());
  animationFrame = requestAnimationFrame(rotateFrame);
}

async function readJson(path, description) {
  const response = await fetch(new URL(path, document.baseURI), { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${description} could not load (HTTP ${response.status}). Check the file path and upload the complete data folder.`);
  try { return await response.json(); }
  catch { throw new Error(`${description} is not valid JSON. Check the data file before reloading.`); }
}

async function start() {
  if (!['http:', 'https:'].includes(location.protocol)) {
    ui.showError('Open this folder through a web server, not by double-clicking index.html. On your Mac, run python3 -m http.server 8000 in this folder, then open http://localhost:8000/.');
    return;
  }
  // Capture rejection now so a CDN failure never becomes an unhandled promise.
  const engineResult = loadMapLibre(CONFIG.engine).then(value => ({ value }), error => ({ error }));
  const worldResult = readJson(CONFIG.worldUrl, 'Country basemap').then(value => ({ value }), error => ({ error }));
  try {
    ui.setBusy('Reading your flight history…');
    const raw = await readJson(CONFIG.dataUrl, 'Flight records');
    const normalized = normalizeFlights(raw);
    state.flights = normalized.flights;
    state.diagnostics.push(...normalized.diagnostics);
    state.indexes = buildIndexes(state.flights);
    state.total = summarizeFlights(state.flights);
    ui.populateFilters(state.flights);
    applyFilters();
    ui.setBusy('Matching recorded flight tracks…');
    const geometry = await prepareFlightGeometry(state.flights, {
      ...CONFIG.kml,
      baseUrl: document.baseURI,
      onProgress({ completed, total }) { ui.setBusy(`Reading flight tracks · ${completed} of ${total} files`); }
    });
    state.features = geometry.features;
    state.geometryById = geometry.geometryById;
    state.geometryStats = geometry.stats;
    state.diagnostics.push(...geometry.diagnostics);
    applyFilters();
    ui.setStatus(dataStatus());
    if (state.diagnostics.some(item => item.level === 'warning' || item.level === 'error')) {
      console.info('Flight data checks: open diagnostics.html for a readable report.', state.diagnostics);
    }
    ui.setBusy('Starting the globe…');
    const [engine, countryData] = await Promise.all([engineResult, worldResult]);
    if (engine.error) throw engine.error;
    if (countryData.error) throw countryData.error;
    if (countryData.value?.type !== 'FeatureCollection' || !Array.isArray(countryData.value.features)) throw new Error('data/world.json must contain a GeoJSON FeatureCollection.');
    try {
      globe = await createGlobe({
        maplibre: engine.value, config: CONFIG, world: countryData.value,
        onPick: handlePick,
        onHover: handleHover,
        onInteraction: stopRotation,
        onWarning(message) { ui.setStatus(message, 'warning'); }
      });
    } catch (error) {
      if (error.name === 'GPUInitializationError' || /WebGL|GPU|context/i.test(error.message)) {
        throw new Error('This browser could not start WebGL 2, which the globe needs. Enable graphics acceleration or try a current browser. You can still use Browse routes to read the flight history.');
      }
      throw error;
    }
    state.ready = true;
    applyFilters();
    ui.setBusy(null);
    ui.setStatus(dataStatus());
    if (CONFIG.map.autoRotate && !reducedMotion.matches) setRotation(true);
  } catch (error) {
    console.error('Flight Atlas initialization:', error);
    ui.showError(error.message);
  }
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { clearSelection(true); stopRotation(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopRotation(); });
reducedMotion.addEventListener('change', event => { if (event.matches) stopRotation(); });
window.addEventListener('pagehide', stopRotation);

// Opt-in, read-only summaries for troubleshooting; absent on the normal URL.
if (new URLSearchParams(location.search).has('debug')) {
  Object.defineProperty(window, 'flightAtlas', { value: Object.freeze({
    get map() { return globe?.map || null; },
    getSnapshot() {
      return structuredClone({
        version: CONFIG.appVersion,
        ready: state.ready,
        filters: ui.getFilters(),
        totals: state.total,
        current: summarizeFlights(state.filtered),
        geometry: state.geometryStats,
        selectedPair: state.selectedPair,
        selectedFlightId: state.selectedFlightId,
        rotating: state.rotating,
        diagnostics: state.diagnostics
      });
    }
  }) });
}

start();
