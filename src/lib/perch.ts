/** Pure geometry for the landing page mascot: where it may sit and how it gets there. */

export interface Point {
  x: number;
  y: number;
}

/** Something on the page, in viewport pixels. */
export interface Ledge {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface View {
  width: number;
  height: number;
  /** Height of the sticky header. */
  nav: number;
  /** Pixels per unit of the figure's drawing. */
  unit: number;
}

/** Walk along wide things, hang from small ones, sit on everything else. */
export type Style = 'sit' | 'walk' | 'hang';

export function styleFor({ width, height }: Pick<Ledge, 'width' | 'height'>, viewWidth = Infinity): Style {
  // "Wide" is relative on a phone, where nothing reaches 440px.
  if (width >= Math.min(440, viewWidth * 0.8)) return 'walk';
  return height <= 60 ? 'hang' : 'sit';
}

/** How far the figure reaches above the top edge (sit, walk) or below the bottom edge (hang), in drawing units. */
const REACH: Record<Style, number> = { sit: 545, walk: 700, hang: 840 };
const FOOTROOM = 40;
const EDGE = 36;

export function isComfortable(ledge: Ledge, view: View): boolean {
  if (ledge.width < 40 || ledge.left + ledge.width <= EDGE || ledge.left >= view.width - EDGE) return false;
  const style = styleFor(ledge, view.width);
  const reach = REACH[style] * view.unit;
  if (style === 'hang') {
    const bottom = ledge.top + ledge.height;
    return bottom >= view.nav + 6 && bottom + reach <= view.height - 8;
  }
  return ledge.top >= view.nav + reach + 6 && ledge.top <= view.height - FOOTROOM;
}

/** Where to sit along a ledge: near one end, so the figure does not cover the middle of the content. */
export function seatX(ledge: Ledge, fraction: number, viewWidth: number): number {
  const inset = Math.min(EDGE, ledge.width / 2);
  const x = ledge.left + inset + (ledge.width - inset * 2) * fraction;
  return Math.min(Math.max(x, EDGE), viewWidth - EDGE);
}

/**
 * Picks the next branch: a comfortable ledge other than the current one, preferably a good swing away and a little
 * below the middle of the screen (where a reader scrolling down is heading).
 */
export function chooseLedge(
  ledges: Ledge[],
  view: View,
  from: Point,
  current: number,
  random: () => number = Math.random,
): { index: number; fraction: number } | null {
  let best: { index: number; fraction: number } | null = null;
  let bestScore = -Infinity;
  ledges.forEach((ledge, index) => {
    if (index === current || !isComfortable(ledge, view)) return;
    // Zig-zag: aim for the end of the ledge that is further from where we are.
    const far = Math.abs(ledge.left - from.x) > Math.abs(ledge.left + ledge.width - from.x) ? 0 : 1;
    const fraction = far === 0 ? 0.04 + random() * 0.14 : 0.82 + random() * 0.14;
    const dx = seatX(ledge, fraction, view.width) - from.x;
    const swing = Math.min(Math.hypot(dx, ledge.top - from.y), 500) / 500;
    const height = 1 - Math.abs(ledge.top / view.height - 0.6);
    // The page is a centred column, so the outer sides are where the figure hides the least text.
    const aside = Math.abs((from.x + dx) / view.width - 0.5);
    // A change of pose is more fun than the same one again.
    const variety = ledges[current] && styleFor(ledges[current], view.width) !== styleFor(ledge, view.width) ? 0.6 : 0;
    const score = swing + height + aside + variety + random() * 0.7;
    if (score > bestScore) {
      bestScore = score;
      best = { index, fraction };
    }
  });
  return best;
}

/** A point of the leap: straight line from `from` to `to`, lifted by a parabola. `p` runs 0 to 1. */
export function jumpArc(from: Point, to: Point, p: number): Point {
  const lift = Math.min(160, 50 + Math.hypot(to.x - from.x, to.y - from.y) * 0.22);
  return {
    x: from.x + (to.x - from.x) * p,
    y: from.y + (to.y - from.y) * p - 4 * lift * p * (1 - p),
  };
}
