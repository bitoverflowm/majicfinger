"use client";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LABEL_FONT_SIZES, LABEL_FONT_STYLES, LABEL_FONT_WEIGHTS } from "./chartLabelFormat";

const ITEM = "h-7 min-w-7 px-2 text-[11px] text-[#1c1916] hover:bg-[#efe8df] data-[state=on]:bg-[#0d99ff] data-[state=on]:text-white dark:text-[#f4efe8] dark:hover:bg-[#221e1a] dark:data-[state=on]:bg-[#0d99ff] dark:data-[state=on]:text-white";

function FormatRow({ label, value, onChange, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[11px] font-medium text-[#526174] dark:text-[#A7B4C4]">{label}</div>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
        className="flex-wrap justify-start"
        aria-label={label}
      >
        {children}
      </ToggleGroup>
    </div>
  );
}

export default function ChartLabelFormatPopover({ anchor, format, onChange, onClose }) {
  const open = !!anchor;
  return (
    <Popover open={open} onOpenChange={(next) => { if (!next) onClose?.(); }}>
      <PopoverAnchor asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed h-px w-px"
          style={{ left: anchor?.x ?? 0, top: anchor?.y ?? 0 }}
        />
      </PopoverAnchor>
      <PopoverContent
        data-chart-label-format=""
        align="start"
        side="bottom"
        sideOffset={8}
        className="z-[760] w-64 border-[#ddd4c8] bg-[#f7f4ef] p-3 text-[#1c1916] dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <div className="mb-2 text-[12px] font-medium">Label format</div>
        <div className="flex flex-col gap-3">
          <FormatRow label="Size" value={String(format.fontSize)} onChange={(next) => onChange({ labelFontSize: Number(next) })}>
            {LABEL_FONT_SIZES.map((size) => (
              <ToggleGroupItem key={size} value={String(size)} className={ITEM} aria-label={`${size}px`}>
                {size}
              </ToggleGroupItem>
            ))}
          </FormatRow>
          <FormatRow label="Weight" value={String(format.fontWeight)} onChange={(next) => onChange({ labelFontWeight: next })}>
            {LABEL_FONT_WEIGHTS.map((item) => (
              <ToggleGroupItem key={item.value} value={item.value} className={ITEM} aria-label={item.label}>
                {item.label}
              </ToggleGroupItem>
            ))}
          </FormatRow>
          <FormatRow label="Style" value={format.fontStyle} onChange={(next) => onChange({ labelFontStyle: next })}>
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
          </FormatRow>
        </div>
      </PopoverContent>
    </Popover>
  );
}
