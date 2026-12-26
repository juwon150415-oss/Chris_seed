# Third-party notices

## Tabler Core

- Project: https://github.com/tabler/tabler
- Website: https://tabler.io
- License: MIT
- Usage: UI stylesheet and JavaScript are loaded from jsDelivr CDN in `index.html`.

Copyright (c) Tabler contributors. The Tabler project is distributed under the MIT License.

## Namumark C parser and WebAssembly runtime

- Parser source: https://github.com/ShapeLayer/namumark
- Browser WASM builder and TypeScript loader: https://github.com/openNAMU/namumark-editor-ast-experimental
- License: MIT (including the upstream parser's additional cmark-derived notices).
- Usage: The GitHub Actions workflow builds the upstream parser into `assets/namumark/namumark.mjs` and `assets/namumark/namumark.wasm`. `namumark-wasm-adapter.js` loads the generated runtime. The existing JavaScript parser remains a compatibility fallback for include and app-specific macros.

Retain the upstream copyright and license notices when redistributing the parser or generated artifacts. See the upstream repositories' LICENSE files for the complete terms.
