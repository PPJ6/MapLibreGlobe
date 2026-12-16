#!/usr/bin/env python3
"""Audit local flight data and KML references without changing either.

Creates DATA_REVIEW.md and data-audit.json beside index.html. Python 3 standard
library only. The browser uses the same 2-day and 200-km matching defaults.
"""

import argparse
import collections
import datetime as dt
import json
import math
from pathlib import Path
import re
import urllib.parse
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
RADIUS_MILES = 3958.7613


def text(value):
    return "" if value is None else str(value).strip()


def number(value):
    try:
        return float(text(value).replace(",", ""))
    except (TypeError, ValueError):
        return math.nan


def valid_coordinate(point):
    return len(point) >= 2 and all(math.isfinite(value) for value in point[:2]) and abs(point[0]) <= 180 and abs(point[1]) <= 90


def distance(from_point, to_point):
    lon1, lat1, lon2, lat2 = (math.radians(value) for value in (*from_point[:2], *to_point[:2]))
    a = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return RADIUS_MILES * 2 * math.atan2(math.sqrt(max(0, a)), math.sqrt(max(0, 1 - a)))


def date_value(value):
    value = text(value)
    if re.fullmatch(r"\d{8}", value):
        value = f"{value[:4]}-{value[4:6]}-{value[6:8]}"
    try:
        return dt.date.fromisoformat(value[:10])
    except ValueError:
        return None


def embedded_date(value):
    match = re.search(r"(?:^|[^\d])(\d{4}-\d{2}-\d{2})(?!\d)", value)
    return date_value(match[1]) if match else None


def segments(values):
    result, current = [], []
    for value in values:
        if valid_coordinate(value):
            if not current or current[-1] != value:
                current.append(value)
        else:
            if len(current) >= 2:
                result.append(current)
            current = []
    if len(current) >= 2:
        result.append(current)
    return result


def read_kml(path):
    document = ET.parse(path).getroot()
    tracks = []
    for placemark in document.findall(".//{*}Placemark"):
        lines = []
        for element in placemark.findall(".//{*}LineString"):
            values = [[number(value) for value in item.split(",")[:2]] for item in (element.findtext("{*}coordinates") or "").split()]
            lines.extend(segments(values))
        for element in placemark.findall(".//{*}Track"):
            values = [[number(value) for value in text(item.text).split()[:2]] for item in element.findall("{*}coord")]
            lines.extend(segments(values))
        if not lines:
            continue
        name = text(placemark.findtext("{*}name"))
        keys = [name, text(placemark.attrib.get("id"))]
        keys.extend(text(item.findtext("{*}value")) for item in placemark.findall(".//{*}Data"))
        keys.extend(text(item.text) for item in placemark.findall(".//{*}SimpleData"))
        timestamp = placemark.findtext(".//{*}TimeStamp/{*}when") or placemark.findtext(".//{*}Track/{*}when") or placemark.findtext(".//{*}TimeSpan/{*}begin")
        tracks.append({"name": name, "keys": list(dict.fromkeys(key for key in keys if key)), "timestamp": text(timestamp), "lines": lines})
    if not tracks:
        raise ValueError("No usable LineString or gx:Track geometry")
    return tracks


def normalized_key(value):
    return " ".join(value.split()).casefold()


def airline_alliance(value):
    compact = re.sub(r"[\s_-]", "", text(value).lower())
    return {"": "Unaffiliated", "independent": "Unaffiliated", "none": "Unaffiliated", "unaffiliated": "Unaffiliated", "noalliance": "Unaffiliated", "n/a": "Unaffiliated", "na": "Unaffiliated", "star": "Star Alliance", "staralliance": "Star Alliance", "oneworld": "oneworld", "skyteam": "SkyTeam"}.get(compact, text(value))


