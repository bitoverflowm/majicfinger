export const EDITABLE_TEXT_LIMIT = 1000;

export function cleanEditableText(value, max = EDITABLE_TEXT_LIMIT) {
  const lines = String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/\u200b/g, "")
    .split("\n")
    .map((line) => line.replace(/[^\S\n]+/g, " ").trim());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines.join("\n").slice(0, max);
}

export function readEditableText(node) {
  if (!node) return "";
  return String(node.innerText || node.textContent || "").replace(/\r\n?/g, "\n");
}

export function writeEditableText(node, text) {
  if (!node) return;
  node.replaceChildren();
  const value = String(text || "").replace(/\r\n?/g, "\n");
  const lines = value.split("\n");
  lines.forEach((line, index) => {
    if (index) node.appendChild(document.createElement("br"));
    if (line) node.appendChild(document.createTextNode(line));
  });
}

export function insertEditableLineBreak(node) {
  if (!node) return;
  node.focus();
  const selection = window.getSelection();
  if (!selection) return;
  if (!selection.rangeCount || !node.contains(selection.anchorNode)) {
    const end = document.createRange();
    end.selectNodeContents(node);
    end.collapse(false);
    selection.removeAllRanges();
    selection.addRange(end);
  }
  const range = selection.getRangeAt(0);
  if (!node.contains(range.startContainer)) return;
  range.deleteContents();
  const br = document.createElement("br");
  range.insertNode(br);
  const caret = document.createTextNode("\u200b");
  br.parentNode.insertBefore(caret, br.nextSibling);
  range.setStart(caret, 1);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

export function editableTextKey(event) {
  if (event.key === "Escape") return "commit";
  if (event.key !== "Enter") return null;
  return event.shiftKey ? "break" : "commit";
}
