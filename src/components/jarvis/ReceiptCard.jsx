"use client";

import { capabilityLabel, publicRefLabel, publicSourceLabel, stepStatusLabel } from "@/lib/jarvis/ui/publicLabels";

export function ReceiptCard({ receipt, onFocusRef }) {
  if (!receipt) return null;
  const confirmed = receipt.data?.clientApplied;
  return (
    <article
      data-jarvis-receipt={receipt.status}
      className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[12.5px]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{capabilityLabel(receipt.capabilityId)}</span>
        <span className="text-muted-foreground">{stepStatusLabel(receipt.status)}</span>
      </div>
      <p className="mt-1 text-foreground">{receipt.explanation}</p>
      {confirmed === false ? (
        <p className="mt-1 text-muted-foreground">Saved on the project. The open dashboard has not confirmed visibility yet.</p>
      ) : null}
      {receipt.followUp ? (
        <p className="mt-1 text-muted-foreground">{receipt.followUp}</p>
      ) : null}
      {Array.isArray(receipt.sources) && receipt.sources.length ? (
        <ul className="mt-1 space-y-0.5 text-muted-foreground">
          {receipt.sources.map((source) => (
            <li key={source.sourceId || source.label}>
              {source.url ? (
                <a href={source.url} target="_blank" rel="noreferrer" className="underline">
                  {publicSourceLabel(source)}
                </a>
              ) : (
                publicSourceLabel(source)
              )}
              {source.coverage ? ` · ${source.coverage}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      {Array.isArray(receipt.refs) && receipt.refs.length ? (
        <ul className="mt-1 space-y-0.5">
          {receipt.refs.map((ref) => (
            <li key={`${ref.kind}-${ref.blockId || ref.datasetId || ref.projectId}`}>
              <button
                type="button"
                className="text-left text-[12px] underline"
                onClick={() => onFocusRef?.(ref)}
              >
                {publicRefLabel(ref)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
