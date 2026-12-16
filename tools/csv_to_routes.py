#!/usr/bin/env python3
"""Convert an airport-joined CSV into the JSON consumed by the globe.

Run from the package folder: python3 tools/csv_to_routes.py
The input already includes airport coordinates. No third-party packages needed.
"""

import argparse
import csv
import json
import math
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
COORDINATES = ("origin_lat", "origin_lon", "dest_lat", "dest_lon")
REQUIRED = ("origin_iata", "dest_iata", *COORDINATES)
MILEAGE_FIELDS = ("route_miles", "distance_miles", "great_circle_miles", "great_circle_distance_miles", "gc_miles", "distance_mi", "miles")


def read_csv(path):
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            raise ValueError("The CSV has no header row.")
        reader.fieldnames = [name.strip() for name in reader.fieldnames]
        if len(set(reader.fieldnames)) != len(reader.fieldnames):
            raise ValueError("The CSV has duplicate column names.")
        missing = set(REQUIRED) - set(reader.fieldnames)
        if missing:
            raise ValueError("Missing required columns: " + ", ".join(sorted(missing)))
        records = []
        for row_number, source in enumerate(reader, start=2):
            if None in source:
                raise ValueError(f"CSV line {row_number} has more fields than the header. Quote values containing commas.")
            record = {key: (value.strip() if value is not None and value.strip() else None) for key, value in source.items()}
            if not any(record.values()):
                continue
            for field in ("origin_iata", "dest_iata"):
                if not record.get(field):
                    raise ValueError(f"CSV line {row_number} has no {field}.")
            for field in COORDINATES:
                try:
                    value = float((record.get(field) or "").replace(",", ""))
                except ValueError as error:
                    raise ValueError(f"CSV line {row_number}: {field} must be numeric.") from error
                limit = 90 if field.endswith("_lat") else 180
                if not math.isfinite(value) or abs(value) > limit:
                    raise ValueError(f"CSV line {row_number}: {field} is outside -{limit}…{limit}.")
                record[field] = value
            for field in MILEAGE_FIELDS:
                if record.get(field) is None:
                    continue
                try:
                    value = float(record[field].replace(",", ""))
                except ValueError as error:
                    raise ValueError(f"CSV line {row_number}: {field} must be numeric or blank.") from error
                if not math.isfinite(value) or value < 0:
                    raise ValueError(f"CSV line {row_number}: {field} must be non-negative or blank.")
                record[field] = value
            # Dates, years, IDs and flight numbers stay as strings. This preserves
            # YYYYMMDD values and leading zeroes, including KML keys.
            records.append(record)
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=ROOT / "routes_joined.csv")
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "routes.json")
    parser.add_argument("--check", action="store_true", help="Validate the CSV without writing any file.")
    args = parser.parse_args()
    try:
        records = read_csv(args.input)
        if args.check:
            print(f"CSV is valid: {len(records)} flight records. No file was changed.")
            return
        args.output.parent.mkdir(parents=True, exist_ok=True)
        temporary = args.output.with_suffix(args.output.suffix + ".tmp")
        temporary.write_text(json.dumps(records, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        temporary.replace(args.output)
        print(f"Wrote {len(records)} flight records to {args.output}")
        print("Refresh the browser, then run python3 tools/audit_data.py to check KML references.")
    except (OSError, ValueError) as error:
        parser.exit(1, f"Conversion failed: {error}\n")


if __name__ == "__main__":
    main()
