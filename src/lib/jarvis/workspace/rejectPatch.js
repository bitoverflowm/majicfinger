/** Jarvis workspace commands accept typed fields only. */

const FORBIDDEN_KEYS = [
  "jsonPatch",
  "json_patch",
  "jsonpatch",
  "rfc6902",
  "ops",
  "patchOps",
  "arbitraryPatch",
];

export function arbitraryPatchProblem(args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return "";
  for (const key of FORBIDDEN_KEYS) {
    if (Object.prototype.hasOwnProperty.call(args, key)) {
      return "Arbitrary JSON patch is not accepted. Send typed field commands.";
    }
  }
  if (Array.isArray(args.patch) && args.patch.some((item) => item && typeof item === "object" && item.op && item.path)) {
    return "Arbitrary JSON patch is not accepted. Send typed field commands.";
  }
  if (args.patch && typeof args.patch === "object" && !Array.isArray(args.patch) && (args.patch.op || args.patch.path)) {
    return "Arbitrary JSON patch is not accepted. Send typed field commands.";
  }
  if (args.design && typeof args.design === "object" && !args.field && !args.fields && !args.role && !args.mapping && !args.type && !args.style) {
    return "Overwriting a whole chart config is not accepted. Send typed field commands.";
  }
  return "";
}
