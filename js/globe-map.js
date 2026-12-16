const collection = features => ({ type: 'FeatureCollection', features });
const emptyCollection = () => collection([]);
const noSelection = ['==', ['get', 'pairKey'], ''];
const wrapLongitude = longitude => ((longitude + 180) % 360 + 360) % 360 - 180;

/** Consolidate coincident paths without losing the individual flight records. */
export function buildDisplayFeatures(features) {
  const groups = new Map();
  for (const feature of features) {
    const p = feature.properties;
    // Great-circle paths for opposite directions have the same surface line.
    const geometryKey = p.geometrySource === 'great-circle' ? `gc:${p.pairKey}` : p.geometryId;
    const key = `${p.pairKey}|${geometryKey}`;
    if (!groups.has(key)) groups.set(key, { feature, alliances: new Set(), makes: new Set(), count: 0 });
    const group = groups.get(key);
    group.alliances.add(p.alliance);
    group.makes.add(p.aircraftMake);
    group.count += 1;
  }
  return [...groups].map(([key, group]) => ({
    type: 'Feature',
    id: key,
    geometry: group.feature.geometry,
    properties: {
      pairKey: group.feature.properties.pairKey,
      geometrySource: group.feature.properties.geometrySource,
      geometryId: group.feature.properties.geometryId,
      flightCount: group.count,
      alliance: group.alliances.size === 1 ? [...group.alliances][0] : 'Multiple alliances',
      aircraftMake: group.makes.size === 1 ? [...group.makes][0] : 'Multiple makes'
    }
  }));
}

export function buildAirportFeatures(flights) {
  const airports = new Map();
  for (const flight of flights) {
    for (const [code, name, coordinates] of [
      [flight.origin, flight.originName, flight.originCoord],
      [flight.destination, flight.destinationName, flight.destinationCoord]
    ]) {
      if (!airports.has(code)) airports.set(code, {
        type: 'Feature', id: code, geometry: { type: 'Point', coordinates },
        properties: { code, name, flightCount: 0 }
      });
      airports.get(code).properties.flightCount += 1;
    }
  }
  return [...airports.values()];
}

function graticule() {
  const lines = [];
  for (let longitude = -180; longitude < 180; longitude += 30) {
    const coordinates = [];
    for (let latitude = -85; latitude <= 85; latitude += 2) coordinates.push([longitude, latitude]);
    lines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
  }
  for (let latitude = -60; latitude <= 60; latitude += 30) {
    const coordinates = [];
    for (let longitude = -180; longitude <= 180; longitude += 2) coordinates.push([longitude, latitude]);
    lines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
  }
  return collection(lines);
}

function countryLabels(world) {
  return collection(world.features.flatMap(feature => {
    const p = feature.properties || {};
    const longitude = Number(p.label_x);
    const latitude = Number(p.label_y);
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || p.label_x == null || p.label_y == null) return [];
    return [{ type: 'Feature', properties: { name: p.name_en || p.name || p.admin || '' }, geometry: { type: 'Point', coordinates: [longitude, latitude] } }];
  }));
}

function localStyle(world, config) {
  return {
    version: 8,
    name: 'Flight Atlas · bundled country basemap',
    projection: { type: 'globe' },
    sky: config.atmosphere,
    light: { anchor: 'map', position: [1.5, 90, 80] },
    // With no glyph URL, MapLibre 6 uses local system fonts.
    sources: {
      countries: { type: 'geojson', data: world, attribution: 'Country basemap: Natural Earth (supplied dataset)' },
      graticule: { type: 'geojson', data: graticule() },
      'country-labels': { type: 'geojson', data: countryLabels(world) }
    },
    layers: [
      { id: 'ocean', type: 'background', paint: { 'background-color': config.map.ocean } },
      { id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': config.map.land, 'fill-opacity': 1 } },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': '#7195aa', 'line-width': 0.5, 'line-opacity': 0.12 } },
      { id: 'country-borders', type: 'line', source: 'countries', paint: { 'line-color': config.map.borders, 'line-width': 0.65, 'line-opacity': 0.55 } },
      {
        id: 'country-labels', type: 'symbol', source: 'country-labels', minzoom: 1.5,
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Arial'], 'text-size': 11, 'text-max-width': 8 },
        paint: { 'text-color': config.map.countryLabels, 'text-halo-color': config.map.land, 'text-halo-width': 1.2 }
      }
    ]
  };
}

