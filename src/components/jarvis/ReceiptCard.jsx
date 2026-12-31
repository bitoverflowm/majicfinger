"use client";

export function ReceiptCard({ receipt }) {
  if (!receipt) return null;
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
              {source.label || source.sourceId}
              {source.coverage ? ` · ${source.coverage}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
