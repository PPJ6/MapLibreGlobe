import { cleanText, greatCircleMiles, normalizeDate, stableHash, validCoordinate } from './route-data.js?v=1.2.0';

const RAD = Math.PI / 180;
const DAY_MS = 86400000;

function samePoint(a, b) {
  return Math.abs(a[0] - b[0]) < 1e-10 && Math.abs(a[1] - b[1]) < 1e-10;
}

function appendPoint(line, point) {
  if (!line.length || !samePoint(line[line.length - 1], point)) line.push(point);
}

function vector(coordinate) {
  const lon = coordinate[0] * RAD;
  const lat = coordinate[1] * RAD;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function norm(a) { return Math.hypot(...a); }

/** Sample the shortest spherical path, with a deterministic plane for antipodes. */
export function greatCircleCoordinates(from, to, maxStepDegrees = 1) {
  if (!validCoordinate(from) || !validCoordinate(to)) throw new TypeError('A great-circle route needs valid [longitude, latitude] endpoints.');
  const a = vector(from);
  const b = vector(to);
  const cosine = Math.max(-1, Math.min(1, dot(a, b)));
  const angle = Math.acos(cosine);
  if (angle < 1e-10) return [from.slice(), to.slice()];
  let tangent = b.map((value, i) => value - a[i] * cosine);
  let length = norm(tangent);
  if (length < 1e-10) {
    const reference = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const component = dot(reference, a);
    tangent = reference.map((value, i) => value - a[i] * component);
    length = norm(tangent);
  }
  tangent = tangent.map(value => value / length);
  const step = Math.max(0.1, Number(maxStepDegrees) || 1);
  const intervals = Math.max(2, Math.ceil(angle / RAD / step));
  const coordinates = [];
  for (let i = 0; i <= intervals; i++) {
    const theta = angle * i / intervals;
    const point = a.map((value, j) => value * Math.cos(theta) + tangent[j] * Math.sin(theta));
    coordinates.push([Math.atan2(point[1], point[0]) / RAD, Math.atan2(point[2], Math.hypot(point[0], point[1])) / RAD]);
  }
  coordinates[0] = from.slice();
  coordinates[coordinates.length - 1] = to.slice();
  return coordinates;
}

/**
 * Cut a segment at ±180°, keeping its interpolated crossing latitude on both
 * edges. Independent original segments remain independent after splitting.
 * Coordinates retain KML surface positions; no lateral offsets are introduced.
 */
export function splitAtAntimeridian(lines) {
  const result = [];
  for (const original of lines) {
    if (!original || original.length < 2) continue;
    let current = [original[0].slice(0, 2)];
    for (let i = 1; i < original.length; i++) {
      const previous = original[i - 1];
      const next = original[i];
      const difference = next[0] - previous[0];
      if (Math.abs(difference) > 180) {
        const adjustedLongitude = next[0] + (difference > 0 ? -360 : 360);
        const boundary = adjustedLongitude >= previous[0] ? 180 : -180;
        const denominator = adjustedLongitude - previous[0];
        // +180 and -180 can be the same point represented on opposite edges.
        const ratio = Math.abs(denominator) < 1e-12 ? 0 : (boundary - previous[0]) / denominator;
        const latitude = previous[1] + (next[1] - previous[1]) * Math.max(0, Math.min(1, ratio));
        appendPoint(current, [boundary, latitude]);
        if (current.length >= 2) result.push(current);
        current = [[-boundary, latitude]];
        appendPoint(current, next.slice(0, 2));
      } else {
        appendPoint(current, next.slice(0, 2));
      }
    }
    if (current.length >= 2) result.push(current);
  }
  return result;
}

function geometryFromLines(lines) {
  const parts = splitAtAntimeridian(lines);
  // A zero-length historical flight remains a valid record even without a line.
  if (!parts.length && lines[0]?.length >= 2) return { type: 'LineString', coordinates: [lines[0][0].slice(), lines[0][0].slice()] };
  return parts.length === 1 ? { type: 'LineString', coordinates: parts[0] } : { type: 'MultiLineString', coordinates: parts };
}

function directText(parent, localName) {
  const child = Array.from(parent.children).find(element => element.localName === localName);
  return child ? cleanText(child.textContent) : '';
}

function childrenNamed(parent, localName) {
  return Array.from(parent.getElementsByTagNameNS('*', localName));
}

/** Invalid coordinates split a track. They are never deleted to bridge a gap. */
function collectValidParts(values) {
  const parts = [];
  let line = [];
  for (const point of values) {
    if (!validCoordinate(point)) {
      if (line.length >= 2) parts.push(line);
      line = [];
    } else appendPoint(line, point);
  }
  if (line.length >= 2) parts.push(line);
  return parts;
}

function coordinateTuple(text, separator) {
  const values = cleanText(text).split(separator);
  if (values.length < 2 || !values[0] || !values[1]) return null;
  return [Number(values[0]), Number(values[1])];
}

function keyForm(key) {
  // Only case and whitespace are normalized. Flight numbers and dates are not guessed.
  return cleanText(key).normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

function putKey(map, key, track) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  if (!map.get(key).includes(track)) map.get(key).push(track);
}

/** Parse standard LineString/MultiGeometry and gx:Track/gx:MultiTrack. */
export function parseKmlDocument(text, sourceName = 'KML') {
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  if (xml.getElementsByTagName('parsererror').length || childrenNamed(xml, 'parsererror').length) throw new Error(`Invalid XML in ${sourceName}.`);
  const tracks = [];
  const byKey = new Map();
  const byNormalizedKey = new Map();
  for (const [index, placemark] of childrenNamed(xml, 'Placemark').entries()) {
    const lines = [];
    for (const element of childrenNamed(placemark, 'LineString')) {
      const coordinateNode = childrenNamed(element, 'coordinates')[0];
      if (!coordinateNode) continue;
      const textValue = cleanText(coordinateNode.textContent);
      const points = textValue ? textValue.split(/\s+/).map(tuple => coordinateTuple(tuple, ',')) : [];
      lines.push(...collectValidParts(points));
    }
    for (const element of childrenNamed(placemark, 'Track')) {
      const points = childrenNamed(element, 'coord').map(node => coordinateTuple(node.textContent, /\s+/));
      lines.push(...collectValidParts(points));
    }
    if (!lines.length) continue;
    const name = directText(placemark, 'name');
    const id = cleanText(placemark.getAttribute('id'));
    const extended = [];
    for (const item of childrenNamed(placemark, 'Data')) {
      const value = childrenNamed(item, 'value')[0];
      if (value) extended.push(cleanText(value.textContent));
    }
    for (const item of childrenNamed(placemark, 'SimpleData')) extended.push(cleanText(item.textContent));
    const when = childrenNamed(placemark, 'TimeStamp')[0];
    const firstTrackTime = childrenNamed(placemark, 'Track').flatMap(item => childrenNamed(item, 'when'))[0];
    const timeSpan = childrenNamed(placemark, 'TimeSpan')[0];
    const timestamp = when ? directText(when, 'when') : (firstTrackTime ? cleanText(firstTrackTime.textContent) : (timeSpan ? directText(timeSpan, 'begin') : ''));
    const keys = [...new Set([name, id, ...extended].filter(Boolean))];
    const track = { index, name, id, keys, timestamp, lines, geometry: geometryFromLines(lines), geometryId: `kml-${stableHash(`${sourceName}\n${index}\n${name}\n${id}`)}` };
    tracks.push(track);
    for (const key of keys) {
      putKey(byKey, key, track);
      putKey(byNormalizedKey, keyForm(key), track);
    }
  }
  if (!tracks.length) throw new Error(`No usable LineString or gx:Track flight geometry in ${sourceName}.`);
  return { tracks, byKey, byNormalizedKey };
}

function isoDate(value) {
  const date = normalizeDate(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const test = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(test.getTime()) && test.toISOString().slice(0, 10) === date ? date : '';
}

function embeddedDate(value) {
  const match = /(?:^|[^\d])(\d{4}-\d{2}-\d{2})(?!\d)/.exec(value);
  return match ? isoDate(match[1]) : '';
}

function daysBetween(first, second) {
  return Math.round((Date.parse(`${second}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / DAY_MS);
}

function diagnosticFor(flight, code, message, level = 'warning', details = {}) {
  return { level, code, message, flightId: flight.id, rowNumber: flight.rowNumber, file: flight.kmlFile, key: flight.kmlKey, ...details };
}

function validateTrack(flight, track, { dateToleranceDays, maxEndpointDistanceKm }) {
  const diagnostics = [];
  const recordDate = isoDate(flight.date);
  const keyDate = embeddedDate(flight.kmlKey) || embeddedDate(track.name);
  const timestampDate = isoDate(track.timestamp);
  // A Placemark timestamp is better evidence than a potentially mistyped label.
  const comparisonDate = timestampDate || keyDate;
  let rejected = false;
  const flightNumber = /\d+/.exec(flight.flightNumber);
  const labelNumber = /^[A-Za-z]+(\d+)/.exec(flight.kmlKey || track.name);
  if (flightNumber && labelNumber && Number(flightNumber[0]) !== Number(labelNumber[1])) diagnostics.push(diagnosticFor(flight, 'KML_FLIGHT_NUMBER_MISMATCH', `Flight number ${flight.flightNumber} differs from KML label ${flight.kmlKey || track.name}. The explicit mapping is retained if its date and airport pair pass validation; verify this association.`, 'warning'));
  if (keyDate && timestampDate && keyDate !== timestampDate) diagnostics.push(diagnosticFor(flight, 'KML_LABEL_DATE_MISMATCH', `KML label date ${keyDate} differs from its TimeStamp ${timestampDate}; the TimeStamp is used for date validation.`, 'warning', { keyDate, timestampDate }));
  if (recordDate && comparisonDate) {
    const offsetDays = daysBetween(recordDate, comparisonDate);
    if (Math.abs(offsetDays) > dateToleranceDays) {
      rejected = true;
      diagnostics.push(diagnosticFor(flight, 'KML_DATE_MISMATCH', `KML date ${comparisonDate} differs from flight date ${recordDate} by ${Math.abs(offsetDays)} days. Great-circle fallback avoids attributing another flight's track.`, 'warning', { recordDate, trackDate: comparisonDate, offsetDays, fallback: true }));
    } else if (offsetDays !== 0) {
      diagnostics.push(diagnosticFor(flight, 'KML_DATE_OFFSET', `KML date ${comparisonDate} differs from flight date ${recordDate} by ${Math.abs(offsetDays)} day(s), within the configured ${dateToleranceDays}-day time-zone tolerance.`, 'info', { recordDate, trackDate: comparisonDate, offsetDays }));
    }
  }
  const first = track.lines[0][0];
  const last = track.lines[track.lines.length - 1].at(-1);
  const forwardKm = Math.max(greatCircleMiles(first, flight.originCoord), greatCircleMiles(last, flight.destinationCoord)) * 1.609344;
  const reverseKm = Math.max(greatCircleMiles(last, flight.originCoord), greatCircleMiles(first, flight.destinationCoord)) * 1.609344;
  if (Math.min(forwardKm, reverseKm) > maxEndpointDistanceKm) {
    rejected = true;
    diagnostics.push(diagnosticFor(flight, 'KML_ENDPOINT_MISMATCH', `KML endpoints do not match this airport pair within ${maxEndpointDistanceKm} km in either direction. Great-circle fallback is used.`, 'warning', { forwardKm, reverseKm, fallback: true }));
  } else if (reverseKm + 1 < forwardKm) {
    diagnostics.push(diagnosticFor(flight, 'KML_REVERSED_COORDINATES', 'KML coordinates run toward the listed origin. The surface path is preserved; flight direction remains the CSV direction.', 'info', { forwardKm, reverseKm }));
  }
  return { accepted: !rejected, diagnostics };
}

/**
 * Prefer the explicitly matched KML track for each flight. Missing files,
 * ambiguous/missing keys, clearly inconsistent dates, and unrelated endpoints
 * fall back independently, so one bad track cannot prevent the globe loading.
 *
 * baseUrl is the page/directory URL (not the routes.json URL). KML file paths in
 * routes.json remain page-relative, as in the supplied Equal Earth app.
 */
export async function prepareFlightGeometry(flights, options = {}) {
  const {
    baseUrl = globalThis.document?.baseURI || globalThis.location?.href,
    onProgress = () => {},
    dateToleranceDays = 2,
    maxEndpointDistanceKm = 200,
    requestTimeoutMs = 20000
  } = options;
  const diagnostics = [];
  const fileNames = [...new Set(flights.map(flight => flight.kmlFile).filter(Boolean))];
  const parsedFiles = new Map();
  const fileErrors = new Map();
  let completed = 0;
  await Promise.all(fileNames.map(async file => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
    try {
      const url = new URL(file, baseUrl);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('KML must be served over http(s).');
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      parsedFiles.set(file, parseKmlDocument(await response.text(), file));
    } catch (error) {
      fileErrors.set(file, controller.signal.aborted ? `request timed out after ${Math.round(requestTimeoutMs / 1000)} seconds` : error.message);
    } finally {
      clearTimeout(timeout);
      completed += 1;
      onProgress({ completed, total: fileNames.length, file });
    }
  }));
  const geometryById = new Map();
  const fallbackByRoute = new Map();
  const features = [];
  const stats = { flightCount: flights.length, kmlCount: 0, greatCircleCount: 0, referencedKmlCount: flights.filter(flight => flight.kmlFile).length, kmlFileCount: fileNames.length, loadedKmlFileCount: parsedFiles.size, missingKmlCount: 0, rejectedKmlCount: 0, pointCount: 0 };

  for (const flight of flights) {
    let track = null;
    let reason = flight.kmlFile ? 'KML could not be matched' : 'No KML reference';
    let matches = [];
    let normalizedMatch = false;
    const parsed = parsedFiles.get(flight.kmlFile);
    if (flight.kmlFile && !parsed) {
      diagnostics.push(diagnosticFor(flight, 'KML_FILE_UNAVAILABLE', `Could not load ${flight.kmlFile}: ${fileErrors.get(flight.kmlFile) || 'file unavailable'}. Great-circle fallback is used.`, 'warning', { fallback: true }));
      reason = 'KML file unavailable';
    } else if (parsed) {
      if (flight.kmlKey) {
        matches = parsed.byKey.get(flight.kmlKey) || [];
        if (!matches.length) {
          matches = parsed.byNormalizedKey.get(keyForm(flight.kmlKey)) || [];
          normalizedMatch = matches.length === 1;
        }
      } else if (parsed.tracks.length === 1) {
        matches = parsed.tracks;
      }
      if (matches.length === 1) {
        const result = validateTrack(flight, matches[0], { dateToleranceDays, maxEndpointDistanceKm });
        diagnostics.push(...result.diagnostics);
        if (result.accepted) {
          track = matches[0];
          if (normalizedMatch) diagnostics.push(diagnosticFor(flight, 'KML_NORMALIZED_KEY_MATCH', 'KML key matched after case/whitespace normalization.', 'info'));
        } else {
          reason = 'KML metadata needs review';
          stats.rejectedKmlCount += 1;
        }
      } else {
        reason = matches.length > 1 ? 'KML key is ambiguous' : 'KML key not found';
        const code = matches.length > 1 ? 'KML_AMBIGUOUS_KEY' : (!flight.kmlKey ? 'KML_KEY_REQUIRED' : 'KML_KEY_NOT_FOUND');
        diagnostics.push(diagnosticFor(flight, code, matches.length > 1 ? `KML key matches ${matches.length} Placemarks; set a unique name or id. Great-circle fallback is used.` : (!flight.kmlKey ? 'This KML file contains multiple tracks and needs kml_key. Great-circle fallback is used.' : `KML key "${flight.kmlKey}" was not found. Great-circle fallback is used.`), 'warning', { fallback: true }));
      }
    }
    let geometry;
    let geometryId;
    if (track) {
      geometry = track.geometry;
      geometryId = track.geometryId;
      flight.geometrySource = 'kml';
      flight.geometryNote = 'Recorded KML track';
      stats.kmlCount += 1;
    } else {
      if (!fallbackByRoute.has(flight.routeKey)) fallbackByRoute.set(flight.routeKey, geometryFromLines([greatCircleCoordinates(flight.originCoord, flight.destinationCoord)]));
      geometry = fallbackByRoute.get(flight.routeKey);
      geometryId = `gc-${flight.routeKey}`;
      flight.geometrySource = 'great-circle';
      flight.geometryNote = reason;
      stats.greatCircleCount += 1;
      if (flight.kmlFile) stats.missingKmlCount += 1;
    }
    flight.geometryId = geometryId;
    const feature = {
      type: 'Feature', id: flight.id,
      properties: { flightId: flight.id, routeKey: flight.routeKey, pairKey: flight.pairKey, alliance: flight.alliance, aircraftMake: flight.aircraftMake, geometrySource: flight.geometrySource, geometryId },
      geometry
    };
    geometryById.set(flight.id, feature);
    features.push(feature);
    stats.pointCount += geometry.type === 'LineString' ? geometry.coordinates.length : geometry.coordinates.reduce((sum, line) => sum + line.length, 0);
  }
  return { features, diagnostics, stats, geometryById };
}
