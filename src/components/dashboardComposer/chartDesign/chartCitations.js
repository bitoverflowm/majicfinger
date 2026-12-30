const SVG_NS = "http://www.w3.org/2000/svg";

export function readCitations(options = {}) {
  if (!Array.isArray(options.citations)) return [];
  return options.citations
    .map((item, index) => cleanCitation(item, index + 1))
    .filter(Boolean)
    .slice(0, 40);
}

export function cleanCitation(item, fallbackNumber = 1) {
  if (!item || typeof item !== "object") return null;
  const role = String(item.role || "").trim().slice(0, 40);
  const quote = String(item.quote || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const name = String(item.name || "").trim().slice(0, 80);
  if (!role || !quote || !name) return null;
  const number = Number.isInteger(item.n) && item.n > 0 ? item.n : fallbackNumber;
  const occurrence = Number.isInteger(item.occurrence) && item.occurrence >= 0 ? item.occurrence : 0;
  const href = cleanHref(item.href);
  return { n: number, role, quote, occurrence, name, ...(href ? { href } : {}) };
}

export function cleanHref(value) {
  const href = String(value || "").trim().slice(0, 300);
  if (!href) return "";
  if (/^https?:\/\//i.test(href)) return href;
  if (/^[\w.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(href)) return `https://${href}`;
  return "";
}

export function nextCitationNumber(citations) {
  return citations.reduce((max, item) => Math.max(max, item.n || 0), 0) + 1;
}

export function plainChartText(node) {
  if (!node) return "";
  const clone = node.cloneNode(true);
  clone.querySelectorAll?.("[data-chart-cite]").forEach((mark) => mark.remove());
  return String(clone.textContent || "").replace(/\s+/g, " ");
}

export function chartTextSelection(root, saved) {
  const live = window.getSelection();
  const selection = live && !live.isCollapsed && live.rangeCount ? live : saved;
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const start = elementOf(range.startContainer);
  const end = elementOf(range.endContainer);
  const node = start?.closest?.("[data-chart-text]");
  if (!node || !root?.contains(node) || !node.contains(end)) return null;
  if (node.getAttribute("contenteditable") === "true") return null;
  const quote = plainRangeText(range, true).slice(0, 200);
  if (!quote) return null;
  const plain = plainChartText(node);
  const before = textBefore(node, range);
  const occurrence = countBefore(plain, quote, before.length);
  if (occurrence < 0) return null;
  return {
    role: node.getAttribute("data-chart-text") || "",
    quote,
    occurrence,
  };
}

export function decorateChartCitations(root, citations) {
  if (!root) return;
  root.querySelectorAll("[data-chart-cite]").forEach((mark) => mark.remove());
  unwrapCitationQuotes(root);
  if (!citations.length) return;
  const hosts = [...root.querySelectorAll("[data-chart-text]")];
  for (const citation of citations) {
    const matches = hosts.filter((node) => node.getAttribute("data-chart-text") === citation.role);
    for (const host of matches) {
      if (host.getAttribute("contenteditable") === "true") continue;
      if (insertCitation(host, citation)) break;
    }
  }
}

export function highlightChartCitation(root, number) {
  if (!root) return;
  root.querySelectorAll("[data-chart-cite-quote]").forEach((mark) => {
    if (number && mark.getAttribute("data-chart-cite-quote") === String(number)) mark.setAttribute("data-chart-cite-hot", "");
    else mark.removeAttribute("data-chart-cite-hot");
  });
}

function insertCitation(host, citation) {
  const plain = plainChartText(host);
  const start = nthIndex(plain, citation.quote, citation.occurrence);
  if (start < 0) return false;
  const end = start + citation.quote.length;
  const from = textPoint(host, start);
  const to = textPoint(host, end);
  if (!from || !to) return false;
  const quote = citationQuote(host, citation.n);
  const range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  try {
    range.surroundContents(quote);
  } catch {
    quote.appendChild(range.extractContents());
    range.insertNode(quote);
  }
  const mark = citationMark(host, citation.n);
  quote.parentNode.insertBefore(mark, quote.nextSibling);
  return true;
}

function unwrapCitationQuotes(root) {
  root.querySelectorAll("[data-chart-cite-quote]").forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    mark.remove();
    parent.normalize?.();
  });
}

function citationQuote(host, number) {
  const svg = host instanceof SVGElement || !!host.closest?.("svg");
  const quote = svg ? document.createElementNS(SVG_NS, "tspan") : document.createElement("span");
  quote.setAttribute("data-chart-cite-quote", String(number));
  return quote;
}

function citationMark(host, number) {
  const svg = host instanceof SVGElement || !!host.closest?.("svg");
  const mark = svg ? document.createElementNS(SVG_NS, "tspan") : document.createElement("sup");
  mark.setAttribute("data-chart-cite", String(number));
  mark.textContent = String(number);
  if (svg) {
    mark.setAttribute("baseline-shift", "super");
    mark.setAttribute("font-size", "0.7em");
  } else {
    mark.style.fontSize = "0.7em";
    mark.style.lineHeight = "0";
  }
  return mark;
}

function textPoint(host, offset) {
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let seen = 0;
  let node = walker.nextNode();
  while (node) {
    if (!node.parentElement?.closest("[data-chart-cite]")) {
      const length = node.nodeValue.length;
      if (seen + length >= offset) return { node, offset: offset - seen };
      seen += length;
    }
    node = walker.nextNode();
  }
  return null;
}

function plainRangeText(range, trim = false) {
  const fragment = range.cloneContents();
  fragment.querySelectorAll("[data-chart-cite]").forEach((mark) => mark.remove());
  const text = String(fragment.textContent || "").replace(/\s+/g, " ");
  return trim ? text.trim() : text;
}

function textBefore(node, range) {
  const prefix = range.cloneRange();
  prefix.selectNodeContents(node);
  prefix.setEnd(range.startContainer, range.startOffset);
  return plainRangeText(prefix);
}

function countBefore(plain, quote, beforeLength) {
  let from = 0;
  let occurrence = 0;
  while (from <= plain.length) {
    const at = plain.indexOf(quote, from);
    if (at < 0 || at >= beforeLength) return at < 0 ? -1 : occurrence;
    occurrence += 1;
    from = at + quote.length;
  }
  return -1;
}

function nthIndex(plain, quote, occurrence) {
  let from = 0;
  for (let seen = 0; seen <= occurrence; seen += 1) {
    const at = plain.indexOf(quote, from);
    if (at < 0) return -1;
    if (seen === occurrence) return at;
    from = at + quote.length;
  }
  return -1;
}

function elementOf(node) {
  if (!node) return null;
  return node instanceof Element ? node : node.parentElement;
}