def audit(root, date_tolerance=2, endpoint_tolerance=200):
    rows = json.loads((root / "data/routes.json").read_text(encoding="utf-8-sig"))
    if not isinstance(rows, list):
        raise ValueError("data/routes.json is not an array")
    valid, invalid = [], []
    for row_number, record in enumerate(rows, 1):
        from_point = [number(record.get("origin_lon")), number(record.get("origin_lat"))]
        to_point = [number(record.get("dest_lon")), number(record.get("dest_lat"))]
        if not record.get("origin_iata") or not record.get("dest_iata") or not valid_coordinate(from_point) or not valid_coordinate(to_point):
            invalid.append({"row": row_number, "reason": "Missing airport code or invalid airport coordinates"})
            continue
        valid.append((row_number, record, from_point, to_point))
    referenced = sorted({text(record.get("kml_file")) for _, record, _, _ in valid if record.get("kml_file")})
    files, file_errors = {}, {}
    for name in referenced:
        try:
            path = (root / name).resolve()
            if not path.is_relative_to(root.resolve()):
                raise ValueError("File is outside the package folder")
            files[name] = read_kml(path)
        except (OSError, ET.ParseError, ValueError) as error:
            file_errors[name] = str(error)
    pairs, directed, airports = set(), set(), set()
    mileage, supplied_mileage = 0.0, 0
    unavailable, rejected, notes, matches = [], [], [], []
    identities = collections.defaultdict(list)
    review_statuses = collections.Counter()
    review_links = 0
    for row_number, record, from_point, to_point in valid:
        origin, destination = text(record["origin_iata"]).upper(), text(record["dest_iata"]).upper()
        pairs.add(tuple(sorted((origin, destination))))
        directed.add((origin, destination))
        airports.update((origin, destination))
        supplied = math.nan
        for field in ("route_miles", "distance_miles", "great_circle_miles", "great_circle_distance_miles", "gc_miles", "distance_mi", "miles", "Route Miles", "Distance Miles", "Great Circle Miles"):
            value = number(record.get(field))
            if math.isfinite(value):
                supplied = value
                break
        if math.isfinite(supplied) and supplied >= 0:
            mileage += supplied
            supplied_mileage += 1
        else:
            mileage += distance(from_point, to_point)
        source_id = text(record.get("flight_id"))
        if source_id:
            identities[source_id].append(row_number)
        review = text(record.get("review_url"))
        parsed_url = urllib.parse.urlparse(review)
        if parsed_url.scheme in ("https", "http") and parsed_url.netloc:
            review_links += 1
        elif review:
            review_statuses[review] += 1
        file, key = text(record.get("kml_file")), text(record.get("kml_key"))
        if not file:
            continue
        record_date = date_value(record.get("date"))
        item = {"row": row_number, "date": record_date.isoformat() if record_date else text(record.get("date")), "flight": text(record.get("flight_no")), "origin": origin, "destination": destination, "file": file, "key": key}
        if file in file_errors:
            unavailable.append({**item, "reason": "KML file unavailable", "code": "KML_FILE_UNAVAILABLE", "detail": file_errors[file]})
            continue
        candidates = [track for track in files[file] if key in track["keys"]] if key else (files[file] if len(files[file]) == 1 else [])
        if key and not candidates:
            candidates = [track for track in files[file] if normalized_key(key) in [normalized_key(candidate) for candidate in track["keys"]]]
        if len(candidates) != 1:
            unavailable.append({**item, "reason": "KML key is ambiguous" if candidates else ("KML key not found" if key else "KML key required"), "code": "KML_AMBIGUOUS_KEY" if candidates else ("KML_KEY_NOT_FOUND" if key else "KML_KEY_REQUIRED")})
            continue
        track = candidates[0]
        timestamp_date = date_value(track["timestamp"])
        key_date = embedded_date(key) or embedded_date(track["name"])
        comparison_date = timestamp_date or key_date
        reasons = []
        if key_date and timestamp_date and key_date != timestamp_date:
            notes.append({**item, "code": "KML_LABEL_DATE_MISMATCH", "detail": f"Label date {key_date} differs from TimeStamp {timestamp_date}; TimeStamp takes precedence."})
        if record_date and comparison_date:
            offset = (comparison_date - record_date).days
            if abs(offset) > date_tolerance:
                reasons.append({"code": "KML_DATE_MISMATCH", "detail": f"Flight date {record_date}; KML TimeStamp/date {comparison_date} ({abs(offset)} days apart)."})
            elif offset:
                notes.append({**item, "code": "KML_DATE_OFFSET", "detail": f"KML date {comparison_date} differs by {abs(offset)} day(s), within the {date_tolerance}-day tolerance."})
        first, last = track["lines"][0][0], track["lines"][-1][-1]
        forward_km = max(distance(first, from_point), distance(last, to_point)) * 1.609344
        reverse_km = max(distance(last, from_point), distance(first, to_point)) * 1.609344
        if min(forward_km, reverse_km) > endpoint_tolerance:
            reasons.append({"code": "KML_ENDPOINT_MISMATCH", "detail": f"Endpoints differ by at least {min(forward_km, reverse_km):.1f} km; tolerance is {endpoint_tolerance} km."})
        elif reverse_km + 1 < forward_km:
            notes.append({**item, "code": "KML_REVERSED_COORDINATES", "detail": "Track coordinates run opposite the CSV airport direction. Surface geometry is preserved; verify the reference if unexpected."})
        number_in_record = re.search(r"\d+", item["flight"])
        number_in_key = re.match(r"[A-Za-z]+(\d+)", key or track["name"])
        if number_in_record and number_in_key and int(number_in_record[0]) != int(number_in_key[1]):
            notes.append({**item, "code": "KML_FLIGHT_NUMBER_MISMATCH", "detail": f"Flight number {item['flight']} differs from KML label {key}. Explicit mapping is retained if date and endpoints pass; verify the association."})
        if reasons:
            rejected.append({**item, "reason": "KML metadata needs review", "checks": reasons})
        else:
            matches.append(item)
    references = sum(bool(record.get("kml_file")) for _, record, _, _ in valid)
    return {
        "source": "data/routes.json and local data/kml/*.kml",
        "policy": {"dateToleranceDays": date_tolerance, "maxEndpointDistanceKm": endpoint_tolerance, "datePrecedence": "Placemark TimeStamp (or gx:Track time) before date embedded in kml_key/Placemark name", "distanceRadiusMiles": RADIUS_MILES, "mileage": "Sum every filtered flight row; supplied non-negative mileage first, airport great-circle distance otherwise. KML polyline length does not replace this value."},
        "summary": {"inputFlightRows": len(rows), "flightCount": len(valid), "routeCount": len(directed), "pairCount": len(pairs), "airportCount": len(airports), "miles": mileage, "suppliedMileageRows": supplied_mileage, "greatCircleMileageRows": len(valid) - supplied_mileage, "reviewLinks": review_links, "reviewStatuses": dict(review_statuses)},
        "kmlCoverage": {"referencedFlights": references, "referencedFiles": len(referenced), "loadedFiles": len(files), "usablePlacemarks": sum(len(tracks) for tracks in files.values()), "acceptedKmlFlights": len(matches), "greatCircleFlights": len(valid) - len(matches), "noKmlReference": len(valid) - references, "unavailableReferences": len(unavailable), "rejectedMetadata": len(rejected)},
        "invalidRecords": invalid,
        "duplicateFlightIds": [{"flightId": identity, "rows": indices} for identity, indices in identities.items() if len(indices) > 1],
        "unavailableTracks": unavailable,
        "rejectedTracks": rejected,
        "metadataNotes": notes,
        "acceptedTracks": matches,
    }


