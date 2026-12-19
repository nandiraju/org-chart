const INTERACTIVE = 'a, button, input, textarea, select, label, [role="button"], .node-button-g';
const DOUBLE_TAP_MS = 300;

/**
 * Blocks pinch and double-tap page zoom. iOS Safari ignores `user-scalable=no`, so the viewport tag alone
 * is not enough. The chart's own pinch zoom is unaffected: d3-zoom still receives the touch events.
 */
export function installZoomLock(doc: Document = document): () => void {
  const controller = new AbortController();
  const options = { passive: false, signal: controller.signal };
  const block = (e: Event) => e.preventDefault();
  let lastTap = -Infinity;

  doc.addEventListener('gesturestart', block, options);
  doc.addEventListener('gesturechange', block, options);
  doc.addEventListener(
    'touchmove',
    e => {
      if (e.touches.length > 1) e.preventDefault();
    },
    options,
  );
  doc.addEventListener(
    'touchend',
    e => {
      const isDoubleTap = e.timeStamp - lastTap < DOUBLE_TAP_MS;
      lastTap = e.timeStamp;
      if (isDoubleTap && !(e.target instanceof Element && e.target.closest(INTERACTIVE))) e.preventDefault();
    },
    options,
  );

  return () => controller.abort();
}
