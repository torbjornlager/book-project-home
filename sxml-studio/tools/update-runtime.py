#!/usr/bin/env python3
"""Import a clean swi-wasm-node package, or verify Studio's unchanged vendored copy."""
from pathlib import Path
import argparse, hashlib, json, re, shutil
ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = 'https://github.com/torbjornlager/swi-wasm-node.git'
FILES = {
    'LICENSE': 'LICENSE',
    'third_party/LICENSE.txt': 'third_party/LICENSE.txt',
    **{name: 'web/' + name for name in ['swi_wasm_actor_worker.js', 'swipl-bundle.js', 'vendor/swi-wasm-node.js',
       'wasm/statechart_wasm.pl', 'wasm/statechart_wasm_exec.pl', 'wasm/statechart_wasm_model.pl',
       'wasm/statechart_wasm_runtime.pl', 'wasm/sxml_schema.pl', 'wasm/shared_db.pl']},
}
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def require(condition, message):
    if not condition:
        raise ValueError(message)
def read_manifest(path):
    manifest = json.loads(path.read_text())
    require(manifest.get('format') == 1 and manifest.get('name') == 'swi-wasm-node', 'Unexpected runtime package')
    source = manifest['source']
    require(source.get('repository') == REPOSITORY and source.get('dirty') is False, 'Only clean upstream packages may be pinned')
    require(re.fullmatch('[0-9a-f]{40}', source.get('revision', '')), 'Missing full upstream revision')
    return manifest
def verify():
    runtime = ROOT / 'runtime'
    pin = json.loads((runtime / 'upstream.json').read_text())
    manifest_path = runtime / 'upstream-manifest.json'
    require(digest(manifest_path) == pin['manifest_sha256'], 'Upstream manifest checksum differs')
    manifest = read_manifest(manifest_path)
    require(pin['source'] == manifest['source'] and pin['version'] == manifest['version'], 'Runtime source pin differs')
    require(pin['files'] == {target: manifest['files'][source] for target, source in FILES.items()}, 'Runtime file inventory differs')
    for name, checksum in pin['files'].items():
        path = runtime / name
        require(path.is_file() and not path.is_symlink() and digest(path) == checksum, 'Vendored runtime differs: ' + name)
    actual = {str(p.relative_to(runtime)) for p in (runtime / 'wasm').glob('*') if p.is_file()}
    require(actual == {name for name in FILES if name.startswith('wasm/')}, 'Unexpected runtime Prolog file')
    print('Verified swi-wasm-node ' + pin['version'] + ' at ' + pin['source']['revision'])
def update(package):
    manifest_path = package / 'manifest.json'
    manifest = read_manifest(manifest_path)
    # Check the complete artifact before changing any vendored file.
    actual = {p.relative_to(package).as_posix() for p in package.rglob('*') if p.is_file()}
    require(actual == set(manifest['files']) | {'manifest.json'}, 'Package inventory differs from its manifest')
    for name, checksum in manifest['files'].items():
        path = package / name
        require(not Path(name).is_absolute() and '..' not in Path(name).parts and not path.is_symlink()
                and path.resolve().is_relative_to(package), 'Escaping package path: ' + name)
        require(digest(path) == checksum, 'Package checksum differs: ' + name)
    pin = {'format': 1, 'version': manifest['version'], 'source': manifest['source'],
           'manifest_sha256': digest(manifest_path), 'files': {target: manifest['files'][source] for target, source in FILES.items()}}
    for target, source in FILES.items():
        path = ROOT / 'runtime' / target
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(package / source, path)
    shutil.copyfile(manifest_path, ROOT / 'runtime/upstream-manifest.json')
    (ROOT / 'runtime/upstream.json').write_text(json.dumps(pin, indent=2, sort_keys=True) + '\n')
    verify()
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, help='Import a clean package built by upstream tools/package_runtime.py')
    parser.add_argument('--verify', action='store_true', help='Verify the current vendored copy (default)')
    args = parser.parse_args()
    try:
        if args.package:
            update(args.package.resolve())
        else:
            verify()
    except (OSError, KeyError, ValueError) as error:
        parser.exit(1, 'Runtime verification: ' + str(error) + '\n')
if __name__ == '__main__':
    main()
