import { describe, expect, it } from 'vitest';
import { chooseLedge, isComfortable, jumpArc, seatX, styleFor } from './perch';

const view = { width: 1200, height: 800, nav: 68, unit: 0.15 };
const ledge = (left: number, top: number, width = 200, height = 120) => ({ left, top, width, height });

describe('isComfortable', () => {
  it('rejects ledges under the header, below the fold, off to the side or too small', () => {
    expect(isComfortable(ledge(100, 400), view)).toBe(true);
    expect(isComfortable(ledge(100, 100), view)).toBe(false);
    expect(isComfortable(ledge(100, 790), view)).toBe(false);
    expect(isComfortable(ledge(1300, 400), view)).toBe(false);
    expect(isComfortable(ledge(-300, 400), view)).toBe(false);
    expect(isComfortable(ledge(100, 400, 10), view)).toBe(false);
  });
});

describe('styleFor', () => {
  it('walks wide things, hangs from small thin ones and sits on the rest', () => {
    expect(styleFor({ width: 700, height: 50 })).toBe('walk');
    expect(styleFor({ width: 210, height: 46 })).toBe('hang');
    expect(styleFor({ width: 360, height: 280 })).toBe('sit');
    expect(styleFor({ width: 342, height: 280 }, 390)).toBe('walk'); // wide for a phone
  });
});

describe('isComfortable by style', () => {
  it('needs more room above to stand than to sit, and room below to hang', () => {
    expect(isComfortable(ledge(100, 165), view)).toBe(true);
    expect(isComfortable(ledge(100, 165, 600), view)).toBe(false);
    expect(isComfortable(ledge(100, 40, 200, 46), view)).toBe(true);
    expect(isComfortable(ledge(100, 650, 200, 46), view)).toBe(false);
  });
});

describe('seatX', () => {
  it('stays on the ledge and inside the screen', () => {
    expect(seatX(ledge(100, 0), 0, 1200)).toBe(136);
    expect(seatX(ledge(100, 0), 1, 1200)).toBe(264);
    expect(seatX(ledge(100, 0, 40), 0.9, 1200)).toBe(120);
    expect(seatX(ledge(1000, 0, 600), 1, 1200)).toBe(1164);
    expect(seatX(ledge(-100, 0, 300), 0, 1200)).toBe(36);
  });
});

describe('chooseLedge', () => {
  const steady = () => 0.5;

  it('never picks the current ledge or one out of view', () => {
    const ledges = [ledge(100, 400), ledge(100, 2000), ledge(600, 500)];
    expect(chooseLedge(ledges, view, { x: 100, y: 400 }, 0, steady)?.index).toBe(2);
  });

  it('returns null when nothing else is in view', () => {
    expect(chooseLedge([ledge(100, 400), ledge(100, 2000)], view, { x: 100, y: 400 }, 0, steady)).toBeNull();
  });

  it('sits on the far end of the ledge so it swings across', () => {
    const right = chooseLedge([ledge(600, 500)], view, { x: 100, y: 400 }, -1, steady)!;
    const left = chooseLedge([ledge(100, 500)], view, { x: 1100, y: 400 }, -1, steady)!;
    expect(right.fraction).toBeGreaterThan(0.5);
    expect(left.fraction).toBeLessThan(0.5);
  });
});

describe('chooseLedge placement', () => {
  it('prefers a ledge near the side of the page over one in the middle', () => {
    const ledges = [ledge(500, 480), ledge(950, 480)];
    expect(chooseLedge(ledges, view, { x: 600, y: 200 }, -1, () => 0.5)?.index).toBe(1);
  });
});

describe('jumpArc', () => {
  it('starts and ends on the ledges and rises above both in between', () => {
    const from = { x: 0, y: 300 };
    const to = { x: 400, y: 500 };
    expect(jumpArc(from, to, 0)).toEqual(from);
    expect(jumpArc(from, to, 1)).toEqual(to);
    expect(jumpArc(from, to, 0.3).y).toBeLessThan(from.y);
  });
});
