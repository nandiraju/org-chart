import { describe, expect, it, vi } from 'vitest';
import {
  CURRENT_CHART_KEY,
  DEFAULT_CHART_ID,
  LAYOUT_KEY,
  STORAGE_KEY,
  THEME_KEY,
  loadCharts,
  loadCurrentChartId,
  loadLayout,
  loadTheme,
  saveCharts,
  saveCurrentChartId,
} from './storage';

describe('loadCharts', () => {
  it('returns a default chart when nothing is stored', () => {
    const charts = loadCharts();
    expect(Object.keys(charts)).toEqual([DEFAULT_CHART_ID]);
    expect(charts[DEFAULT_CHART_ID].data).toHaveLength(1);
  });

  it('recovers from corrupted JSON and keeps a backup', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.setItem(STORAGE_KEY, '{not json');
    const charts = loadCharts();
    expect(Object.keys(charts)).toEqual([DEFAULT_CHART_ID]);
    expect(localStorage.getItem(`${STORAGE_KEY}_corrupt_backup`)).toBe('{not json');
  });

  it('ignores wrong shapes', () => {
    localStorage.setItem(STORAGE_KEY, '[1,2,3]');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(Object.keys(loadCharts())).toEqual([DEFAULT_CHART_ID]);
  });

  it('strips leaked d3 fields, drops invalid members and migrates the expired default avatar', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        c1: {
          id: 'c1',
          name: 'Team',
          data: [
            { id: '1', parentId: '', name: 'A', role: 'R', _expanded: true, _pagingStep: 2000, imageUrl: 'https://media.licdn.com/dms/image/v2/D5603AQEKX1AlF8EWIA/old.jpg' },
            { id: '', name: 'no id' },
            null,
            { id: '2', parentId: '1', name: 'B', role: 'R', imageUrl: 'https://x/y.png' },
          ],
        },
      }),
    );
    const charts = loadCharts();
    expect(charts.c1.data).toEqual([
      { id: '1', parentId: '', name: 'A', role: 'R' },
      { id: '2', parentId: '1', name: 'B', role: 'R', imageUrl: 'https://x/y.png' },
    ]);
  });
});

describe('saveCharts', () => {
  it('persists and reports success', () => {
    const charts = loadCharts();
    expect(saveCharts(charts)).toBe(true);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(charts);
  });

  it('saves the current chart id independently of the charts', () => {
    expect(saveCurrentChartId('abc')).toBe(true);
    expect(localStorage.getItem(CURRENT_CHART_KEY)).toBe('abc');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('reports failure when storage throws (quota exceeded)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(saveCharts(loadCharts())).toBe(false);
    expect(saveCurrentChartId('abc')).toBe(false);
  });
});

describe('preferences', () => {
  it('validates current chart id against available charts', () => {
    const charts = loadCharts();
    localStorage.setItem(CURRENT_CHART_KEY, 'missing');
    expect(loadCurrentChartId(charts)).toBe(DEFAULT_CHART_ID);
  });

  it('validates theme and layout values', () => {
    localStorage.setItem(THEME_KEY, 'hacker');
    localStorage.setItem(LAYOUT_KEY, 'diagonal');
    expect(loadTheme()).toBe('dark');
    expect(loadLayout()).toBe('top');
    localStorage.setItem(THEME_KEY, 'light');
    localStorage.setItem(LAYOUT_KEY, 'left');
    expect(loadTheme()).toBe('light');
    localStorage.setItem(THEME_KEY, 'aura'); // retired theme
    expect(loadTheme()).toBe('dark');
    expect(loadLayout()).toBe('left');
  });
});
