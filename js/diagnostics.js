import { CONFIG } from './config.js?v=1.2.0';
import { normalizeFlights, summarizeFlights, buildIndexes } from './route-data.js?v=1.2.0';
import { prepareFlightGeometry } from './route-geometry.js?v=1.2.0';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const get = id => document.getElementById(id);
const baseUrl = new URL('../', import.meta.url);
let report = null;
let issueRows = [];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function setStatus(text, type = 'info') {
  get('status').textContent = text;
  get('status').dataset.type = type;
}

function renderIssues() {
  const level = get('levelFilter').value;
  const query = get('noticeSearch').value.trim().toLowerCase();
  const rows = issueRows.filter(row => (!level || row.issue.level === level) && (!query || row.search.includes(query)));
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const { issue, flight } = row;
    const tr = document.createElement('tr');
    const severity = document.createElement('td');
    const label = ['warning', 'error', 'info'].includes(issue.level) ? issue.level : 'info';
    severity.append(element('span', `badge ${label}`, label));
    const record = document.createElement('td');
    record.append(element('span', 'flight-label', flight ? `${flight.origin} → ${flight.destination}` : 'Source record'));
    const description = [flight?.flightNumber, flight?.date || flight?.year, issue.rowNumber ? `row ${issue.rowNumber}` : ''].filter(Boolean);
    record.append(element('span', 'subline', description.join(' · ')));
    const finding = document.createElement('td');
    finding.append(element('span', '', issue.message || issue.code || 'Data notice'));
    finding.append(element('span', 'code', issue.code || 'NOTICE'));
    if (issue.file) finding.append(element('span', 'code', `File: ${issue.file}`));
    if (issue.key) finding.append(element('span', 'code', `Key: ${issue.key}`));
    tr.append(severity, record, finding);
    fragment.append(tr);
  }
  get('issuesBody').replaceChildren(fragment);
  get('issuesTable').hidden = rows.length === 0;
  get('empty').hidden = rows.length > 0;
  get('empty').textContent = issueRows.length ? 'No notices match these filters.' : 'No data or KML notices were found.';
  get('noticeCount').textContent = `${number.format(rows.length)} of ${number.format(issueRows.length)} notices shown. One flight may have more than one notice.`;
}

function renderOutcomes(flights, stats) {
  const outcomes = new Map([['Recorded KML track', 0], ['No KML reference', 0]]);
  for (const flight of flights) {
    const key = flight.geometrySource === 'kml' ? 'Recorded KML track' : flight.geometryNote || 'Great-circle estimate';
    outcomes.set(key, (outcomes.get(key) || 0) + 1);
  }
  const fragment = document.createDocumentFragment();
  for (const [label, count] of outcomes) {
    const row = element('div', 'outcome');
    row.append(element('span', '', label), element('strong', '', number.format(count)));
    fragment.append(row);
  }
  get('pathOutcomes').replaceChildren(fragment);
  get('geometrySummary').textContent = `${number.format(stats.kmlCount)} recorded tracks + ${number.format(stats.greatCircleCount)} great-circle estimates = ${number.format(stats.flightCount)} flight paths. Loaded ${number.format(stats.loadedKmlFileCount)} of ${number.format(stats.kmlFileCount)} referenced KML files.`;
}

