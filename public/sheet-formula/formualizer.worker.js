/**
 * Module worker host for Formualizer WASM.
 * Loaded from /sheet-formula/ (not webpack) so Next never parses the .wasm binary.
 *
 * Serves the vendored npm package under /sheet-formula/vendor (same-origin).
 * Do not use esm.sh: its rewritten formualizer.mjs drops WASM start and runs
 * `(void 0)()` at module load — production "Uncaught TypeError: (void 0) is not a function".
 */
import "./vendor/dist/worker-entry.js";
