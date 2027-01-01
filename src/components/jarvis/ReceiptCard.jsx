"use client";

export function ReceiptCard({ receipt, onFocusRef }) {
  if (!receipt) return null;
  const confirmed = receipt.data?.clientApplied;
  return (
    <article
      data-jarvis-receipt={receipt.status}
      className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-[12.5px]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{receipt.capabilityId}</span>
        <span className="text-muted-foreground">{receipt.status}</span>
      </div>
      <p className="mt-1 text-foreground">{receipt.explanation}</p>
      {confirmed === false ? (
        <p className="mt-1 text-muted-foreground">Saved on the project. The open dashboard has not confirmed visibility yet.</p>
      ) : null}
      {receipt.followUp ? (
        <p className="mt-1 text-muted-foreground">{receipt.followUp}</p>
      ) : null}
      {receipt.cost?.chargedCredits != null ? (
        <p className="mt-1 text-muted-foreground">
          Charged {receipt.cost.chargedCredits} credits
        </p>
      ) : null}
      {Array.isArray(receipt.sources) && receipt.sources.length ? (
        <ul className="mt-1 space-y-0.5 text-muted-foreground">
          {receipt.sources.map((source) => (
            <li key={source.sourceId}>
              {source.url ? (
                <a href={source.url} target="_blank" rel="noreferrer" className="underline">
                  {source.label || source.sourceId}
                </a>
              ) : (
                source.label || source.sourceId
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
                {ref.blockType || ref.kind || "reference"}
                {ref.revision != null ? ` · revision ${ref.revision}` : ""}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
