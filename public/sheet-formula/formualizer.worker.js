/**
 * Module worker host for Formualizer WASM.
 * Loaded from /sheet-formula/ (not webpack) so Next never parses the .wasm binary.
 * Uses esm.sh, which rewrites the bundler-target package for browsers.
 */
import "https://esm.sh/formualizer@0.17.0/worker-entry";
