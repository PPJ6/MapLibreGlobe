#!/usr/bin/env python3
"""Optional: bundle the pinned MapLibre engine locally. Requires only Python 3.

Run from anywhere: python3 tools/download_maplibre.py
Then set CONFIG.engine.mode to 'local' in js/config.js.
This downloads the official npm release and verifies its published integrity.
"""
import base64
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import sys
import tarfile
import urllib.error
import urllib.request

VERSION = '6.22.0'
ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'vendor' / 'maplibre'


def download(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'FlightAtlas-MapLibreSetup/1.0'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def main():
    metadata = json.loads(download(f'https://registry.npmjs.org/maplibre-gl/{VERSION}'))
    dist = metadata['dist']
    if not dist['tarball'].startswith('https://registry.npmjs.org/maplibre-gl/'):
        raise ValueError('Unexpected package download URL in npm metadata.')
    archive = download(dist['tarball'])
    integrity = dist.get('integrity', '')
    sha512 = next((part[7:] for part in integrity.split() if part.startswith('sha512-')), None)
    if not sha512:
        raise ValueError('npm metadata does not contain a SHA-512 integrity value.')
    actual = base64.b64encode(hashlib.sha512(archive).digest()).decode()
    if actual != sha512:
        raise ValueError('Package integrity check failed; no files have been written.')

    files = {}
    with tarfile.open(fileobj=io.BytesIO(archive), mode='r:gz') as package:
        for member in package:
            if not member.isfile():
                continue
            path = PurePosixPath(member.name)
            if '..' in path.parts or path.is_absolute():
                raise ValueError('Unexpected archive path.')
            if member.name.startswith('package/dist/'):
                relative = Path(*path.parts[2:])
            elif member.name in ('package/LICENSE.txt', 'package/LICENSE', 'package/package.json'):
                relative = Path(path.name)
            else:
                continue
            if relative.suffix == '.map':
                continue  # Source maps are optional and large.
            files[relative] = package.extractfile(member).read()
    required = [Path(name) for name in ('maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css')]
    if any(name not in files for name in required):
        raise ValueError('The release is missing expected MapLibre 6 files.')
    for relative, contents in files.items():
        output = TARGET / relative
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(contents)
    manifest = {
        'package': 'maplibre-gl', 'version': VERSION, 'integrity': integrity,
        'source': dist['tarball'],
        'files': {str(path): hashlib.sha256(content).hexdigest() for path, content in sorted(files.items())}
    }
    (TARGET / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Saved {len(files)} verified files to {TARGET}')
    print("Next: set engine.mode to 'local' in js/config.js, test, then upload the complete folder.")


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, urllib.error.URLError, tarfile.TarError) as error:
        print(f'MapLibre download failed: {error}', file=sys.stderr)
        raise SystemExit(1)
