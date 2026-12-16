# Flight data review

This report checks the supplied flight records against the supplied local KML files. It does not modify flight dates, airport pairs, identifiers, KML files, or review links. Row numbers count JSON flight records from 1; add 1 to find the corresponding CSV line because the CSV has a header.

## Current totals

- **226 flight records**, **181 directional routes**, **147 airport pairs**, and **82 airports**.
- **367,298 miles** displayed after rounding the summed total (367297.913998 before rounding). 5 records provide mileage; 221 use airport great-circle distance.
- **81 flights use accepted KML tracks**; **145 use great-circle fallback**.
- Of 99 KML references, 10 cannot be found or matched and 8 fail the date/airport checks. 127 flights have no KML reference.
- 67 usable review links. Non-URL values are retained as text statuses: Not reviewed × 7, Coming soon! × 11.

## KML matching policy

A flight uses the explicit `kml_file` and `kml_key` mapping. Keys match a Placemark name, id, or ExtendedData value, with case/whitespace normalization only if an exact match is absent. A wrong explicit key never substitutes the only unrelated track in a file. A missing key is acceptable only for a file with a single usable track.

The Placemark TimeStamp takes precedence over a date embedded in its label. A difference of up to **2 days** is allowed for UTC/local date differences and arrival/departure records; larger discrepancies use great-circle fallback. Both endpoints must match the recorded airport pair within **200 km** in at least one direction. These are conservative screening rules, not proof that a track belongs to a flight. Partial tracks ending far from an airport can be intentionally rejected by this rule; adjust the geometry options after reviewing such a record.

The app retains reversed coordinate order because it does not change the surface path. The CSV remains authoritative for flight direction. Different flight numbers are flagged for review but do not override an explicit same-day, same-airport-pair mapping; codeshares or flight changes can explain them.

## Missing files or unmatched keys

Correct the `kml_file`/`kml_key` values or add the intended file. Until then these flight records remain selectable and counted, using great-circle fallback.

| Row | Flight date | Flight | Route | Reason | KML file / key |
|---:|---|---|---|---|---|
| 100 | 2023-09-08 | DAL350 | DCA → LAX | KML file unavailable | `data/kml/DL350-31f26ed1-clean.kml` / `DAL350-2023-09-08` |
| 130 | 2024-09-13 | KQA101 | LHR → NBO | KML key not found | `data/kml/2024-KML.kml` / `KQ101-2024-09-14` |
| 131 | 2024-09-14 | KQA654 | NBO → KIS | KML key not found | `data/kml/2024-KML.kml` / `KQ654-2024-09-14` |
| 168 | 2025-06-01 | SQ877 | TPE → SIN | KML key not found | `data/kml/2025-KML.kml` / `SQ877-2025-06-01` |
| 169 | 2025-06-02 | TR870 | SIN → TPE | KML key not found | `data/kml/2025-KML.kml` / `TR870-2025-06-02` |
| 170 | 2025-06-02 | JX10 | TPE → ONT | KML key not found | `data/kml/2025-KML.kml` / `JX010-2025-06-03` |
| 210 | 2026-08-13 | DL712 | ATL → SAN | KML key not found | `data/kml/2026-KML.kml` / `DL712-2026-08-13` |
| 211 | 2026-08-17 | DL712 | SAN → ATL | KML key not found | `data/kml/2026-KML.kml` / `DL712-2026-08-17` |
| 224 | 2026-10-31 | CI53 | BNE → AKL | KML key not found | `data/kml/2026-KML.kml` / `CI53-2026-10-31` |
| 226 | 2026-11-01 | DL715 | LAX → ATL | KML key not found | `data/kml/2026-KML.kml` / `DL715-2026-11-01` |

## Tracks rejected because their metadata needs review

Verify the intended flight and its track before changing either record. The app does not guess a correction.

