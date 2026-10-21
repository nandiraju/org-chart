import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// jsdom lacks these browser APIs used by the chart wrapper.
if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
}

// d3-interpolate reads `svgElement.transform.baseVal.consolidate()` during transitions;
// jsdom has no SVG geometry, so return an empty list (interpreted as identity).
if (typeof SVGElement !== 'undefined' && !('transform' in SVGElement.prototype)) {
  Object.defineProperty(SVGElement.prototype, 'transform', {
    configurable: true,
    get: () => ({ baseVal: { consolidate: () => null } }),
  });
}

// d3-zoom reads `svg.width.baseVal.value` to compute the zoom extent.
if (typeof SVGSVGElement !== 'undefined' && !('width' in SVGSVGElement.prototype)) {
  for (const dim of ['width', 'height'] as const) {
    Object.defineProperty(SVGSVGElement.prototype, dim, {
      configurable: true,
      get(this: SVGSVGElement) {
        return { baseVal: { value: parseFloat(this.getAttribute(dim) ?? '0') || 0 } };
      },
    });
  }
}
