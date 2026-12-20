/**
 * Distinct shadcn Badge colors per Centaur asset class.
 * Used on Social Signals class badges and feed asset chips.
 * Filter tags sit on the always-dark Social Signals panel: one monochrome unselected
 * fill, and the same white selected fill as All classes. Color stays on the icons.
 */

const CLASS_BADGE = {
  crypto:
    "border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
  stocks:
    "border-sky-300 bg-sky-100 text-sky-950 hover:bg-sky-100 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100",
  indices:
    "border-violet-300 bg-violet-100 text-violet-950 hover:bg-violet-100 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-100",
  commodities:
    "border-yellow-400 bg-yellow-100 text-yellow-950 hover:bg-yellow-100 dark:border-yellow-700 dark:bg-yellow-950 dark:text-yellow-100",
  fx: "border-teal-300 bg-teal-100 text-teal-950 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-950 dark:text-teal-100",
  all: "border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-50",
};

const CLASS_BADGE_SELECTED = {
  crypto: "border-amber-700 bg-amber-600 text-white hover:bg-amber-600 dark:border-amber-400 dark:bg-amber-500 dark:text-amber-950",
  stocks: "border-sky-700 bg-sky-600 text-white hover:bg-sky-600 dark:border-sky-400 dark:bg-sky-500 dark:text-sky-950",
  indices:
    "border-violet-700 bg-violet-600 text-white hover:bg-violet-600 dark:border-violet-400 dark:bg-violet-500 dark:text-violet-950",
  commodities:
    "border-yellow-700 bg-yellow-500 text-yellow-950 hover:bg-yellow-500 dark:border-yellow-300 dark:bg-yellow-400 dark:text-yellow-950",
  fx: "border-teal-700 bg-teal-600 text-white hover:bg-teal-600 dark:border-teal-400 dark:bg-teal-500 dark:text-teal-950",
  all: "border-slate-900 bg-slate-900 text-white hover:bg-slate-900 dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900",
};

/**
 * Shared unselected look for Social Signals class filter tags.
 * Uses the dark-panel treatment in both site themes.
 */
export const CLASS_FILTER_TAG_UNSELECTED =
  "border-slate-600 bg-slate-800 text-slate-50 hover:bg-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-50 dark:hover:bg-slate-800";

/**
 * Shared selected look for Social Signals class filter tags.
 * White fill, matching selected All classes on the dark panel.
 */
export const CLASS_FILTER_TAG_SELECTED =
  "border-slate-100 bg-slate-100 text-slate-900 hover:bg-slate-100 dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-100";

/**
 * @param {string | null | undefined} className
 * @param {boolean} [selected]
 */
export function classBadgeClassName(className, selected = false) {
  const key = String(className || "all")
    .trim()
    .toLowerCase();
  const table = selected ? CLASS_BADGE_SELECTED : CLASS_BADGE;
  return table[key] || table.all;
}

/**
 * Filter-tag classes: monochrome when idle, white selected fill when on.
 * @param {string | null | undefined} _className
 * @param {boolean} [selected]
 */
export function classFilterTagClassName(_className, selected = false) {
  return selected ? CLASS_FILTER_TAG_SELECTED : CLASS_FILTER_TAG_UNSELECTED;
}