| Row | Flight date | Flight | Route | KML key | Check that failed |
|---:|---|---|---|---|---|
| 58 | 2021-06-14 | XE621 | SAN → LAS | `XE621-2023-12-03` | Flight date 2021-06-14; KML TimeStamp/date 2023-12-03 (902 days apart). |
| 85 | 2023-03-11 | DAL380 | LAX → DCA | `DL380-2023-07-07` | Flight date 2023-03-11; KML TimeStamp/date 2023-07-07 (118 days apart). |
| 119 | 2024-02-24 | DL611 | MSP → MEX | `DL611-2024-03-29` | Flight date 2024-02-24; KML TimeStamp/date 2024-03-29 (34 days apart). |
| 142 | 2024-12-04 | AAL2221 | ATL → LAX | `AA2221-2025-01-27` | Flight date 2024-12-04; KML TimeStamp/date 2025-01-27 (54 days apart). |
| 145 | 2024-12-08 | JST152 | AKL → BNE | `JQ152-2024-12-12` | Flight date 2024-12-08; KML TimeStamp/date 2024-12-12 (4 days apart). |
| 150 | 2025-02-15 | WS1029 | ATL → YEG | `WS1029-2025-01-27` | Flight date 2025-02-15; KML TimeStamp/date 2025-01-27 (19 days apart). |
| 155 | 2025-03-01 | LF3002 | BNA → TUP | `LF3002-2025-01-28` | Flight date 2025-03-01; KML TimeStamp/date 2025-01-28 (32 days apart). |
| 174 | 2025-06-29 | UX9045 | TFN → MAD | `UX9045-2025-07-29` | Flight date 2025-06-29; KML TimeStamp/date 2025-07-29 (30 days apart). |

## Duplicate source flight identifiers

The app preserves every record and assigns deterministic suffixes to repeated IDs. These suffixes prevent selection/highlight collisions; they do not merge or remove flights.

- `XE621-2023-12-03` appears in flight rows 58, 110.
- `DL380-2023-07-07` appears in flight rows 85, 96.

## Additional metadata to verify

| Row | Route | KML key | Note |
|---:|---|---|---|
| 85 | LAX → DCA | `DL380-2023-07-07` | Track coordinates run opposite the CSV airport direction. Surface geometry is preserved; verify the reference if unexpected. |
| 93 | GRU → LIM | `LA8004-2026-06-18` | Label date 2026-06-18 differs from TimeStamp 2023-06-18; TimeStamp takes precedence. |
| 97 | LAX → SAN | `DL4159-2023-07-07` | Label date 2023-07-07 differs from TimeStamp 2023-07-08; TimeStamp takes precedence. |
| 192 | ATL → ALB | `DL2389-2026-01-03` | Track coordinates run opposite the CSV airport direction. Surface geometry is preserved; verify the reference if unexpected. |
| 193 | ALB → ATL | `DL2389-2026-01-04` | Track coordinates run opposite the CSV airport direction. Surface geometry is preserved; verify the reference if unexpected. |
| 200 | LAS → ATL | `DL919-2026-03-01` | Track coordinates run opposite the CSV airport direction. Surface geometry is preserved; verify the reference if unexpected. |
| 200 | LAS → ATL | `DL919-2026-03-01` | Flight number DL417 differs from KML label DL919-2026-03-01. Explicit mapping is retained if date and endpoints pass; verify the association. |
| 206 | SGN → ICN | `KE476-2025-05-17` | Label date 2025-05-17 differs from TimeStamp 2026-05-17; TimeStamp takes precedence. |
| 220 | LAX → SYD | `DL41-2026-10-21` | Label date 2026-10-21 differs from TimeStamp 2026-10-22; TimeStamp takes precedence. |
| 221 | WSI → AKL | `NZ111-2026-10-26` | Track coordinates run opposite the CSV airport direction. Surface geometry is preserved; verify the reference if unexpected. |
| 222 | AKL → SYD | `NZ166-2026-10-26` | Label date 2026-10-26 differs from TimeStamp 2026-10-25; TimeStamp takes precedence. |
| 222 | AKL → SYD | `NZ166-2026-10-26` | Track coordinates run opposite the CSV airport direction. Surface geometry is preserved; verify the reference if unexpected. |

18 additional date offsets are within the configured tolerance and are listed in `data-audit.json`.

## Maintaining these files

1. Edit the already joined `routes_joined.csv` or use your existing airport join workflow to regenerate it. Keep each historical flight in its own row.
2. Add KML files under `data/kml/`. Use a unique Placemark name/id for each flight and copy it into that row's `kml_key`.
3. Run `python3 tools/csv_to_routes.py` from the package folder to regenerate `data/routes.json`.
4. Run `python3 tools/audit_data.py` to refresh this report and its JSON counterpart.
5. Test with a local HTTP server. Open `tests/data-checks.html` to run browser data/geometry checks, then check the globe and selection behavior.

Aircraft make is inferred from ICAO aircraft types when the CSV does not have `aircraft_make`. Add that optional column for an explicit override. Historical alliance values are retained as supplied; the app does not update old flights to current airline memberships.

Review placeholders such as `Coming soon!` stay as statuses. Only complete `http://` or `https://` review URLs become links. Mileage is counted per flight and stays independent of camera position or whether a KML track is available.
