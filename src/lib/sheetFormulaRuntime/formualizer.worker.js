/**
 * Browser module worker host for Formualizer WASM.
 * Keeps spreadsheet evaluation off the UI thread (P0 requirement).
 */
import { attachWorkbookWorker } from "formualizer/worker";

await attachWorkbookWorker(self);