async function baseStyle(config, world, onWarning) {
  if (!config.map.styleUrl) return localStyle(world, config);
  try {
    const response = await fetch(config.map.styleUrl, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const style = await response.json();
    return { ...style, projection: { type: 'globe' }, sky: config.atmosphere, light: { anchor: 'map', position: [1.5, 90, 80] } };
  } catch (error) {
    onWarning?.('The detailed basemap is unavailable. Showing the bundled country map.');
    console.warn('Detailed style fallback:', error);
    return localStyle(world, config);
  }
}

export async function createGlobe({ maplibre, config, world, makes, onPick, onHover, onLeave, onInteraction, onWarning }) {
  const style = await baseStyle(config, world, onWarning);
  const providerFont = style.layers?.map(layer => layer.layout?.['text-font']).find(value =>
    Array.isArray(value) && value.length && value.every(font => typeof font === 'string') && !['literal', 'case', 'match', 'get', 'step', 'coalesce'].includes(value[0]));
  const airportFonts = style.glyphs ? (providerFont || ['Noto Sans Regular']) : ['Arial'];
  const map = new maplibre.Map({
    container: 'map', style,
    center: config.map.center, zoom: config.map.zoom,
    minZoom: config.map.minZoom, maxZoom: config.map.maxZoom,
    maxPitch: 0, pitch: 0, bearing: 0,
    attributionControl: { compact: true },
    cooperativeGestures: config.map.cooperativeGestures,
    renderWorldCopies: false,
    canvasContextAttributes: { antialias: true },
    clickTolerance: 4
  });
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The globe took too long to initialize. Check browser WebGL support and reload.')), 30000);
    const fail = event => { clearTimeout(timer); reject(event.error || new Error('The globe style could not load.')); };
    map.once('load', () => { clearTimeout(timer); map.off('error', fail); resolve(); });
    map.once('error', fail);
  });
  map.addControl(new maplibre.NavigationControl({ showZoom: true, showCompass: true }), 'top-left');
  map.addControl(new maplibre.ScaleControl({ maxWidth: 100, unit: 'imperial' }), 'bottom-left');
  try { await ready; }
  catch (error) { map.remove(); throw error; }

  const colorMatch = ['match', ['get', 'alliance']];
  for (const [alliance, color] of Object.entries(config.allianceColors)) colorMatch.push(alliance, color);
  colorMatch.push(config.allianceColors.Unknown);
  map.addSource('flight-routes', { type: 'geojson', data: emptyCollection(), tolerance: 0.25, buffer: 128 });
  map.addSource('selected-flight', { type: 'geojson', data: emptyCollection(), tolerance: 0.25, buffer: 128 });
  map.addSource('airports', { type: 'geojson', data: emptyCollection() });
  const routeLayerIds = [];
  [...new Set([...makes, 'Multiple makes'])].sort().forEach((make, index) => {
    const id = `route-style-${index}`;
    const paint = {
      'line-color': colorMatch,
      'line-width': ['interpolate', ['linear'], ['zoom'], 0, 1.3, 3, 2, 7, 3],
      'line-opacity': 0.8
    };
    const dash = config.aircraftDashes[make] ?? config.aircraftDashes.Unknown;
    if (dash.length) paint['line-dasharray'] = dash;
    map.addLayer({ id, type: 'line', source: 'flight-routes', filter: ['==', ['get', 'aircraftMake'], make], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint });
    routeLayerIds.push(id);
  });
  map.addLayer({ id: 'route-hit', type: 'line', source: 'flight-routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 15, 'line-opacity': 0 } });
  map.addLayer({ id: 'route-hover', type: 'line', source: 'flight-routes', filter: noSelection, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': config.map.hoverColor, 'line-width': 3, 'line-opacity': 0.85 } });
  map.addLayer({ id: 'route-selected-glow', type: 'line', source: 'selected-flight', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': config.map.selectedColor, 'line-width': 9, 'line-blur': 5, 'line-opacity': 0.5 } });
  map.addLayer({ id: 'route-selected', type: 'line', source: 'selected-flight', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': config.map.selectedColor, 'line-width': 3.2, 'line-opacity': 1 } });
  map.addLayer({ id: 'airport-glow', type: 'circle', source: 'airports', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, 4.3, 5, 8], 'circle-color': '#b8e5fa', 'circle-opacity': 0.22, 'circle-blur': 0.75 } });
  map.addLayer({ id: 'airport-dots', type: 'circle', source: 'airports', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 0, 2.1, 5, 4], 'circle-color': '#ecf5fa', 'circle-stroke-color': '#0d2638', 'circle-stroke-width': 1, 'circle-opacity': 0.95 } });
  map.addLayer({
    id: 'airport-labels', type: 'symbol', source: 'airports', minzoom: 2.2,
    layout: { 'text-field': ['get', 'code'], 'text-font': airportFonts, 'text-size': 12, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-optional': true },
    paint: { 'text-color': config.map.airportLabels, 'text-halo-color': '#0d2638', 'text-halo-width': 1.7 }
  });

  let data = [];
  let selectedPair = null;
  let selectedFlightId = null;
  let displayFeatures = [];
  const hoverPopup = new maplibre.Popup({ closeButton: false, closeOnClick: false, closeOnMove: false, focusAfterOpen: false, maxWidth: '290px', offset: 14, className: 'route-hover', locationOccludedOpacity: 0 });

  function pick(point, radius = 4) {
    const features = map.queryRenderedFeatures([[point.x - radius, point.y - radius], [point.x + radius, point.y + radius]], { layers: ['route-hit'] });
    return [...new Set(features.map(feature => feature.properties?.pairKey).filter(Boolean))].sort();
  }
  function setHover(pairKey, lngLat, content) {
    map.setFilter('route-hover', pairKey ? ['==', ['get', 'pairKey'], pairKey] : noSelection);
    if (pairKey && lngLat && content) hoverPopup.setLngLat(lngLat).setDOMContent(content).addTo(map);
    else hoverPopup.remove();
  }
  function setSelection(pairKey, flightId = null) {
    selectedPair = pairKey || null;
    selectedFlightId = flightId || null;
    const selected = data.filter(feature => selectedFlightId ? feature.properties.flightId === selectedFlightId : feature.properties.pairKey === selectedPair);
    map.getSource('selected-flight').setData(collection(buildDisplayFeatures(selected)));
    for (const layer of routeLayerIds) map.setPaintProperty(layer, 'line-opacity', selectedPair ? 0.24 : 0.8);
    setHover(null);
  }
  function setData(features, flights) {
    data = features;
    displayFeatures = buildDisplayFeatures(features);
    map.getSource('flight-routes').setData(collection(displayFeatures));
    map.getSource('airports').setData(collection(buildAirportFeatures(flights)));
    setSelection(selectedPair, selectedFlightId);
    return displayFeatures;
  }
  function focusFlights(flights, reducedMotion = false) {
    if (!flights.length) return;
    const first = flights[0];
    const from = first.originCoord;
    const to = first.destinationCoord;
    const longitudeA = from[0];
    const longitudeB = longitudeA + wrapLongitude(to[0] - longitudeA);
    const latitudeA = Math.max(-80, Math.min(80, from[1]));
    const latitudeB = Math.max(-80, Math.min(80, to[1]));
    const bounds = [[Math.min(longitudeA, longitudeB), Math.min(latitudeA, latitudeB)], [Math.max(longitudeA, longitudeB), Math.max(latitudeA, latitudeB)]];
    const width = map.getContainer().clientWidth;
    const height = map.getContainer().clientHeight;
    const mobile = matchMedia('(max-width: 640px)').matches;
    const padding = mobile
      ? { top: 55, bottom: Math.min(height * 0.56 + 45, height - 150), left: 35, right: 35 }
      : { top: 75, bottom: 85, left: 60, right: Math.min(430, width * 0.48) };
    map.fitBounds(bounds, { padding, maxZoom: config.map.maxFocusZoom, duration: reducedMotion ? 0 : 700, bearing: 0, pitch: 0 });
  }
  map.on('mousemove', event => {
    if (map.isMoving()) return;
    const pairKeys = pick(event.point);
    map.getCanvas().style.cursor = pairKeys.length ? 'pointer' : '';
    onHover?.({ pairKeys, lngLat: event.lngLat });
  });
  map.on('click', event => onPick?.({ pairKeys: pick(event.point, event.originalEvent?.pointerType === 'touch' ? 8 : 4), lngLat: event.lngLat }));
  const leave = () => { setHover(null); onLeave?.(); };
  map.getCanvas().addEventListener('mouseleave', leave);
  for (const name of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) map.on(name, event => {
    setHover(null);
    if (event.originalEvent) onInteraction?.();
  });
  map.on('error', event => { console.warn('Map rendering:', event.error); onWarning?.('A map resource could not load. Your flight records are still available.'); });
  const observer = new ResizeObserver(() => map.resize());
  observer.observe(map.getContainer());
  return {
    map, setData, setHover, setSelection, focusFlights,
    resetView(reducedMotion = false) { map.easeTo({ center: config.map.center, zoom: config.map.zoom, bearing: 0, pitch: 0, duration: reducedMotion ? 0 : 700 }); },
    rotate(degrees) { const center = map.getCenter(); map.jumpTo({ center: [wrapLongitude(center.lng - degrees), center.lat] }); },
    getDisplayFeatures() { return displayFeatures; },
    destroy() { observer.disconnect(); hoverPopup.remove(); map.remove(); }
  };
}
