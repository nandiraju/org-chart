export const APP_NAME = 'Org Chart';
export const APP_TAGLINE = 'Team structure, clearly visualized.';
export const DEFAULT_DOCUMENT_TITLE = `${APP_NAME} — ${APP_TAGLINE}`;
export const TITLE_TEMPLATE = `%s — ${APP_NAME}`;

const GENERIC_CHART_NAMES = new Set(['', 'Default Chart', APP_NAME]);

/**
 * Formats the browser document title using the `%s — Org Chart` template for
 * custom named charts, or falls back to the flagship product title.
 */
export function formatDocumentTitle(chartName?: string): string {
  const trimmed = chartName?.trim() ?? '';
  if (GENERIC_CHART_NAMES.has(trimmed)) return DEFAULT_DOCUMENT_TITLE;
  return TITLE_TEMPLATE.replace('%s', trimmed);
}
