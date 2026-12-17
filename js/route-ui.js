/** UI only: filtering, camera, and selection state are owned by main.js. */
const FILTERS = [
  { key: 'year', id: 'yearFilter', all: 'All years' },
  { key: 'carrier', id: 'carrierFilter', all: 'All carriers' },
  { key: 'aircraftType', id: 'aircraftFilter', all: 'All aircraft' },
  { key: 'alliance', id: 'allianceFilter', all: 'All alliances' },
  { key: 'aircraftMake', id: 'aircraftMakeFilter', all: 'All makes' },
];
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const SVG_NS = 'http://www.w3.org/2000/svg';

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = String(text);
  return element;
}

function countLabel(count, singular, plural = `${singular}s`) {
  return `${numberFormat.format(count)} ${count === 1 ? singular : plural}`;
}

/** Accept only fully specified HTTP(S) links from the flight data. */
export function safeReviewUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function formatFlightDate(flight) {
  const raw = String(flight.date || '').trim();
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  const dashed = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  const match = compact || dashed;
  if (match) {
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    // Invalid dates remain visible as supplied; do not silently roll into another month.
    if (date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3])) {
      return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
    }
  }
  return raw || String(flight.year || 'Date not recorded');
}

function flightSort(a, b) {
  const dateA = String(a.date || a.year || '').replace(/\D/g, '').slice(0, 8);
  const dateB = String(b.date || b.year || '').replace(/\D/g, '').slice(0, 8);
  return dateB.localeCompare(dateA) || collator.compare(a.flightNumber || '', b.flightNumber || '') || collator.compare(a.id || '', b.id || '');
}

function geometrySource(flight, geometryById) {
  let item;
  if (geometryById instanceof Map) item = geometryById.get(flight.id);
  else if (geometryById && typeof geometryById === 'object') item = geometryById[flight.id];
  const source = typeof item === 'string' ? item : item?.properties?.geometrySource || item?.geometrySource || item?.source;
  return String(source || flight.geometrySource || '').toLowerCase();
}

function externalLinkIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M7 1h4v4M11 1 5 7M5 2H2v8h8V7');
  svg.append(path);
  return svg;
}

/**
 * callbacks:
 * onFilter(filters, changedKey), onResetFilters(), onResetView(),
 * onToggleRotation(desiredBoolean), onCloseSelection(), onBrowseRoutes(),
 * onChoosePair(pairKey), onChooseFlight(flightId).
 */
