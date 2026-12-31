"use client";

import { cn } from "@/lib/utils";

export function VoiceMeter({ level = 0, active = false, className }) {
  const bars = 12;
  return (
    <span
      aria-hidden
      className={cn("flex h-6 items-end gap-[2px]", className)}
      data-jarvis-voice-meter={active ? "live" : "idle"}
    >
      {Array.from({ length: bars }, (_, index) => {
        const weight = 0.35 + ((index * 17) % 10) / 20;
        const height = active ? Math.max(3, Math.round(level * 22 * weight)) : 3;
        return (
          <span
            key={index}
            className="w-[2.5px] rounded-full bg-[#E63946]"
            style={{ height, opacity: active ? 0.45 + level * 0.55 : 0.25 }}
          />
        );
      })}
    </span>
  );
}
