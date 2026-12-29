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
  onClose,
  open = false,
}) {
  const [editing, setEditing] = useState(false);
  const nodeRef = useRef(null);
  const skipBlur = useRef(false);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (!editing || !nodeRef.current) return;
    const node = nodeRef.current;
    node.textContent = textRef.current;
    node.focus();
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [editing]);

  const finish = (value) => {
    setEditing(false);
    onCommit?.(String(value || "").replace(/\s+/g, " ").trim().slice(0, 1000));
  };

  useEffect(() => {
    if (!editing || !nodeRef.current) return;
    if (document.activeElement === nodeRef.current) return;
    if (nodeRef.current.textContent !== text) nodeRef.current.textContent = text;
  }, [editing, text]);

  useEffect(() => {
    if (open || !editing || !nodeRef.current) return;
    const node = nodeRef.current;
    finish(document.activeElement === node ? node.textContent : textRef.current);
  }, [open, editing]);

  return (
    <div
      ref={nodeRef}
      data-chart-text={role}
      className={`min-w-0 max-w-full whitespace-normal break-words ${className} outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0d99ff]`}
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
        if (event.key === "Enter" || event.key === "Escape") {
          event.preventDefault();
          skipBlur.current = true;
          finish(event.currentTarget.textContent);
          onClose?.();
        }
      }}
    >
      {editing ? null : text}
    </div>
  );
}
