import { readRepoFile } from "./repo.js";

export function extractRegisterToolNames(source) {
  const names = [];
  const seen = new Set();
  const pattern = /server\.registerTool\(\s*["']([^"']+)["']/g;
  for (const match of source.matchAll(pattern)) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    names.push(match[1]);
  }
  return names;
}

export function extractIntegrationsFromConfig(source) {
  const items = [];
  const handlerPattern = /clickHandler:\s*["']([^"']+)["']/g;
  const matches = [...source.matchAll(handlerPattern)];
  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].index ?? 0;
    const end = i + 1 < matches.length ? matches[i + 1].index ?? source.length : source.length;
    const block = source.slice(start, end);
    const liveMatch = block.match(/\blive:\s*(true|false)/);
    const live = liveMatch ? liveMatch[1] === "true" : false;
    const nameMatch = block.match(/\bname:\s*["']([^"']+)["']/);
    items.push({
      id: matches[i][1],
      name: nameMatch ? nameMatch[1] : matches[i][1],
      live,
      liveDeclared: Boolean(liveMatch),
    });
  }
  return items;
}

export function extractShellProducts(source) {
  const block = source.match(/export const SHELL_PRODUCTS = \[([\s\S]*?)\];/);
  if (!block) throw new Error("SHELL_PRODUCTS export not found in projectsShellLaunch.js");
  const products = [];
  const pattern = /\{\s*id:\s*["']([^"']+)["']\s*,\s*label:\s*["']([^"']+)["']\s*\}/g;
  for (const match of block[1].matchAll(pattern)) {
    products.push({ id: match[1], label: match[2] });
  }
  if (!products.length) throw new Error("SHELL_PRODUCTS is empty");
  return products;
}

export function extractObjectKeys(source, exportName) {
  const start = source.search(new RegExp(`export const ${exportName}\\s*=\\s*\\{`));
  if (start < 0) throw new Error(`${exportName} object export not found`);
  const brace = source.indexOf("{", start);
  let depth = 0;
  let end = brace;
  for (; end < source.length; end += 1) {
    if (source[end] === "{") depth += 1;
    else if (source[end] === "}") {
      depth -= 1;
      if (depth === 0) {
        end += 1;
        break;
      }
    }
  }
  const body = source.slice(brace + 1, end - 1);
  const keys = [];
  let nest = 0;
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "{" || ch === "[") {
      nest += 1;
      i += 1;
      continue;
    }
    if (ch === "}" || ch === "]") {
      nest -= 1;
      i += 1;
      continue;
    }
    if (nest === 0) {
      const rest = body.slice(i);
      const match = rest.match(/^\s*(?:["']([^"']+)["']|([A-Za-z_][\w.]*))\s*:/);
      if (match && (i === 0 || /[\s,{]/.test(body[i - 1] || ""))) {
        keys.push(match[1] || match[2]);
        i += match[0].length;
        continue;
      }
    }
    i += 1;
  }
  return keys;
}

export function extractArrayIds(source, exportName, idKey = "id") {
  const start = source.search(new RegExp(`export const ${exportName}\\s*=\\s*\\[`));
  if (start < 0) throw new Error(`${exportName} array export not found`);
  const bracket = source.indexOf("[", start);
  let depth = 0;
  let end = bracket;
  for (; end < source.length; end += 1) {
    if (source[end] === "[") depth += 1;
    else if (source[end] === "]") {
      depth -= 1;
      if (depth === 0) {
        end += 1;
        break;
      }
    }
  }
  const body = source.slice(bracket, end);
  const ids = [];
  const pattern = new RegExp(`${idKey}:\\s*["']([^"']+)["']`, "g");
  for (const match of body.matchAll(pattern)) ids.push(match[1]);
  return ids;
}

export function extractFormatIds(source, exportName) {
  return extractArrayIds(source, exportName, "id");
}

export function extractBlockTypes(sources) {
  const types = new Set();
  const patterns = [
    /block\.type\s*===\s*["']([a-z][a-z0-9_-]*)["']/g,
    /type\s*===\s*["']([a-z][a-z0-9_-]*)["']/g,
    /\btype:\s*["'](sheet|chart|text|source|terminal)["']/g,
  ];
  for (const source of sources) {
    for (const pattern of patterns) {
      for (const match of source.matchAll(pattern)) types.add(match[1]);
    }
  }
  return [...types].sort();
}

export function extractOverlayToggleKeys(source) {
  const match = source.match(/export type OverlayToggles = \{([^}]+)\}/);
  if (!match) throw new Error("OverlayToggles type not found");
  return [...match[1].matchAll(/([A-Za-z_][\w]*)\s*:/g)].map((item) => item[1]);
}

export function extractLycheeCallTools(source) {
  const block = source.match(/export const LYCHEE_CALL_TOOLS = \[([\s\S]*?)\];/);
  if (!block) throw new Error("LYCHEE_CALL_TOOLS export not found");
  return [...block[1].matchAll(/["']([^"']+)["']/g)].map((item) => item[1]);
}

export function loadParsed(relativePath, parser) {
  return parser(readRepoFile(relativePath));
}
