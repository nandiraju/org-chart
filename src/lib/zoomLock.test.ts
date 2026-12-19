import { afterEach, describe, expect, it } from 'vitest';
import { installZoomLock } from './zoomLock';

let uninstall: (() => void) | undefined;
afterEach(() => {
  uninstall?.();
  document.body.replaceChildren();
});

/** Dispatches an event and reports whether its default action was blocked. */
function blocked(target: EventTarget, type: string, extra: Record<string, unknown> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  for (const [key, value] of Object.entries(extra)) Object.defineProperty(event, key, { value });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('installZoomLock', () => {
  it('blocks pinch gestures but not one-finger moves', () => {
    uninstall = installZoomLock();
    expect(blocked(document, 'gesturestart')).toBe(true);
    expect(blocked(document, 'gesturechange')).toBe(true);
    expect(blocked(document, 'touchmove', { touches: [1, 2] })).toBe(true);
    expect(blocked(document, 'touchmove', { touches: [1] })).toBe(false);
  });

  it('blocks a quick second tap, except on controls', () => {
    uninstall = installZoomLock();
    const button = document.body.appendChild(document.createElement('button'));
    const tap = (target: Element, timeStamp: number) => blocked(target, 'touchend', { timeStamp });
    expect(tap(document.body, 1000)).toBe(false);
    expect(tap(document.body, 1100)).toBe(true);
    expect(tap(document.body, 2000)).toBe(false);
    expect(tap(button, 2100)).toBe(false);
  });

  it('can be removed', () => {
    installZoomLock()();
    expect(blocked(document, 'gesturestart')).toBe(false);
  });
});
