/* Flight records are the source of filter totals. Camera position never changes them. */
export const EARTH_RADIUS_MILES = 3958.7613;

export function cleanText(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function firstText(record, fields, fallback = '') {
  for (const key of fields) {
    const value = cleanText(record[key]);
    if (value) return value;
  }
  return fallback;
}

export function finiteNumber(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return NaN;
  const text = cleanText(value).replace(/,/g, '');
  return text ? Number(text) : NaN;
}

function firstNumber(record, fields) {
  for (const key of fields) {
    const value = finiteNumber(record[key]);
    if (Number.isFinite(value)) return value;
  }
  return NaN;
}

export function normalizeDate(value) {
  const text = cleanText(value);
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  const formatted = compact ? `${compact[1]}-${compact[2]}-${compact[3]}` : text;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(formatted);
  if (!match) return formatted;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  const test = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(test.getTime()) && test.toISOString().slice(0, 10) === date ? date : formatted;
}

export function normalizeAlliance(value) {
  const text = cleanText(value);
  const lower = text.toLowerCase().replace(/[\s_-]+/g, '');
  if (!lower || ['none', 'noalliance', 'unaffiliated', 'independent', 'n/a', 'na'].includes(lower)) return 'Unaffiliated';
  if (lower === 'star' || lower === 'staralliance') return 'Star Alliance';
  if (lower === 'skyteam') return 'SkyTeam';
  if (lower === 'oneworld') return 'oneworld';
  return text;
}

/** An explicit aircraft_make column takes priority over these ICAO-type hints. */
export function inferAircraftMake(value) {
  const type = cleanText(value).toUpperCase().replace(/[\s-]+/g, '');
  if (/^(AIRBUS|A[23][0-9A-Z]{2})/.test(type)) return 'Airbus';
  if (/^(MD\d|DC\d|MCDONNELL)/.test(type)) return 'McDonnell Douglas';
  if (/^(BOEING|B7[0-9A-Z]{2}|B[37][789]M|7\d\d)/.test(type)) return 'Boeing';
  if (/^(EMBRAER|ERJ|EMB|E[12]\d[0-9A-Z])/.test(type)) return 'Embraer';
  if (/^(CRJ|CL[68]|BOMBARDIER)/.test(type)) return 'Bombardier/MHIRJ';
  if (/^(ATR|AT[47]\d)/.test(type)) return 'ATR';
  if (/^(DHC|DH[8C]|Q4|DEHAVILLAND)/.test(type)) return 'De Havilland Canada';
  if (/^(COMAC|C909|C919|C929|ARJ)/.test(type)) return 'COMAC';
  if (/^(FOKKER|F[127][078])/i.test(type)) return 'Fokker';
  if (/^(SAAB|SF34|SB20)/.test(type)) return 'Saab';
  return 'Unknown';
}

export function validCoordinate(point) {
  return Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) &&
    Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90;
}

export function greatCircleMiles(from, to) {
  if (!validCoordinate(from) || !validCoordinate(to)) return NaN;
  const rad = Math.PI / 180;
  const lat1 = from[1] * rad;
  const lat2 = to[1] * rad;
  const deltaLat = lat2 - lat1;
  const deltaLon = (to[0] - from[0]) * rad;
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return EARTH_RADIUS_MILES * 2 * Math.atan2(Math.sqrt(Math.max(0, a)), Math.sqrt(Math.max(0, 1 - a)));
}

/** FNV-1a/64 gives deterministic identities without tying IDs to filtered array positions. */
export function stableHash(text) {
  let hash = 14695981039346656037n;
  for (const value of new TextEncoder().encode(String(text))) {
    hash ^= BigInt(value);
    hash = BigInt.asUintN(64, hash * 1099511628211n);
  }
  return hash.toString(16).padStart(16, '0');
}

