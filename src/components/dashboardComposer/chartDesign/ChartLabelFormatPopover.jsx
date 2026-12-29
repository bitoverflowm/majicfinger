"use client";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import ChartTextFormatControls from "./ChartTextFormatControls";

export default function ChartLabelFormatPopover({
  anchor,
  role,
  label,
  text,
  editableText,
  format,
  onFormat,
  onText,
  onClose,
}) {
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
        data-chart-text-format={role || ""}
        align="start"
        side="bottom"
        sideOffset={8}
        className="z-[760] max-h-[min(70vh,32rem)] w-72 overflow-y-auto border-[#ddd4c8] bg-[#f7f4ef] p-3 text-[#1c1916] dark:border-[#2c2824] dark:bg-[#161310] dark:text-[#f4efe8]"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          event.preventDefault();
          onClose?.();
        }}
      >
        <div className="mb-2 text-[12px] font-medium">{label || "Text format"}</div>
        {editableText ? (
          <Input
            data-chart-text-input=""
            aria-label={label || "Chart text"}
            value={text ?? ""}
            maxLength={1000}
            onChange={(event) => onText?.(event.target.value)}
            className="mb-3 h-8 border-[#D6DEE7] bg-white px-2 text-[12px] text-[#17212E] focus-visible:border-[#0d99ff] focus-visible:ring-[#0d99ff] dark:border-[#2B3746] dark:bg-[#161310] dark:text-[#E6EDF5]"
          />
        ) : null}
        <ChartTextFormatControls format={format} onChange={onFormat} />
      </PopoverContent>
    </Popover>
  );
}
