"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  PLAIN_CHART_TEXT_COLORS,
  TAILWIND_CHART_FAMILIES,
  TAILWIND_CHART_SHADES,
  isTailwindChartColor,
  tailwindFamilyFor,
} from "./tailwindChartColors";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#0d99ff]";

export default function ChartColorPicker({ value, onChange, plain = false }) {
  const current = String(value || "").toLowerCase();
  const matched = tailwindFamilyFor(current);
  const [familyName, setFamilyName] = useState("");
  const family = TAILWIND_CHART_FAMILIES.find((item) => item.name === familyName) || null;

  const chooseBase = (name) => {
    setFamilyName(name);
    const base = TAILWIND_CHART_FAMILIES.find((item) => item.name === name)?.shades?.[500];
    if (base) onChange(base);
  };

  if (family) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-1" data-chart-color-picker="" data-chart-color-shades={family.name} role="listbox" aria-label={`${family.name} shades`}>
        <button
          type="button"
          data-chart-color-back=""
          aria-label="Back to colors"
          title="Back to colors"
          onClick={() => setFamilyName("")}
          className={cn("inline-flex h-4 shrink-0 items-center gap-0.5 rounded-sm px-1 text-[10px] font-medium text-[#526174] hover:bg-[#efe8df] dark:text-[#A7B4C4] dark:hover:bg-[#221e1a]", FOCUS)}
        >
          <ArrowLeft className="size-3" aria-hidden />
          Back
        </button>
        {TAILWIND_CHART_SHADES.map((shade) => {
          const hex = family.shades[shade];
          const selected = current === hex;
          return (
            <button
              key={shade}
              type="button"
              role="option"
              aria-selected={selected}
              aria-label={`${family.name} ${shade}`}
              title={`${family.name} ${shade}`}
              data-chart-color-shade={shade}
              onClick={() => { if (isTailwindChartColor(hex)) onChange(hex); }}
              className={cn("size-4 shrink-0 rounded-sm", FOCUS, selected && "outline outline-2 outline-offset-1 outline-[#0d99ff]")}
              style={{ backgroundColor: hex }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-wrap gap-1" data-chart-color-picker="" data-chart-color-bases="" role="listbox" aria-label="Tailwind colors">
      {plain ? PLAIN_CHART_TEXT_COLORS.map((item) => {
        const selected = current === item.hex;
        return (
          <button
            key={item.name}
            type="button"
            role="option"
            aria-selected={selected}
            aria-label={item.name}
            title={item.name}
            data-chart-color-plain={item.name}
            onClick={() => onChange(item.hex)}
            className={cn(
              "size-4 shrink-0 rounded-sm border border-[#D6DEE7] dark:border-[#2B3746]",
              FOCUS,
              selected && "outline outline-2 outline-offset-1 outline-[#0d99ff]",
            )}
            style={{ backgroundColor: item.hex }}
          />
        );
      }) : null}
      {TAILWIND_CHART_FAMILIES.map((item) => {
        const selected = matched?.family === item.name;
        return (
          <button
            key={item.name}
            type="button"
            role="option"
            aria-selected={selected}
            aria-label={item.name}
            title={item.name}
            data-chart-color-base={item.name}
            onClick={() => chooseBase(item.name)}
            className={cn("size-4 shrink-0 rounded-sm", FOCUS, selected && "outline outline-2 outline-offset-1 outline-[#0d99ff]")}
            style={{ backgroundColor: item.shades[500] }}
          />
        );
      })}
    </div>
  );
}
