# Namumark WASM integration

Chris_seed now has a reproducible GitHub Actions build for the upstream Namumark C parser.

## Build

The workflow `.github/workflows/build-namumark-wasm.yml` checks out the upstream
openNAMU experimental WASM builder and its `ShapeLayer/namumark` submodule,
installs Emscripten, compiles the parser, and publishes these generated files:

- `assets/namumark/namumark.mjs`
- `assets/namumark/namumark.wasm`

It runs on pushes to `main` and can also be started manually from the Actions tab.
Generated assets are committed by the workflow so a static GitHub Pages site can
serve them without a server-side runtime.

## Important integration status

This is the build and delivery layer, not a claim of full parser replacement.
The current app still uses its existing `namumark.js` adapter until the WASM
renderer has been checked against Chris_seed's document links, includes,
footnotes, categories, and safe-HTML rules. Do not remove that adapter until
those compatibility checks pass.

## Upstream

- Builder: https://github.com/openNAMU/namumark-editor-ast-experimental
- Parser: https://github.com/ShapeLayer/namumark

The builder repository declares an MIT license. Preserve upstream license and
copyright notices when redistributing its code or generated artifacts, and verify
the parser's own license in its upstream repository before modifying or
redistributing parser source.