async function runCheck() {
  get('rerunCheck').disabled = true;
  get('downloadReport').disabled = true;
  report = null;
  issueRows = [];
  for (const id of ['flightMetric', 'routeMetric', 'kmlMetric', 'milesMetric']) get(id).textContent = '—';
  get('pathOutcomes').replaceChildren();
  get('geometrySummary').textContent = '';
  get('issuesBody').replaceChildren();
  get('issuesTable').hidden = true;
  get('empty').hidden = true;
  get('noticeCount').textContent = 'Checking CSV fields and KML references…';
  setStatus('Reading flight records…');
  try {
    if (!['http:', 'https:'].includes(location.protocol)) throw new Error('Open diagnostics.html through the local HTTP server or your published website.');
    const response = await fetch(new URL('data/routes.json', baseUrl), { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load data/routes.json (HTTP ${response.status}).`);
    const raw = await response.json();
    const normalized = normalizeFlights(raw);
    const { flights } = normalized;
    const geometry = await prepareFlightGeometry(flights, {
      ...CONFIG.kml,
      baseUrl,
      onProgress: ({ completed, total }) => setStatus(`Reading recorded tracks: ${completed} of ${total} KML files checked…`)
    });
    const totals = summarizeFlights(flights);
    const indexes = buildIndexes(flights);
    const byRow = new Map(flights.map(flight => [flight.rowNumber, flight]));
    const issues = [...normalized.diagnostics, ...geometry.diagnostics];
    const severity = { error: 0, warning: 1, info: 2 };
    issues.sort((a, b) => (severity[a.level] ?? 3) - (severity[b.level] ?? 3) || (a.rowNumber || 0) - (b.rowNumber || 0) || String(a.code).localeCompare(String(b.code)));
    issueRows = issues.map(issue => {
      const flight = indexes.byId.get(issue.flightId) || byRow.get(issue.rowNumber);
      const search = [issue.level, issue.code, issue.message, issue.rowNumber, issue.file, issue.key, flight?.date, flight?.flightNumber, flight?.origin, flight?.destination, flight?.carrier].filter(value => value !== undefined).join(' ').toLowerCase();
      return { issue, flight, search };
    });
    report = {
      generatedAt: new Date().toISOString(),
      source: 'data/routes.json',
      sourceRowCount: normalized.rawCount ?? raw.length,
      totals,
      geometry: geometry.stats,
      kmlValidation: { dateToleranceDays: 2, maxEndpointDistanceKm: 200, ...CONFIG.kml },
      notices: issues,
      flights: flights.map(flight => ({
        rowNumber: flight.rowNumber, id: flight.id, sourceId: flight.sourceId,
        date: flight.date, year: flight.year, flightNumber: flight.flightNumber,
        origin: flight.origin, destination: flight.destination, carrier: flight.carrier,
        geometrySource: flight.geometrySource, geometryNote: flight.geometryNote,
        kmlFile: flight.kmlFile, kmlKey: flight.kmlKey,
        miles: flight.miles, mileageSource: flight.mileageSource
      }))
    };
    get('flightMetric').textContent = number.format(totals.flightCount);
    get('routeMetric').textContent = number.format(totals.routeCount);
    get('kmlMetric').textContent = number.format(geometry.stats.kmlCount);
    get('milesMetric').textContent = number.format(totals.miles);
    renderOutcomes(flights, geometry.stats);
    renderIssues();
    const warnings = issues.filter(issue => issue.level === 'warning').length;
    const errors = issues.filter(issue => issue.level === 'error').length;
    const information = issues.length - warnings - errors;
    setStatus(`Check complete. ${number.format(totals.flightCount)} of ${number.format(raw.length)} flight records can be plotted. ${number.format(warnings)} warnings, ${number.format(errors)} errors, ${number.format(information)} information notices.`, errors ? 'error' : 'info');
    get('settingsNote').textContent = `Current KML settings: allow date offsets up to ${report.kmlValidation.dateToleranceDays} days and endpoint offsets up to ${report.kmlValidation.maxEndpointDistanceKm} km. These values are shared with the globe through js/config.js.`;
    get('downloadReport').disabled = false;
  } catch (error) {
    setStatus(error.message || String(error), 'error');
    get('noticeCount').textContent = 'The check could not finish. Correct the loading error above and run it again.';
  } finally {
    get('rerunCheck').disabled = false;
  }
}

get('levelFilter').addEventListener('change', renderIssues);
get('noticeSearch').addEventListener('input', renderIssues);
get('rerunCheck').addEventListener('click', runCheck);
get('downloadReport').addEventListener('click', () => {
  if (!report) return;
  const blob = new Blob([`${JSON.stringify(report, null, 2)}\n`], { type: 'application/json' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = 'flight-data-report.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
});

runCheck();