export function safeHttpUrl(value) {
  try {
    const url = new URL(cleanText(value));
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

/**
 * Preserve one normalized record per valid source row. A repeated flight is not
 * deduplicated: it contributes to the flight count and mileage each time flown.
 * Alliance values remain those supplied in the historical flight data.
 */
export function normalizeFlights(raw) {
  if (!Array.isArray(raw)) throw new TypeError('data/routes.json must contain an array of flight records.');
  const diagnostics = [];
  const candidates = [];
  const explicitIds = new Map();

  raw.forEach((record, index) => {
    const rowNumber = index + 1;
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      diagnostics.push({ level: 'error', code: 'INVALID_RECORD', rowNumber, message: `Flight row ${rowNumber} is not an object and could not be plotted.` });
      return;
    }
    const origin = firstText(record, ['origin_iata', 'origin', 'Origin IATA']).toUpperCase();
    const destination = firstText(record, ['dest_iata', 'destination', 'dest', 'Destination IATA']).toUpperCase();
    const originCoord = [firstNumber(record, ['origin_lon', 'origin_lng', 'Origin Longitude']), firstNumber(record, ['origin_lat', 'Origin Latitude'])];
    const destinationCoord = [firstNumber(record, ['dest_lon', 'destination_lon', 'dest_lng', 'Destination Longitude']), firstNumber(record, ['dest_lat', 'destination_lat', 'Destination Latitude'])];
    if (!origin || !destination || !validCoordinate(originCoord) || !validCoordinate(destinationCoord)) {
      diagnostics.push({ level: 'error', code: 'INVALID_AIRPORT_COORDINATES', rowNumber, message: `Flight row ${rowNumber} (${origin || '?'} → ${destination || '?'}) needs valid airport codes and longitude/latitude coordinates.` });
      return;
    }
    const sourceId = firstText(record, ['flight_id', 'route_id', 'id', 'Flight ID']);
    if (sourceId) explicitIds.set(sourceId, (explicitIds.get(sourceId) || 0) + 1);
    const carrierCode = firstText(record, ['carrier_code', 'carrier', 'Carrier Code'], 'Unknown');
    const aircraftType = firstText(record, ['aircraft_type', 'aircraft', 'Aircraft Type'], 'Unknown');
    const date = normalizeDate(firstText(record, ['date', 'flight_date', 'Date']));
    const rawReview = firstText(record, ['review_url', 'youtube_url', 'video_url', 'Review URL', 'YouTube URL']);
    const reviewUrl = safeHttpUrl(rawReview);
    const suppliedMiles = firstNumber(record, ['route_miles', 'distance_miles', 'great_circle_miles', 'great_circle_distance_miles', 'gc_miles', 'distance_mi', 'miles', 'Route Miles', 'Distance Miles', 'Great Circle Miles']);
    const hasSuppliedMiles = Number.isFinite(suppliedMiles) && suppliedMiles >= 0;
    if (Number.isFinite(suppliedMiles) && suppliedMiles < 0) diagnostics.push({ level: 'warning', code: 'INVALID_MILEAGE', rowNumber, message: `Flight row ${rowNumber} has negative mileage; great-circle distance is used instead.` });
    const flight = {
      id: '', sourceId, rowNumber, date,
      year: firstText(record, ['year', 'Year'], /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 4) : 'Unknown'),
      carrier: firstText(record, ['carrier_name', 'airline', 'Carrier Name'], carrierCode),
      carrierCode,
      aircraftType,
      alliance: normalizeAlliance(firstText(record, ['carrier_alliance', 'airline_alliance', 'alliance', 'Carrier Alliance', 'Alliance'])),
      aircraftMake: firstText(record, ['aircraft_make', 'aircraft_manufacturer', 'make', 'Aircraft Make'], inferAircraftMake(aircraftType)),
      origin, destination, originCoord, destinationCoord,
      originName: firstText(record, ['origin_name', 'Origin Name'], origin),
      destinationName: firstText(record, ['dest_name', 'destination_name', 'Destination Name'], destination),
      originCity: firstText(record, ['origin_city']),
      destinationCity: firstText(record, ['dest_city', 'destination_city']),
      originCountry: firstText(record, ['origin_country']),
      destinationCountry: firstText(record, ['dest_country', 'destination_country']),
      miles: hasSuppliedMiles ? suppliedMiles : greatCircleMiles(originCoord, destinationCoord),
      mileageSource: hasSuppliedMiles ? 'supplied' : 'great-circle',
      flightNumber: firstText(record, ['flight_no', 'flight_number', 'flight', 'Flight No', 'Flight Number']),
      tail: firstText(record, ['tail', 'registration', 'tail_number']),
      reviewUrl,
      reviewTitle: firstText(record, ['review_title', 'video_title', 'Review Title'], 'Watch flight review'),
      reviewStatus: reviewUrl ? '' : rawReview,
      kmlFile: firstText(record, ['kml_file', 'kml_url', 'track_file', 'KML File', 'KML URL']),
      kmlKey: firstText(record, ['kml_key', 'kml_placemark', 'track_key', 'KML Key', 'KML Placemark']),
      routeKey: `${origin}→${destination}`,
      pairKey: [origin, destination].sort().join('↔'),
      geometrySource: 'great-circle'
    };
    candidates.push(flight);
  });

  const usedIds = new Map();
  for (const flight of candidates) {
    const identity = JSON.stringify([flight.date, flight.year, flight.carrierCode, flight.flightNumber, flight.origin, flight.destination, flight.aircraftType, flight.tail]);
    const hash = stableHash(identity);
    const base = flight.sourceId ? (explicitIds.get(flight.sourceId) > 1 ? `${flight.sourceId}--${hash}` : flight.sourceId) : `flight-${hash}`;
    const occurrence = (usedIds.get(base) || 0) + 1;
    usedIds.set(base, occurrence);
    flight.id = occurrence === 1 ? base : `${base}--${occurrence}`;
    if (flight.sourceId && explicitIds.get(flight.sourceId) > 1) diagnostics.push({ level: 'warning', code: 'DUPLICATE_FLIGHT_ID', flightId: flight.id, rowNumber: flight.rowNumber, message: `Source flight_id "${flight.sourceId}" is repeated; a stable suffix preserves this separate flight record.` });
    if (occurrence > 1) diagnostics.push({ level: 'warning', code: 'DUPLICATE_FLIGHT_RECORD', flightId: flight.id, rowNumber: flight.rowNumber, message: 'Another record has the same flight identity. Both records are retained in the totals; check whether this is an intentional duplicate.' });
    if (flight.reviewStatus && /^[a-z][a-z\d+.-]*:/i.test(flight.reviewStatus)) diagnostics.push({ level: 'warning', code: 'UNSUPPORTED_REVIEW_URL', flightId: flight.id, rowNumber: flight.rowNumber, message: 'This review link is not an http(s) URL and will be shown as text only.' });
  }
  return { flights: candidates, diagnostics, rawCount: raw.length };
}

