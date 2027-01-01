"use client";

import { useEffect, useMemo, useRef } from "react";
import { ChevronDown, ChevronUp, Maximize2, Minimize2, MoreHorizontal, X } from "lucide-react";
import { SpectrumLoadingState } from "@/components/ui/spectrum-loading-state";
import { Switch } from "@/components/ui/switch";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { JARVIS_EMPTY_SUGGESTIONS } from "@/lib/jarvis/ui/suggestions";
import { wakeWordLabel } from "@/lib/jarvis/ui/wakeWordGate";
import { ApprovalCard } from "./ApprovalCard";
import { PromptComposer } from "./PromptComposer";
import { ReceiptCard } from "./ReceiptCard";

function conversationSuggestions(selected, running) {
  if (running) return [];
  const receipts = selected?.receipts || [];
  const fromReceipts = receipts
    .filter((receipt) => receipt.status === "success" || receipt.status === "partial")
    .slice(-2)
    .map((receipt) => receipt.followUp)
    .filter(Boolean);
  if (fromReceipts.length) return fromReceipts.map((label, index) => ({ id: `follow-${index}`, label }));
  if (!(selected?.messages || []).length) return JARVIS_EMPTY_SUGGESTIONS;
  return [];
}

function checkpointLabel(receipt) {
  const capability = String(receipt.capabilityId || "");
  if (capability === "sheets.create") return "Saved sheet";
  if (capability.startsWith("charts.")) return "Chart change";
  if (capability.startsWith("text.")) return "Text block";
  if (capability === "sheets.derive" || capability === "sheets.formula") return "Calculation";
  return capability || "Dashboard change";
}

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
  onToggleExpand,
  onFocusRef,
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
  const expanded = layout.mode === "full" || layout.expanded || layout.mode === "drawer";
  const threadRef = useRef(null);
  const stickToBottom = useRef(true);
  const suggestions = useMemo(() => conversationSuggestions(selected, running), [selected, running]);
  const checkpoints = (selected?.receipts || []).filter((receipt) =>
    /^(sheets|charts|text|blocks)\./.test(String(receipt.capabilityId || "")),
  );

  useEffect(() => {
    const node = threadRef.current;
    if (!node || !stickToBottom.current) return;
    node.scrollTop = node.scrollHeight;
  }, [selected?.messages, selected?.streamingText, selected?.steps, running, expanded]);

  return (
    <aside
      data-jarvis-panel={layout.mode}
      data-jarvis-mobile={layout.mobile ? "true" : "false"}
      data-jarvis-expanded={expanded ? "true" : "false"}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-lg"
      aria-label="Jarvis"
    >
      <header className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-2">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-label={expanded ? "Collapse Jarvis conversation" : "Expand Jarvis conversation"}
          className="flex h-6 w-10 shrink-0 items-center justify-center rounded-full hover:bg-muted"
        >
          <span className="h-1.5 w-8 rounded-full bg-muted-foreground/40" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">Jarvis</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {(contextChips.find((chip) => chip.id === "project") || {}).label || (signedIn ? "Ask about this dashboard" : "Sign in for a saved account")}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Conversations" className="max-w-[7.5rem] truncate rounded-md px-2 py-1 text-[12px] hover:bg-muted">
              {selected?.title || "Chat"}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={() => onCreateConversation?.()}>New conversation</DropdownMenuItem>
            {(conversations || []).map((item) => (
              <DropdownMenuItem key={item.id} onSelect={() => onSelectConversation?.(item.id)}>
                {item.title || "Conversation"}
              </DropdownMenuItem>
            ))}
            {selected?.id ? (
              <>
                <DropdownMenuItem onSelect={() => onRenameConversation?.(selected.id, selected.title || "Conversation")}>
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onDeleteConversation?.(selected.id)}>Delete</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="Jarvis settings" className="grid size-7 place-items-center rounded-md hover:bg-muted">
              <MoreHorizontal className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 p-2">
            <div className="flex items-center justify-between gap-2 px-1 py-1.5">
              <div>
                <p className="text-[12px] font-medium">Hey Jarvis</p>
                <p className="text-[11px] text-muted-foreground">{wakeWordLabel(wakeState)}</p>
              </div>
              <Switch
                size="sm"
                checked={wakeEnabled}
                disabled={!signedIn && !wakeEnabled}
                onCheckedChange={(checked) => onWakeToggle?.(Boolean(checked))}
                aria-label="Enable Hey Jarvis hands-free activation"
              />
            </div>
            <div className="flex items-center justify-between gap-2 px-1 py-1.5">
              <div>
                <p className="text-[12px] font-medium">Voice shortcut</p>
                <p className="text-[11px] text-muted-foreground">{voiceShortcutEnabled ? voiceShortcutLabel : "Disabled"}</p>
              </div>
              <Switch
                size="sm"
                checked={voiceShortcutEnabled}
                onCheckedChange={(checked) => onVoiceShortcutEnabled?.(Boolean(checked))}
                aria-label="Enable Shift+J voice shortcut"
              />
            </div>
            {wakeReason === "init_failed" ? (
              <p className="px-1 py-1 text-[11px] text-muted-foreground">Wake word unavailable. Mic and text still work.</p>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type="button"
          onClick={onToggleFull}
          aria-label={layout.mode === "full" ? "Exit full view" : "Full conversation view"}
          className="grid size-7 place-items-center rounded-md hover:bg-muted"
        >
          {layout.mode === "full" ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={onToggleExpand}
          aria-label={expanded ? "Collapse chat" : "Expand chat"}
          className="grid size-7 place-items-center rounded-md hover:bg-muted"
        >
          {expanded ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Jarvis"
          className="grid size-7 place-items-center rounded-md hover:bg-muted"
        >
          <X className="size-3.5" />
        </button>
      </header>

      {expanded ? (
        <div
          ref={threadRef}
          data-jarvis-thread="true"
          className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3"
          onScroll={(event) => {
            const node = event.currentTarget;
            stickToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48;
          }}
        >
          <div className="flex flex-wrap gap-1">
            {(contextChips.length ? contextChips : selected?.context || []).map((chip) => (
              <span key={chip.id} className="rounded-full border border-border px-2 py-0.5 text-[11px]">
                {chip.label}
              </span>
            ))}
          </div>
          {(selected?.messages || []).map((message) => (
            <div
              key={message.id}
              className={`max-w-[92%] rounded-2xl px-3 py-2 text-[13px] ${
                message.role === "user" ? "ml-auto bg-muted" : "bg-card"
              }`}
            >
              <p className="whitespace-pre-wrap">{message.content}</p>
              {Array.isArray(message.sources) && message.sources.length ? (
                <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                  {message.sources.map((source) => (
                    <li key={source.sourceId || source.label}>
                      {source.url ? (
                        <a href={source.url} target="_blank" rel="noreferrer" className="underline">
                          {source.label || source.sourceId}
                        </a>
                      ) : (
                        source.label || source.sourceId
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
          {selected?.streamingText ? <div className="text-[13px] whitespace-pre-wrap">{selected.streamingText}</div> : null}
          {running ? <SpectrumLoadingState label="Working" /> : null}
          {(selected?.steps || []).length ? (
            <Collapsible defaultOpen={running}>
              <CollapsibleTrigger className="text-[12px] text-muted-foreground hover:text-foreground">
                Progress · {(selected.steps || []).length} step{(selected.steps || []).length === 1 ? "" : "s"}
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-1 space-y-1">
                {(selected.steps || []).map((step) => (
                  <p key={step.id} className="text-[12px] text-muted-foreground">
                    {step.label} · {step.status}
                  </p>
                ))}
              </CollapsibleContent>
            </Collapsible>
          ) : null}
          <ApprovalCard approval={selected?.pendingApproval} onDecide={onDecide} />
          {checkpoints.length ? (
            <Collapsible>
              <CollapsibleTrigger className="text-[12px] text-muted-foreground hover:text-foreground">
                Canvas checkpoints
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-1 space-y-1">
                {checkpoints.map((receipt) => {
                  const blockId = receipt.refs?.find((ref) => ref.blockId)?.blockId;
                  const confirmed = receipt.data?.clientApplied !== false && receipt.status === "success";
                  return (
                    <button
                      key={receipt.id}
                      type="button"
                      className="block w-full rounded-md border border-border px-2 py-1 text-left text-[12px] hover:bg-muted"
                      onClick={() => blockId && onFocusRef?.(receipt.refs.find((ref) => ref.blockId))}
                    >
                      {checkpointLabel(receipt)}
                      {receipt.revision != null ? ` · revision ${receipt.revision}` : ""}
                      {confirmed ? " · visible" : " · saved, waiting for the open dashboard"}
                    </button>
                  );
                })}
              </CollapsibleContent>
            </Collapsible>
          ) : null}
          {(selected?.receipts || []).map((receipt) => (
            <ReceiptCard key={receipt.id} receipt={receipt} onFocusRef={onFocusRef} />
          ))}
        </div>
      ) : null}

      {suggestions.length ? (
        <div className="flex gap-1 overflow-x-auto border-t border-border px-3 py-1.5" data-jarvis-suggestions="true">
          {suggestions.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSuggestion?.(item.label)}
              className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[12px] hover:bg-muted"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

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
    </aside>
  );
}
