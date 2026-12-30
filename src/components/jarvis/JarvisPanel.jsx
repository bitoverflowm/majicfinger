"use client";

import { Maximize2, Minimize2, PanelRightClose, X } from "lucide-react";
import { SpectrumLoadingState } from "@/components/ui/spectrum-loading-state";
import { Switch } from "@/components/ui/switch";
import { JARVIS_EMPTY_SUGGESTIONS } from "@/lib/jarvis/ui/suggestions";
import { wakeWordLabel } from "@/lib/jarvis/ui/wakeWordGate";
import { ApprovalCard } from "./ApprovalCard";
import { ConversationList } from "./ConversationList";
import { PromptComposer } from "./PromptComposer";
import { ReceiptCard } from "./ReceiptCard";

export function JarvisPanel({
  layout,
  conversations,
  selected,
  draft,
  onDraft,
  onSend,
  onStop,
  onSuggestion,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onDecide,
  onClose,
  onToggleFull,
  onToggleCollapsed,
  onResizeStart,
  micState,
  level,
  onMic,
  onMute,
  muted,
  voiceHint,
  signedIn,
  wakeState = "disabled",
  wakeEnabled = false,
  wakeReason = "",
  onWakeToggle,
  voiceShortcutLabel = "Shift+J",
  voiceShortcutEnabled = true,
  onVoiceShortcutEnabled,
  contextChips = [],
}) {
  const running = selected?.runStatus === "queued" || selected?.runStatus === "running";
  const mobile = layout.mode === "drawer";

  return (
    <aside
      data-jarvis-panel={layout.mode}
      data-jarvis-mobile={mobile ? "true" : "false"}
      className="flex h-full min-h-0 flex-col border-l border-border bg-background text-foreground"
      style={{ width: layout.panelWidth }}
      aria-label="Jarvis"
    >
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-2">
        {mobile ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="rounded-md px-2 py-1 text-[13px] hover:bg-muted"
          >
            Back
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">Jarvis</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {signedIn ? "Text works without a microphone" : "Preview text works here. Sign in for a saved account."}
          </p>
        </div>
        {!mobile ? (
          <>
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-label="Collapse Jarvis"
              className="grid size-7 place-items-center rounded-md hover:bg-muted"
            >
              <PanelRightClose className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleFull}
              aria-label={layout.mode === "full" ? "Exit full view" : "Full conversation view"}
              className="grid size-7 place-items-center rounded-md hover:bg-muted"
            >
              {layout.mode === "full" ? (
                <Minimize2 className="size-3.5" />
              ) : (
                <Maximize2 className="size-3.5" />
              )}
            </button>
          </>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Jarvis"
          className="grid size-7 place-items-center rounded-md hover:bg-muted"
        >
          <X className="size-3.5" />
        </button>
      </header>

      {layout.mode === "collapsed" ? (
        <div className="flex flex-1 items-center justify-center">
          <span className="rotate-180 text-[11px] tracking-wide text-muted-foreground [writing-mode:vertical-rl]">
            Jarvis
          </span>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="hidden w-[132px] shrink-0 border-r border-border lg:block">
            <ConversationList
              conversations={conversations}
              selectedId={selected?.id}
              onSelect={onSelectConversation}
              onCreate={onCreateConversation}
              onRename={onRenameConversation}
              onDelete={onDeleteConversation}
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex gap-1 overflow-x-auto border-b border-border px-3 py-1.5 md:hidden">
              {conversations.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectConversation(item.id)}
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${
                    item.id === selected?.id ? "bg-muted" : "text-muted-foreground"
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>
            <div
              data-jarvis-wake="true"
              data-jarvis-wake-state={wakeState}
              className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5"
            >
              <div className="min-w-0">
                <p className="text-[12px] font-medium">Hey Jarvis</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {wakeWordLabel(wakeState)}
                  {wakeReason === "signed_out"
                    ? " · Sign in to enable"
                    : wakeReason === "init_failed"
                      ? " · Wake word unavailable. Mic and text still work."
                      : wakeReason === "other_tab"
                        ? " · Active in another tab"
                        : wakeReason === "hidden"
                          ? " · Tab in background"
                          : ""}
                </p>
              </div>
              <Switch
                size="sm"
                checked={wakeEnabled}
                disabled={!signedIn && !wakeEnabled}
                onCheckedChange={(checked) => onWakeToggle?.(Boolean(checked))}
                aria-label="Enable Hey Jarvis hands-free activation"
              />
            </div>
            <div
              data-jarvis-shortcut="true"
              className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5"
            >
              <div className="min-w-0">
                <p className="text-[12px] font-medium">Voice shortcut</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {voiceShortcutEnabled ? voiceShortcutLabel : "Disabled"} · opens Jarvis and starts the microphone
                </p>
              </div>
              <Switch
                size="sm"
                checked={voiceShortcutEnabled}
                onCheckedChange={(checked) => onVoiceShortcutEnabled?.(Boolean(checked))}
                aria-label="Enable Shift+J voice shortcut"
              />
            </div>
            <div className="flex flex-wrap gap-1 border-b border-border px-3 py-1.5">
              {(contextChips.length ? contextChips : selected?.context || []).length ? (
                (contextChips.length ? contextChips : selected.context).map((chip) => (
                  <span
                    key={chip.id}
                    className="rounded-full border border-border px-2 py-0.5 text-[11px]"
                  >
                    {chip.label}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  No project context attached
                </span>
              )}
            </div>
            <div
              data-jarvis-thread="true"
              className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3"
            >
              {!selected?.messages?.length && !running ? (
                <div className="space-y-2">
                  <p className="text-[13px] text-muted-foreground">
                    Ask in text or voice. Suggestions use currently registered capabilities.
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {JARVIS_EMPTY_SUGGESTIONS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSuggestion?.(item.label)}
                        className="rounded-lg border border-border px-2.5 py-1.5 text-left text-[12.5px] hover:bg-muted"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {(selected?.messages || []).map((message) => (
                <div
                  key={message.id}
                  className={`max-w-[95%] rounded-lg px-2.5 py-2 text-[13px] ${
                    message.role === "user" ? "ml-auto bg-muted" : "bg-card"
                  }`}
                >
                  {message.content}
                </div>
              ))}
              {selected?.streamingText ? (
                <div className="text-[13px]">{selected.streamingText}</div>
              ) : null}
              {running ? <SpectrumLoadingState label="Working" /> : null}
              {(selected?.steps || []).map((step) => (
                <p key={step.id} className="text-[12px] text-muted-foreground">
                  {step.label} · {step.status}
                </p>
              ))}
              <ApprovalCard approval={selected?.pendingApproval} onDecide={onDecide} />
              {(selected?.receipts || []).map((receipt) => (
                <ReceiptCard key={receipt.id} receipt={receipt} />
              ))}
            </div>
            <PromptComposer
              value={draft}
              onChange={onDraft}
              onSend={onSend}
              onStop={onStop}
              running={running}
              micState={micState}
              level={level}
              onMic={onMic}
              onMute={onMute}
              muted={muted}
              voiceHint={voiceHint}
              voiceShortcutLabel={voiceShortcutLabel}
            />
          </div>
        </div>
      )}
      {layout.mode === "dock" ? (
        <button
          type="button"
          aria-label="Resize Jarvis panel"
          onMouseDown={onResizeStart}
          className="absolute inset-y-0 left-0 w-1 cursor-col-resize"
        />
      ) : null}
    </aside>
  );
}
