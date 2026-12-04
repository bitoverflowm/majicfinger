"use client";

import {
  FORMULA_CATALOG_CATEGORIES,
  FORMULA_REFERENCE_NOTES,
  listFormulaEquationsCatalog,
} from "@/lib/columnFormula";

/**
 * Programmatic equation registry — same catalog as integration Enhancements/Equations.
 * Not user-authored formulas; the built-in function + Formualizer showcase list.
 */
export function FormulaEquationsCatalog({
  title = "Equations",
  intro = "Type these in a sheet cell after =. Click a column, cell, or sheet to drop a pointer ref (like 'Trades'!Size). Arithmetic, percentages, group-by-style SUMIF, lookups, and FILTER/UNIQUE are available on the Formualizer path. Lychee WHERE sugar is still supported.",
  className = "",
}) {
  const catalog = listFormulaEquationsCatalog();
  const byCategory = new Map();
  for (const item of catalog) {
    const key = item.category || "Math";
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(item);
  }
  const categoryOrder = [
    ...FORMULA_CATALOG_CATEGORIES.filter((name) => name !== "Patterns" && byCategory.has(name)),
    ...[...byCategory.keys()].filter((name) => !FORMULA_CATALOG_CATEGORIES.includes(name)),
  ];

  return (
    <div className={className}>
      {title ? <h2 className="text-[15px] font-semibold text-foreground">{title}</h2> : null}
      {intro ? (
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{intro}</p>
      ) : null}
      {categoryOrder.map((category) => (
        <section key={category} className="mt-4">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{category}</h3>
          <ul className="mt-2 space-y-3">
            {byCategory.get(category).map((item) => (
              <li key={item.name}>
                <p className="font-mono text-[12px] font-semibold text-foreground">{item.format}</p>
                <p className="text-[12px] leading-snug text-muted-foreground">{item.description}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="mt-5">
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          Patterns &amp; references
        </h3>
        <ul className="mt-2 space-y-3">
          {FORMULA_REFERENCE_NOTES.map((item) => (
            <li key={item.format}>
              <p className="font-mono text-[12px] font-semibold text-foreground">{item.format}</p>
              <p className="text-[12px] leading-snug text-muted-foreground">{item.description}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
