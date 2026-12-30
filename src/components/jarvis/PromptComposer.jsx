"use client";

import { useRef } from "react";
import { ArrowUp, Mic, MicOff, Square } from "lucide-react";
import { micStateLabel } from "@/lib/jarvis/ui/micStates";
import { VoiceMeter } from "./VoiceMeter";

export function PromptComposer({
  value,
  onChange,
  onSend,
  onStop,
  running,
  micState,
  level,
  onMic,
  onMute,
  muted,
  voiceHint,
  voiceShortcutLabel = "Shift+J",
}) {
  const textarea = useRef(null);
  const canSend = String(value || "").trim().length > 0 && !running;

  function submit() {
    if (!canSend) return;
    onSend?.(String(value).trim());
  }

  return (
    <form
      data-jarvis-composer="true"
      className="border-t border-border bg-background p-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label className="sr-only" htmlFor="jarvis-composer">
        Message Jarvis
      </label>
      <textarea
        id="jarvis-composer"
        ref={textarea}
        value={value}
        rows={2}
        maxLength={4000}
        placeholder="Ask Jarvis, or type if the microphone is unavailable"
        onChange={(event) => {
          onChange?.(event.target.value);
          event.target.style.height = "auto";
          event.target.style.height = `${Math.min(event.target.scrollHeight, 132)}px`;
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
        className="max-h-[132px] w-full resize-none bg-transparent px-1 text-[13.5px] leading-[1.55] outline-none placeholder:text-muted-foreground"
      />
      <div className="mt-1 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            data-jarvis-mic="true"
            aria-label={`${micStateLabel(micState)}. Shortcut ${voiceShortcutLabel}`}
            title={`${micStateLabel(micState)} · ${voiceShortcutLabel}`}
            onClick={onMic}
            className="grid size-8 place-items-center rounded-full border border-border hover:bg-muted"
          >
            {micState === "permission_denied" || micState === "unsupported" ? (
              <MicOff className="size-3.5" />
            ) : (
              <Mic className="size-3.5" />
            )}
          </button>
          {micState === "listening" || micState === "muted" ? (
            <>
              <VoiceMeter level={level} active={micState === "listening"} />
              <button
                type="button"
                onClick={onMute}
                className="text-[11px] text-muted-foreground"
              >
                {muted ? "Unmute" : "Mute"}
              </button>
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Auto</span>
          <button
            type={running ? "button" : "submit"}
            onClick={running ? onStop : undefined}
            disabled={!running && !canSend}
            aria-label={running ? "Stop" : "Send"}
            className="grid size-8 place-items-center rounded-full bg-[#E63946] text-white disabled:opacity-30"
          >
            {running ? <Square className="size-3 fill-current" /> : <ArrowUp className="size-3.5" />}
          </button>
        </div>
      </div>
      <p className="mt-1 px-1 text-[11px] leading-snug text-muted-foreground" role="status">
        {voiceHint || micStateLabel(micState)}
      </p>
    </form>
  );
}
