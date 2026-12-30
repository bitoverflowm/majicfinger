"use client";

export function ApprovalCard({ approval, onDecide, disabled }) {
  if (!approval || approval.status !== "pending") return null;
  return (
    <div
      data-jarvis-approval="pending"
      className="rounded-xl border border-border bg-card p-3 text-[13px]"
    >
      <h3 className="font-semibold text-foreground">{approval.title}</h3>
      <p className="mt-1 text-muted-foreground">{approval.consequence}</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[12px]">
        <dt className="text-muted-foreground">Operation</dt>
        <dd className="truncate">{approval.operation}</dd>
        <dt className="text-muted-foreground">Scope</dt>
        <dd>{approval.scope}</dd>
        <dt className="text-muted-foreground">Visibility</dt>
        <dd>{approval.visibility}</dd>
        <dt className="text-muted-foreground">Estimated credits</dt>
        <dd>{approval.estimatedCredits}</dd>
      </dl>
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onDecide?.("denied")}
          className="rounded-md px-2.5 py-1.5 text-[12.5px] text-muted-foreground hover:bg-muted"
        >
          Deny
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onDecide?.("approved")}
          className="rounded-md bg-[#E63946] px-2.5 py-1.5 text-[12.5px] font-medium text-white"
        >
          Approve
        </button>
      </div>
    </div>
  );
}