export function createUI(callbacks = {}) {
  const get = id => document.getElementById(id);
  // Validate required markup once, before event listeners or data rendering.
  // The alliance legend is decorative and intentionally optional.
  const requiredIds = [
    ...FILTERS.map(field => field.id),
    'map', 'mapStage', 'resetFilters', 'emptyResetFilters', 'resetView',
    'toggleRotation', 'rotationLabel', 'browseRoutes', 'closeDetails',
    'detailsPanel', 'detailsHeading', 'detailsEyebrow', 'detailsContent',
    'routeCount', 'flightCount', 'mileageCounter', 'summaryAnnouncement',
    'emptyState', 'mapStatus', 'loading', 'loadingText', 'error', 'errorMessage'
  ];
  const missingIds = requiredIds.filter(id => !get(id));
  if (missingIds.length) {
    throw new Error(`The page is missing required elements: ${missingIds.map(id => `#${id}`).join(', ')}. Upload index.html and the complete js folder from the same release, then reload.`);
  }
  const selects = new Map(FILTERS.map(field => [field.key, get(field.id)]));
  const panel = get('detailsPanel');
  const heading = get('detailsHeading');
  const content = get('detailsContent');
  let rotating = false;
  let activePair = null;
  let previousFocus = null;
  let lastMileageText = '';

  function getFilters() {
    return Object.fromEntries([...selects].map(([key, select]) => [key, select.value]));
  }

  function updateFilterState() {
    for (const select of selects.values()) select.classList.toggle('has-filter', Boolean(select.value));
  }

  for (const [key, select] of selects) {
    select.addEventListener('change', () => {
      updateFilterState();
      callbacks.onFilter?.(getFilters(), key);
    });
  }
  get('resetFilters').addEventListener('click', () => callbacks.onResetFilters?.());
  get('emptyResetFilters').addEventListener('click', () => callbacks.onResetFilters?.());
  get('resetView').addEventListener('click', () => callbacks.onResetView?.());
  get('toggleRotation').addEventListener('click', () => callbacks.onToggleRotation?.(!rotating));
  get('browseRoutes').addEventListener('click', () => callbacks.onBrowseRoutes?.());
  get('closeDetails').addEventListener('click', () => callbacks.onCloseSelection?.());

  function populateFilters(flights) {
    for (const field of FILTERS) {
      const select = selects.get(field.key);
      const current = select.value;
      const values = [...new Set(flights.map(flight => String(flight[field.key] || '').trim()).filter(Boolean))];
      values.sort(field.key === 'year' ? (a, b) => collator.compare(b, a) : collator.compare);
      const fragment = document.createDocumentFragment();
      const all = node('option', null, field.all);
      all.value = '';
      fragment.append(all);
      for (const value of values) {
        const option = node('option', null, value);
        option.value = value;
        fragment.append(option);
      }
      select.replaceChildren(fragment);
      select.value = values.includes(current) ? current : '';
    }
    updateFilterState();
  }

  function resetFilters() {
    for (const select of selects.values()) select.value = '';
    updateFilterState();
  }

  function renderStats(summary, total = summary) {
    get('routeCount').textContent = `Showing ${numberFormat.format(summary.routeCount)} of ${numberFormat.format(total.routeCount)} routes`;
    get('flightCount').textContent = `${countLabel(summary.flightCount, 'flight')} · ${countLabel(summary.airportCount, 'airport')}`;
    const miles = Math.round(Number(summary.miles) || 0);
    const text = numberFormat.format(miles);
    const counter = get('mileageCounter');
    counter.setAttribute('aria-label', `${text} miles flown`);
    if (lastMileageText !== text) {
      const fragment = document.createDocumentFragment();
      [...text].forEach((character, index) => {
        const cell = node('span', 'splitflap-char', character);
        cell.setAttribute('aria-hidden', 'true');
        if (character === ',') cell.classList.add('is-separator');
        else if (lastMileageText[index] !== character) {
          cell.classList.add('is-new');
          cell.style.animationDelay = `${Math.min(index * 18, 130)}ms`;
        }
        fragment.append(cell);
      });
      counter.replaceChildren(fragment);
      lastMileageText = text;
    }
    get('summaryAnnouncement').textContent = `${countLabel(summary.routeCount, 'directional route')}, ${countLabel(summary.flightCount, 'flight')}, ${text} miles flown.`;
    get('emptyState').hidden = summary.flightCount > 0;
  }

  /** Alliance entries are {label, color}; every route uses a solid line. */
  function renderLegend({ alliances = [] } = {}) {
    const colors = get('allianceLegend');
    if (!colors) return;
    colors.replaceChildren();
    for (const entry of alliances) {
      const item = node('span', 'legend-item');
      const swatch = node('span', 'legend-swatch');
      swatch.style.backgroundColor = entry.color || '#5b6d78';
      swatch.setAttribute('aria-hidden', 'true');
      item.append(swatch, document.createTextNode(entry.label || entry.name || 'Unknown'));
      colors.append(item);
    }
  }

  function openPanel(title, eyebrow, { focus = true } = {}) {
    if (panel.hidden) previousFocus = document.activeElement;
    panel.hidden = false;
    heading.textContent = title;
    get('detailsEyebrow').textContent = eyebrow;
    if (focus) heading.focus({ preventScroll: true });
  }

  function createFlightCard(flight, isMatching, selectedFlightId, geometryById) {
    const li = node('li', 'flight-card');
    li.dataset.flightId = flight.id;
    if (!isMatching) li.classList.add('is-outside');
    if (flight.id === selectedFlightId) li.classList.add('is-selected');
    const top = node('div', 'flight-topline');
    const number = node('strong', 'flight-number', flight.flightNumber || `${flight.origin} → ${flight.destination}`);
    const date = node('span', 'flight-date', formatFlightDate(flight));
    top.append(number, date);
    li.append(top, node('p', 'flight-carrier', flight.carrier || 'Carrier not recorded'));
    const metadata = [flight.aircraftType || 'Aircraft not recorded', flight.alliance || 'Alliance not recorded'];
    if (Number.isFinite(Number(flight.miles))) metadata.push(`${numberFormat.format(flight.miles)} mi`);
    li.append(node('p', 'flight-meta', metadata.join(' · ')));

    const source = geometrySource(flight, geometryById);
    const recorded = source.includes('kml') || source.includes('recorded');
    const sourceLabel = source ? (recorded ? 'Recorded track' : 'Great-circle estimate') : 'Route path';
    const path = node('p', `flight-path${recorded ? ' is-recorded' : ''}`, sourceLabel);
    li.append(path);

    const actions = node('div', 'flight-actions');
    if (isMatching && callbacks.onChooseFlight) {
      const trackButton = node('button', 'button track-button', flight.id === selectedFlightId ? 'Track highlighted' : 'Highlight flight');
      trackButton.type = 'button';
      trackButton.dataset.highlightFlight = flight.id;
      trackButton.setAttribute('aria-pressed', String(flight.id === selectedFlightId));
      trackButton.addEventListener('click', () => callbacks.onChooseFlight(flight.id));
      actions.append(trackButton);
    }
    const reviewUrl = safeReviewUrl(flight.reviewUrl);
    if (reviewUrl) {
      const link = node('a', 'flight-review', flight.reviewTitle || 'Watch flight review');
      link.href = reviewUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', `${flight.reviewTitle || 'Watch flight review'} for ${flight.flightNumber || `${flight.origin} to ${flight.destination}`} — opens in a new tab`);
      link.append(externalLinkIcon());
      actions.append(link);
    }
    if (actions.childNodes.length) li.append(actions);
    const reviewStatus = flight.reviewStatus || (!reviewUrl && flight.reviewUrl ? flight.reviewUrl : '');
    if (reviewStatus && /coming soon|not reviewed/i.test(reviewStatus)) li.append(node('p', 'review-status', reviewStatus));
    if (!isMatching) li.append(node('span', 'outside-badge', 'Outside current filters'));
    return li;
  }

  /**
   * Show every historical flight in this airport pair, grouped by direction.
   * matchedIds marks the subset included in the current filter totals.
   * geometryById may be a Map of features (or geometry source strings).
   */
  function showDetails({ pairKey, flights = [], matchedIds, selectedFlightId = null, geometryById } = {}) {
    const matching = matchedIds instanceof Set ? matchedIds : new Set(matchedIds || flights.map(flight => flight.id));
    const preserveScroll = activePair === pairKey && !panel.hidden;
    const scrollTop = preserveScroll ? content.scrollTop : 0;
    const contentHadFocus = content.contains(document.activeElement);
    const focusedFlightId = document.activeElement?.dataset?.highlightFlight;
    activePair = pairKey;
    const codes = [...new Set(flights.flatMap(flight => [flight.origin, flight.destination]).filter(Boolean))].sort(collator.compare);
    openPanel(codes.join(' ↔ ') || pairKey || 'Route flights', 'Flight history', { focus: !preserveScroll });
    const fragment = document.createDocumentFragment();
    const matchingCount = flights.filter(flight => matching.has(flight.id)).length;
    fragment.append(node('p', 'detail-summary', `${countLabel(flights.length, 'flight')} in this history · ${numberFormat.format(matchingCount)} match your filters`));
    fragment.append(node('p', 'detail-note', 'All recorded flights are listed by direction. Routes on the globe follow your filters. Close with × or Escape.'));
    if (selectedFlightId && callbacks.onChooseFlight && matchingCount > 0) {
      const allFlightsButton = node('button', 'button all-flights-button', 'Show all matching flights');
      allFlightsButton.type = 'button';
      allFlightsButton.addEventListener('click', () => callbacks.onChooseFlight(null));
      fragment.append(allFlightsButton);
    }
    const airportNames = new Map();
    for (const flight of flights) {
      if (flight.origin) airportNames.set(flight.origin, flight.originName || flight.origin);
      if (flight.destination) airportNames.set(flight.destination, flight.destinationName || flight.destination);
    }
    if (airportNames.size) {
      const airports = node('div', 'detail-airports');
      for (const code of codes) {
        const row = node('div', 'airport-detail');
        row.append(node('strong', null, code), node('span', null, airportNames.get(code)));
        airports.append(row);
      }
      fragment.append(airports);
    }
    const directions = new Map();
    for (const flight of flights) {
      const key = flight.routeKey || `${flight.origin}→${flight.destination}`;
      if (!directions.has(key)) directions.set(key, []);
      directions.get(key).push(flight);
    }
    for (const [, directionFlights] of [...directions].sort(([a], [b]) => collator.compare(a, b))) {
      const first = directionFlights[0];
      const section = node('section', 'direction-block');
      const title = node('h3', 'direction-heading', `${first.origin} → ${first.destination}`);
      title.append(node('span', null, countLabel(directionFlights.length, 'flight')));
      const list = node('ol', 'flight-list');
      for (const flight of [...directionFlights].sort(flightSort)) list.append(createFlightCard(flight, matching.has(flight.id), selectedFlightId, geometryById));
      section.append(title, list);
      fragment.append(section);
    }
    if (!flights.length) fragment.append(node('p', 'detail-note', 'No flight records are available for this route.'));
    content.replaceChildren(fragment);
    content.scrollTop = scrollTop;
    if (preserveScroll && contentHadFocus) {
      const replacement = focusedFlightId && [...content.querySelectorAll('[data-highlight-flight]')].find(button => button.dataset.highlightFlight === focusedFlightId);
      (replacement || heading).focus({ preventScroll: true });
    }
  }

  /** candidates: [{pairKey, label, flightCount, matchingCount}]. */
  function showChooser(candidates = [], options = {}) {
    const onChoose = typeof options === 'function' ? options : options.onChoose || callbacks.onChoosePair;
    const title = typeof options === 'object' && options.title ? options.title : 'Choose a route';
    const browse = Boolean(typeof options === 'object' && options.browse);
    activePair = null;
    openPanel(title, browse ? 'Explore flight history' : 'Routes in this area');
    const fragment = document.createDocumentFragment();
    fragment.append(node('p', 'detail-note', browse ? 'Select an airport pair to see its flight history in both directions.' : 'These routes are close together. Choose an airport pair to see every flight in both directions.'));
    const search = node('input', 'chooser-search');
    search.type = 'search';
    search.placeholder = 'Search airport code or route';
    search.setAttribute('aria-label', 'Search route list');
    if (candidates.length > 7 || browse) fragment.append(search);
    const list = node('ul', 'route-choices');
    const empty = node('p', 'chooser-empty', 'No routes match this search.');
    empty.hidden = true;
    const sorted = [...candidates].sort((a, b) => collator.compare(a.label || a.pairKey, b.label || b.pairKey));
    const renderChoices = () => {
      list.replaceChildren();
      const query = search.value.toLowerCase().trim();
      const filtered = sorted.filter(candidate => `${candidate.label || ''} ${candidate.pairKey || ''} ${candidate.searchText || ''}`.toLowerCase().includes(query));
      for (const candidate of filtered) {
        const li = node('li');
        const button = node('button', 'route-choice');
        button.type = 'button';
        button.dataset.pairKey = candidate.pairKey;
        const text = node('span', 'choice-text');
        const label = candidate.label || String(candidate.pairKey || '').replace(/[|~]/g, ' ↔ ');
        text.append(node('span', 'choice-label', label));
        const matches = candidate.matchingCount ?? candidate.flightCount ?? 0;
        let sublabel = `${countLabel(matches, 'matching flight')}`;
        if (candidate.flightCount !== undefined && candidate.flightCount !== matches) sublabel += ` · ${numberFormat.format(candidate.flightCount)} in history`;
        text.append(node('span', 'choice-count', sublabel));
        const arrow = node('span', 'choice-arrow', '›');
        arrow.setAttribute('aria-hidden', 'true');
        button.append(text, arrow);
        button.addEventListener('click', () => onChoose?.(candidate.pairKey));
        li.append(button);
        list.append(li);
      }
      empty.hidden = filtered.length > 0;
    };
    search.addEventListener('input', renderChoices);
    renderChoices();
    fragment.append(list, empty);
    content.replaceChildren(fragment);
    content.scrollTop = 0;
  }

  function clearSelection({ restoreFocus = false } = {}) {
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    activePair = null;
    content.replaceChildren();
    if ((restoreFocus || hadFocus) && previousFocus?.isConnected && typeof previousFocus.focus === 'function') previousFocus.focus({ preventScroll: true });
  }

  function setStatus(text, type = 'info') {
    const status = get('mapStatus');
    status.textContent = text || '';
    status.dataset.type = type;
  }

  function setRotation(enabled, reason = '') {
    rotating = Boolean(enabled);
    const button = get('toggleRotation');
    button.setAttribute('aria-pressed', String(rotating));
    get('rotationLabel').textContent = rotating ? 'Pause rotation' : 'Rotate globe';
    button.title = reason || (rotating ? 'Stop automatic globe rotation' : 'Start automatic globe rotation');
  }

  function setBusy(message) {
    get('loading').hidden = !message;
    get('mapStage').setAttribute('aria-busy', String(Boolean(message)));
    if (message) get('loadingText').textContent = message;
  }

  function showError(message) {
    setBusy(null);
    get('errorMessage').textContent = String(message || 'An unexpected error prevented the globe from loading.');
    get('error').hidden = false;
    setStatus('The globe could not load. See the message in the map area.', 'error');
  }

  function clearError() { get('error').hidden = true; }

  return {
    populateFilters, getFilters, resetFilters, renderStats, renderLegend,
    showDetails, showChooser, clearSelection, setStatus, setRotation,
    setBusy, showError, clearError,
  };
}

/** Small hover preview. Clicked selections use the persistent history panel. */
export function createHoverContent({ flights = [], pairKey = '', moreRoutes = 0 } = {}) {
  const element = node('div');
  const codes = [...new Set(flights.flatMap(flight => [flight.origin, flight.destination]).filter(Boolean))].sort(collator.compare);
  element.append(node('p', 'hover-title', codes.join(' ↔ ') || pairKey));
  if (flights.length === 1) {
    const flight = flights[0];
    element.append(node('p', 'hover-detail', [flight.carrier, flight.flightNumber].filter(Boolean).join(' · ')));
    element.append(node('p', 'hover-detail', [formatFlightDate(flight), flight.aircraftType, flight.alliance].filter(Boolean).join(' · ')));
  } else {
    element.append(node('p', 'hover-detail', countLabel(flights.length, 'matching flight')));
    const alliances = [...new Set(flights.map(flight => flight.alliance).filter(Boolean))];
    if (alliances.length) element.append(node('p', 'hover-detail', alliances.join(' · ')));
  }
  element.append(node('p', 'hover-hint', moreRoutes > 0 ? `Click to choose from ${numberFormat.format(moreRoutes + 1)} nearby routes` : 'Click for flight history and reviews'));
  return element;
}