export function filterFlights(flights, filters = {}) {
  const keys = ['year', 'carrier', 'aircraftType', 'alliance', 'aircraftMake'];
  return flights.filter(flight => keys.every(key => !filters[key] || flight[key] === filters[key]));
}

export function summarizeFlights(flights) {
  const routeKeys = new Set();
  const pairKeys = new Set();
  const airports = new Set();
  let miles = 0;
  for (const flight of flights) {
    routeKeys.add(flight.routeKey);
    pairKeys.add(flight.pairKey);
    airports.add(flight.origin);
    airports.add(flight.destination);
    if (Number.isFinite(flight.miles)) miles += flight.miles;
  }
  return { flightCount: flights.length, routeCount: routeKeys.size, pairCount: pairKeys.size, miles, airportCount: airports.size };
}

export function buildIndexes(flights) {
  const byId = new Map();
  const byRoute = new Map();
  const byPair = new Map();
  for (const flight of flights) {
    byId.set(flight.id, flight);
    if (!byRoute.has(flight.routeKey)) byRoute.set(flight.routeKey, []);
    if (!byPair.has(flight.pairKey)) byPair.set(flight.pairKey, []);
    byRoute.get(flight.routeKey).push(flight);
    byPair.get(flight.pairKey).push(flight);
  }
  return { byId, byRoute, byPair };
}
