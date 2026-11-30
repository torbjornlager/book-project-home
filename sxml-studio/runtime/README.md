# Pinned upstream runtime

This directory vendors the **unchanged runtime files** from
[swi-wasm-node](https://github.com/torbjornlager/swi-wasm-node), version **0.2.0**,
revision `c0dee823266663e8a7d45beee23596be65cbc535`.

`upstream.json` pins the source revision, package-manifest checksum and every
vendored runtime file. `upstream-manifest.json` is the original manifest from the
clean upstream package, including engine and native-schema provenance. The
CodeMirror files under `vendor/` are separate editor dependencies.

Do not patch these runtime files in Studio. Propose runtime changes upstream,
build a clean package, run upstream's packaged-runtime tests, then import it:

```sh
python3 tools/update-runtime.py --package /path/to/clean/swi-wasm-node-package
python3 tools/update-runtime.py --verify
```

The importer rejects development/dirty packages and verifies the entire package
before changing any file. Verification is also run by Studio's CI. After an
upgrade, update the runtime cache keys in `index.html` and `js/app.js`, run
Studio's tests, and check a real browser before publishing.

The runtime includes the execution-inspection hooks used by Studio: guard
results, fired-transition indices, datamodel snapshots, originating actors and
macrostep boundaries. Worker event completion uses the upstream reserved
`'$statechart_step'` acknowledgement protocol. Studio supplies presentation and
its example data separately: `examples/shared_db.pl` is passed through the
runtime's `sharedDatabaseUrl` host option. The runtime's own database stays empty.

The previous bundle was based on `82aac08` with local observation patches. Those
patches were reconciled upstream for 0.2.0; its native-algorithm equivalence check
retains the original algorithm hash and verifies that observation wrappers do
not change selection, priority or transition deduplication.
