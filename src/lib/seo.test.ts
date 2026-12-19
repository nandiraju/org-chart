import { describe, expect, it } from 'vitest';
import { APP_NAME, APP_TAGLINE, DEFAULT_DOCUMENT_TITLE, formatDocumentTitle } from './seo';

describe('formatDocumentTitle', () => {
  it('returns the flagship product title for empty or default chart names', () => {
    expect(DEFAULT_DOCUMENT_TITLE).toBe(`${APP_NAME} — ${APP_TAGLINE}`);
    expect(formatDocumentTitle()).toBe(DEFAULT_DOCUMENT_TITLE);
    expect(formatDocumentTitle('')).toBe(DEFAULT_DOCUMENT_TITLE);
    expect(formatDocumentTitle('   ')).toBe(DEFAULT_DOCUMENT_TITLE);
    expect(formatDocumentTitle('Default Chart')).toBe(DEFAULT_DOCUMENT_TITLE);
    expect(formatDocumentTitle('Org Chart')).toBe(DEFAULT_DOCUMENT_TITLE);
  });

  it('applies the "%s — Org Chart" title template for custom named charts', () => {
    expect(formatDocumentTitle('Engineering')).toBe('Engineering — Org Chart');
    expect(formatDocumentTitle('  Global Leadership  ')).toBe('Global Leadership — Org Chart');
  });
});