def md_cell(value):
    return text(value).replace("|", "\\|").replace("\n", " ")


def write_markdown(report, destination):
    summary, kml, policy = report["summary"], report["kmlCoverage"], report["policy"]
    lines = [
        "# Flight data review", "",
        "This report checks the supplied flight records against the supplied local KML files. It does not modify flight dates, airport pairs, identifiers, KML files, or review links. Row numbers count JSON flight records from 1; add 1 to find the corresponding CSV line because the CSV has a header.", "",
        "## Current totals", "",
        f"- **{summary['flightCount']:,} flight records**, **{summary['routeCount']:,} directional routes**, **{summary['pairCount']:,} airport pairs**, and **{summary['airportCount']:,} airports**.",
        f"- **{summary['miles']:,.0f} miles** displayed after rounding the summed total ({summary['miles']:.6f} before rounding). {summary['suppliedMileageRows']} records provide mileage; {summary['greatCircleMileageRows']} use airport great-circle distance.",
        f"- **{kml['acceptedKmlFlights']} flights use accepted KML tracks**; **{kml['greatCircleFlights']} use great-circle fallback**.",
        f"- Of {kml['referencedFlights']} KML references, {kml['unavailableReferences']} cannot be found or matched and {kml['rejectedMetadata']} fail the date/airport checks. {kml['noKmlReference']} flights have no KML reference.",
        f"- {summary['reviewLinks']} usable review links. Non-URL values are retained as text statuses: " + (", ".join(f"{value} × {count}" for value, count in summary["reviewStatuses"].items()) or "none") + ".", "",
        "## KML matching policy", "",
        "A flight uses the explicit `kml_file` and `kml_key` mapping. Keys match a Placemark name, id, or ExtendedData value, with case/whitespace normalization only if an exact match is absent. A wrong explicit key never substitutes the only unrelated track in a file. A missing key is acceptable only for a file with a single usable track.", "",
        f"The Placemark TimeStamp takes precedence over a date embedded in its label. A difference of up to **{policy['dateToleranceDays']} days** is allowed for UTC/local date differences and arrival/departure records; larger discrepancies use great-circle fallback. Both endpoints must match the recorded airport pair within **{policy['maxEndpointDistanceKm']} km** in at least one direction. These are conservative screening rules, not proof that a track belongs to a flight. Partial tracks ending far from an airport can be intentionally rejected by this rule; adjust the geometry options after reviewing such a record.", "",
        "The app retains reversed coordinate order because it does not change the surface path. The CSV remains authoritative for flight direction. Different flight numbers are flagged for review but do not override an explicit same-day, same-airport-pair mapping; codeshares or flight changes can explain them.", "",
        "## Missing files or unmatched keys", "",
        "Correct the `kml_file`/`kml_key` values or add the intended file. Until then these flight records remain selectable and counted, using great-circle fallback.", "",
        "| Row | Flight date | Flight | Route | Reason | KML file / key |", "|---:|---|---|---|---|---|",
    ]
    for item in report["unavailableTracks"]:
        lines.append(f"| {item['row']} | {item['date']} | {md_cell(item['flight'])} | {item['origin']} → {item['destination']} | {item['reason']} | `{md_cell(item['file'])}` / `{md_cell(item['key'])}` |")
    if not report["unavailableTracks"]:
        lines.append("| — | — | — | — | None | — |")
    lines.extend(["", "## Tracks rejected because their metadata needs review", "", "Verify the intended flight and its track before changing either record. The app does not guess a correction.", "", "| Row | Flight date | Flight | Route | KML key | Check that failed |", "|---:|---|---|---|---|---|"])
    for item in report["rejectedTracks"]:
        detail = " ".join(check["detail"] for check in item["checks"])
        lines.append(f"| {item['row']} | {item['date']} | {md_cell(item['flight'])} | {item['origin']} → {item['destination']} | `{md_cell(item['key'])}` | {md_cell(detail)} |")
    if not report["rejectedTracks"]:
        lines.append("| — | — | — | — | — | None |")
    lines.extend(["", "## Duplicate source flight identifiers", "", "The app preserves every record and assigns deterministic suffixes to repeated IDs. These suffixes prevent selection/highlight collisions; they do not merge or remove flights.", ""])
    for item in report["duplicateFlightIds"]:
        lines.append(f"- `{md_cell(item['flightId'])}` appears in flight rows {', '.join(map(str, item['rows']))}.")
    if not report["duplicateFlightIds"]:
        lines.append("No duplicate explicit flight IDs.")
    noteworthy = [item for item in report["metadataNotes"] if item["code"] != "KML_DATE_OFFSET"]
    lines.extend(["", "## Additional metadata to verify", "", "| Row | Route | KML key | Note |", "|---:|---|---|---|"])
    for item in noteworthy:
        lines.append(f"| {item['row']} | {item['origin']} → {item['destination']} | `{md_cell(item['key'])}` | {md_cell(item['detail'])} |")
    if not noteworthy:
        lines.append("| — | — | — | None |")
    offset_count = sum(item["code"] == "KML_DATE_OFFSET" for item in report["metadataNotes"])
    lines.extend(["", f"{offset_count} additional date offsets are within the configured tolerance and are listed in `data-audit.json`.", "", "## Maintaining these files", "", "1. Edit the already joined `routes_joined.csv` or use your existing airport join workflow to regenerate it. Keep each historical flight in its own row.", "2. Add KML files under `data/kml/`. Use a unique Placemark name/id for each flight and copy it into that row's `kml_key`.", "3. Run `python3 tools/csv_to_routes.py` from the package folder to regenerate `data/routes.json`.", "4. Run `python3 tools/audit_data.py` to refresh this report and its JSON counterpart.", "5. Test with a local HTTP server. Open `tests/data-checks.html` to run browser data/geometry checks, then check the globe and selection behavior.", "", "Aircraft make is inferred from ICAO aircraft types when the CSV does not have `aircraft_make`. Add that optional column for an explicit override. Historical alliance values are retained as supplied; the app does not update old flights to current airline memberships.", "", "Review placeholders such as `Coming soon!` stay as statuses. Only complete `http://` or `https://` review URLs become links. Mileage is counted per flight and stays independent of camera position or whether a KML track is available.", ""])
    destination.write_text("\n".join(lines), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT, help="Folder containing data/routes.json")
    parser.add_argument("--date-tolerance", type=int, default=2)
    parser.add_argument("--endpoint-km", type=float, default=200)
    args = parser.parse_args()
    try:
        report = audit(args.root, args.date_tolerance, args.endpoint_km)
        (args.root / "data-audit.json").write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        write_markdown(report, args.root / "DATA_REVIEW.md")
        print(json.dumps({"summary": report["summary"], "kmlCoverage": report["kmlCoverage"]}, indent=2))
        print("Wrote DATA_REVIEW.md and data-audit.json. Flight data and KML files were not changed.")
    except (OSError, ValueError, TypeError) as error:
        parser.exit(1, f"Audit failed: {error}\n")


if __name__ == "__main__":
    main()
