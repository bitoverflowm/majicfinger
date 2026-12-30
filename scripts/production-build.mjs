import { spawnSync } from "node:child_process";

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", env: process.env });
  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("node", ["scripts/sync-formualizer-vendor.mjs"]);
run("node", ["scripts/sync-jarvis-wakeword.mjs"]);
run("node", ["scripts/build-search-index.js"]);
// Compile needs the raised heap. Lint and typecheck run after this process
// exits so they are not stacked on the compiler inside an 8 GB machine.
run("node", ["--max-old-space-size=6144", "./node_modules/next/dist/bin/next", "build"]);
run("node", ["--max-old-space-size=2048", "./node_modules/next/dist/bin/next", "lint"]);
run("node", ["--max-old-space-size=4096", "./node_modules/typescript/bin/tsc", "--noEmit"]);
