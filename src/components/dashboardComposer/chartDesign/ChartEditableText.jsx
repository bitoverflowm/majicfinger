"use client";

import { useEffect, useRef, useState } from "react";
import { textCss } from "./chartLabelFormat";

export default function ChartEditableText({
  role,
  text,
  format,
  editable,
  className = "",
  onEdit,
  onCommit,
}) {
  const [editing, setEditing] = useState(false);
  const nodeRef = useRef(null);
  const skipBlur = useRef(false);

  useEffect(() => {
    if (!editing || !nodeRef.current) return;
    const node = nodeRef.current;
    node.textContent = text;
    node.focus();
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [editing, text]);

  const finish = (value) => {
    setEditing(false);
    onCommit?.(String(value || "").replace(/\s+/g, " ").trim().slice(0, 200));
  };

  return (
    <div
      ref={nodeRef}
      data-chart-text={role}
      className={`${className} outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0d99ff]`}
      style={textCss(format)}
      contentEditable={editing}
      suppressContentEditableWarning
      role={editing ? "textbox" : undefined}
      aria-label={editing ? role : undefined}
      onDoubleClick={editable ? (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!editing) setEditing(true);
        onEdit?.(event, role);
      } : undefined}
      onBlur={(event) => {
        if (!editing) return;
        if (skipBlur.current) {
          skipBlur.current = false;
          return;
        }
        finish(event.currentTarget.textContent);
      }}
      onKeyDown={(event) => {
        if (!editing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          skipBlur.current = true;
          finish(event.currentTarget.textContent);
        } else if (event.key === "Escape") {
          event.preventDefault();
          skipBlur.current = true;
          event.currentTarget.textContent = text;
          setEditing(false);
        }
      }}
    >
      {editing ? null : text}
    </div>
  );
}
