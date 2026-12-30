"use client";

import { useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import ChartColorPicker from "./ChartColorPicker";
import { LABEL_FONT_SIZES, LABEL_FONT_STYLES, LABEL_FONT_WEIGHTS, TEXT_FONTS } from "./chartLabelFormat";

const ITEM = "h-7 min-w-7 px-2 text-[11px] text-[#1c1916] hover:bg-[#efe8df] data-[state=on]:bg-[#0d99ff] data-[state=on]:text-white dark:text-[#f4efe8] dark:hover:bg-[#221e1a] dark:data-[state=on]:bg-[#0d99ff] dark:data-[state=on]:text-white";

function FormatRow({ label, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[11px] font-medium text-[#526174] dark:text-[#A7B4C4]">{label}</div>
      {children}
    </div>
  );
}

export default function ChartTextFormatControls({ format, onChange, idPrefix = "chart-text" }) {
  const [colorOpen, setColorOpen] = useState(false);
  const emphasis = [
    format.fontWeight === "700" ? "bold" : null,
    format.fontStyle === "italic" ? "italic" : null,
    format.underline ? "underline" : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-3" data-chart-text-controls="">
      <FormatRow label="Emphasis">
        <ToggleGroup
          type="multiple"
          value={emphasis}
          onValueChange={(next) => {
            onChange({
              fontWeight: next.includes("bold") ? "700" : format.fontWeight === "700" ? "400" : format.fontWeight,
              fontStyle: next.includes("italic") ? "italic" : "normal",
              underline: next.includes("underline"),
            });
          }}
          className="flex-wrap justify-start"
          aria-label="Emphasis"
        >
          <ToggleGroupItem value="bold" className={`${ITEM} font-bold`} aria-label="Bold">B</ToggleGroupItem>
          <ToggleGroupItem value="italic" className={`${ITEM} italic`} aria-label="Italic">I</ToggleGroupItem>
          <ToggleGroupItem value="underline" className={`${ITEM} underline`} aria-label="Underline">U</ToggleGroupItem>
        </ToggleGroup>
      </FormatRow>
      <FormatRow label="Size">
        <ToggleGroup
          type="single"
          value={String(format.fontSize)}
          onValueChange={(next) => { if (next) onChange({ fontSize: Number(next) }); }}
          className="flex-wrap justify-start"
          aria-label="Size"
        >
          {LABEL_FONT_SIZES.map((size) => (
            <ToggleGroupItem key={size} value={String(size)} className={ITEM} aria-label={`${size}px`} id={`${idPrefix}-size-${size}`}>
              {size}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FormatRow>
      <FormatRow label="Font">
        <ToggleGroup
          type="single"
          value={format.fontFamily}
          onValueChange={(next) => { if (next) onChange({ fontFamily: next }); }}
          className="flex-wrap justify-start"
          aria-label="Font"
        >
          {TEXT_FONTS.map((item) => (
            <ToggleGroupItem key={item.value} value={item.value} className={ITEM} aria-label={item.label} style={{ fontFamily: item.css }}>
              {item.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FormatRow>
      <FormatRow label="Weight">
        <ToggleGroup
          type="single"
          value={String(format.fontWeight)}
          onValueChange={(next) => { if (next) onChange({ fontWeight: next }); }}
          className="flex-wrap justify-start"
          aria-label="Weight"
        >
          {LABEL_FONT_WEIGHTS.map((item) => (
            <ToggleGroupItem key={item.value} value={item.value} className={ITEM} aria-label={item.label}>
              {item.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FormatRow>
      <FormatRow label="Color">
        <div className="flex min-w-0 flex-col gap-2" data-chart-text-color="">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-chart-text-color-swatch=""
              aria-label="Text color"
              aria-expanded={colorOpen}
              onClick={() => setColorOpen((next) => !next)}
              className="size-7 shrink-0 rounded-md border border-[#D6DEE7] dark:border-[#2B3746]"
              style={{ backgroundColor: format.color || "transparent" }}
            />
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#526174] dark:text-[#A7B4C4]">{format.color || "Automatic"}</span>
            {format.color ? (
              <button
                type="button"
                aria-label="Reset text color"
                onClick={() => onChange({ color: "" })}
                className="rounded px-1.5 py-0.5 text-[11px] text-[#526174] hover:bg-[#efe8df] dark:text-[#A7B4C4] dark:hover:bg-[#221e1a]"
              >
                Reset
              </button>
            ) : null}
          </div>
          {colorOpen ? <ChartColorPicker plain value={format.color} onChange={(color) => onChange({ color })} /> : null}
        </div>
      </FormatRow>
      <FormatRow label="Style">
        <ToggleGroup
          type="single"
          value={format.fontStyle}
          onValueChange={(next) => { if (next) onChange({ fontStyle: next }); }}
          className="flex-wrap justify-start"
          aria-label="Style"
        >
          {LABEL_FONT_STYLES.map((item) => (
            <ToggleGroupItem
              key={item.value}
              value={item.value}
              className={`${ITEM} ${item.value === "italic" ? "italic" : ""}`}
              aria-label={item.label}
            >
              {item.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FormatRow>
    </div>
  );
}
