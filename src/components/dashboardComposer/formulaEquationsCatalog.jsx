"use client";

import { FORMULA_CATALOG_EXTRA, FORMULA_FUNCTIONS, FORMULA_REFERENCE_NOTES } from "@/lib/columnFormula";

/**
 * Programmatic equation registry — same catalog as integration Enhancements/Equations.
 * Not user-authored formulas; the built-in function + reference list.
 */
export function FormulaEquationsCatalog({
  title = "Equations",
  intro = "Type these in a sheet cell. Use the column names you see, and click a column or cell to drop it into the equation.",
  className = "",
}) {
  const catalog = [...FORMULA_FUNCTIONS, ...FORMULA_CATALOG_EXTRA];
  return (
    <div className={className}>
      {title ? <h2 className="text-[15px] font-semibold text-foreground">{title}</h2> : null}
      {intro ? (
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{intro}</p>
      ) : null}
      <ul className="mt-4 space-y-3">
        {catalog.map((item) => (
          <li key={item.name}>
            <p className="font-mono text-[12px] font-semibold text-foreground">{item.format}</p>
            <p className="text-[12px] leading-snug text-muted-foreground">{item.description}</p>
          </li>
        ))}
      </ul>
      <h3 className="mt-5 text-[13px] font-semibold text-foreground">References</h3>
      <ul className="mt-2 space-y-3">
        {FORMULA_REFERENCE_NOTES.map((item) => (
          <li key={item.format}>
            <p className="font-mono text-[12px] font-semibold text-foreground">{item.format}</p>
            <p className="text-[12px] leading-snug text-muted-foreground">{item.description}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
