import type { Layout, Member, SavedChart, Theme } from '../types';
import { normalizeMember } from './tree';

export const STORAGE_KEY = 'org_viz_charts_v2';
export const CURRENT_CHART_KEY = 'org_viz_current_id';
export const THEME_KEY = 'theme';
export const LAYOUT_KEY = 'org_viz_layout';
export const DEFAULT_CHART_ID = 'default-chart';

/** The LinkedIn CDN URL previously used as the default avatar; it carried an expiry and now 403s. */
const LEGACY_DEFAULT_IMAGE_PREFIX = 'https://media.licdn.com/dms/image/v2/D5603AQEKX1AlF8EWIA/';

export function createInitialData(): Member[] {
  return [{ id: '1', parentId: '', name: 'John Doe', role: 'Founder & CEO' }];
}

export function createDefaultCharts(): Record<string, SavedChart> {
  return { [DEFAULT_CHART_ID]: { id: DEFAULT_CHART_ID, name: 'Default Chart', data: createInitialData() } };
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    console.error(`Failed to persist "${key}" (storage full or unavailable).`, error);
    return false;
  }
}

function sanitizeMember(raw: unknown): Member | null {
  if (!raw || typeof raw !== 'object') return null;
  const member = normalizeMember(raw as Record<string, unknown>);
  if (!member.id) return null;
  if (member.imageUrl?.startsWith(LEGACY_DEFAULT_IMAGE_PREFIX)) delete member.imageUrl;
  return member;
}

/**
 * Loads charts from localStorage, tolerating corrupted JSON, unexpected
 * shapes and d3-org-chart's leaked `_expanded`/`_pagingStep` fields.
 */
export function loadCharts(): Record<string, SavedChart> {
  const raw = safeGet(STORAGE_KEY);
  if (!raw) return createDefaultCharts();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid charts shape');
    const result: Record<string, SavedChart> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const chart = value as Partial<SavedChart>;
      const data = Array.isArray(chart.data) ? chart.data.map(sanitizeMember).filter((m): m is Member => m !== null) : [];
      const id = typeof chart.id === 'string' && chart.id ? chart.id : key;
      result[id] = { id, name: typeof chart.name === 'string' && chart.name.trim() ? chart.name : 'Untitled Chart', data };
    }
    return Object.keys(result).length ? result : createDefaultCharts();
  } catch (error) {
    console.error('Stored charts are corrupted; starting with defaults. Raw value kept under backup key.', error);
    safeSet(`${STORAGE_KEY}_corrupt_backup`, raw);
    return createDefaultCharts();
  }
}

/** Persists every chart. Returns false when storage is full or unavailable. */
export function saveCharts(charts: Record<string, SavedChart>): boolean {
  return safeSet(STORAGE_KEY, JSON.stringify(charts));
}

/** Persists which chart is open. Kept separate so switching charts doesn't re-serialise all of them. */
export function saveCurrentChartId(currentChartId: string): boolean {
  return safeSet(CURRENT_CHART_KEY, currentChartId);
}

export function loadCurrentChartId(charts: Record<string, SavedChart>): string {
  const saved = safeGet(CURRENT_CHART_KEY);
  return saved && charts[saved] ? saved : Object.keys(charts)[0] ?? DEFAULT_CHART_ID;
}

export function loadTheme(): Theme {
  const saved = safeGet(THEME_KEY);
  // Retired themes (e.g. 'aura') fall back to dark.
  return saved === 'light' ? 'light' : 'dark';
}

export function saveTheme(theme: Theme) {
  safeSet(THEME_KEY, theme);
}

export function loadLayout(): Layout {
  const saved = safeGet(LAYOUT_KEY);
  return saved === 'left' || saved === 'right' || saved === 'bottom' ? saved : 'top';
}

export function saveLayout(layout: Layout) {
  safeSet(LAYOUT_KEY, layout);
}
