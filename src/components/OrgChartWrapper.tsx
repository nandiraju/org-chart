import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import { OrgChart, type OrgChartNode } from 'd3-org-chart';
import type { Layout, Member } from '../types';
import { validateHierarchy } from '../lib/tree';
import { NODE_HEIGHT, NODE_WIDTH, renderExpandButton, renderNodeContent } from '../lib/nodeTemplate';

/** d3-org-chart mutates the objects it is given, so it only ever receives these private copies. */
type ChartDatum = Member & { _expanded?: boolean; _highlighted?: boolean; _upToTheRootHighlighted?: boolean };

/**
 * d3-org-chart rebuilds the tree from each datum's `_expanded` flag, which it reads as "this card is visible",
 * but its collapse button also clears the flag on the collapsed card itself, so the next rebuild would hide that
 * card. Call this before any rebuild to re-derive the flags from what is actually on screen.
 */
function syncExpandedFlags(chart: OrgChart<ChartDatum>, chartData: ChartDatum[]) {
  if (!chartData.length) return;
  const { root } = chart.getChartState() as { root?: OrgChartNode<ChartDatum> };
  if (!root) return;
  const visible = new Set<unknown>();
  const stack = [root];
  while (stack.length) {
    const node = stack.pop()!;
    visible.add(node.data);
    for (const child of node.children ?? []) stack.push(child);
  }
  for (const d of chartData) d._expanded = visible.has(d);
}

/**
 * Default view for a freshly loaded chart: everything on screen, shrinking as needed, but never enlarging
 * cards past their natural size (a one-person chart would otherwise fill the window).
 */
function frameChart(chart: OrgChart<ChartDatum>) {
  chart.fit({
    animate: false,
    onCompleted: () => {
      const { lastTransform } = chart.getChartState() as { lastTransform: { k: number } };
      if (lastTransform.k > 1) chart.initialZoom(1).fit({ animate: false, scale: false });
    },
  });
}

interface Props {
  /** Identity of the chart being shown. Changing it resets the view and per-node state. */
  chartId: string;
  data: Member[];
  layout?: Layout;
  onNodeClick: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}

export interface OrgChartRef {
  expandAll: () => void;
  collapseAll: () => void;
  fit: () => void;
  highlightNode: (id: string | null) => void;
}

export const OrgChartWrapper = forwardRef<OrgChartRef, Props>(function OrgChartWrapper(
  { chartId, data, onNodeClick, onEdit, onDelete, layout = 'top' },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<OrgChart<ChartDatum> | null>(null);
  const chartDataRef = useRef<ChartDatum[]>([]);
  const renderedLayoutRef = useRef<Layout | null>(null);
  const renderedChartIdRef = useRef<string | null>(null);
  /** A newly loaded chart still waiting for its default view (the container may have no size yet). */
  const needsFrameRef = useRef(false);
  const callbacksRef = useRef({ onNodeClick, onEdit, onDelete });

  // Keep the latest callbacks without re-initialising the chart when their identity changes.
  useLayoutEffect(() => {
    callbacksRef.current = { onNodeClick, onEdit, onDelete };
  });

  const issues = useMemo(() => validateHierarchy(data), [data]);
  const canRender = data.length > 0 && issues.length === 0;

  useImperativeHandle(ref, () => ({
    expandAll: () => {
      if (!chartRef.current || !chartDataRef.current.length) return;
      chartRef.current.expandAll();
      chartRef.current.fit();
    },
    collapseAll: () => {
      if (!chartRef.current || !chartDataRef.current.length) return;
      chartRef.current.collapseAll();
      chartRef.current.fit();
    },
    fit: () => {
      if (!chartRef.current || !chartDataRef.current.length) return;
      chartRef.current.fit();
    },
    highlightNode: (id: string | null) => {
      const chart = chartRef.current;
      const chartData = chartDataRef.current;
      if (!chart || !chartData.length) return;
      const found = !!id && chartData.some(d => d.id === id);
      // Nothing to clear: skip repainting every card (Escape in an empty search box lands here).
      if (!found && !chartData.some(d => d._highlighted)) return;
      syncExpandedFlags(chart, chartData);
      // Reset the flags ourselves (including nodes hidden in collapsed branches, which d3 skips).
      for (const d of chartData) {
        d._highlighted = false;
        d._upToTheRootHighlighted = false;
      }
      if (found) {
        // setHighlighted expands all ancestors and marks the node as centered. One render only:
        // clearHighlighting() would repaint every card first.
        chart.setHighlighted(id!).render();
      } else {
        chart.clearHighlighting();
      }
    },
  }), []);

  // One-time setup: chart instance + delegated DOM listeners.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = new OrgChart<ChartDatum>();
    // d3 animates with its own JS transitions, which the CSS reduced-motion rule can't reach.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) chart.duration(0);
    chartRef.current = chart;

    const findAction = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>('[data-action]') : null;

    const runAction = (el: HTMLElement) => {
      const id = el.dataset.id;
      if (!id) return;
      if (el.dataset.action === 'edit') callbacksRef.current.onEdit(id);
      if (el.dataset.action === 'delete') callbacksRef.current.onDelete(id);
    };

    // Capture phase so we run before d3's node click/keydown handlers and can stop them.
    const handleClick = (event: MouseEvent) => {
      const el = findAction(event.target);
      if (!el) return;
      event.stopPropagation();
      event.preventDefault();
      runAction(el);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const el = findAction(event.target);
      if (!el) return;
      event.stopPropagation();
      event.preventDefault();
      runAction(el);
    };
    // `error` does not bubble, so listen in the capture phase to swap broken avatars.
    const handleImageError = (event: Event) => {
      const img = event.target;
      if (img instanceof HTMLImageElement && img.dataset.fallback && img.src !== img.dataset.fallback) {
        img.src = img.dataset.fallback;
      }
    };

    // d3-zoom claims every wheel event, so long card details could never be scrolled. Keep those from reaching it
    // (ctrl+wheel is a pinch gesture and still zooms the chart).
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || !(event.target instanceof Element)) return;
      const details = event.target.closest('.org-node__details');
      if (details && details.scrollHeight > details.clientHeight) event.stopPropagation();
    };

    container.addEventListener('wheel', handleWheel, { capture: true, passive: true });
    container.addEventListener('click', handleClick, true);
    container.addEventListener('keydown', handleKeyDown, true);
    container.addEventListener('error', handleImageError, true);

    let frame = 0;
    const observer = new ResizeObserver(entries => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = entries[0]?.contentRect;
        const current = chartRef.current;
        if (!rect || !current || rect.width === 0 || rect.height === 0) return;
        // Resize only the SVG viewport. A full render() would rebuild every card's HTML on every resize frame.
        current.svgWidth(rect.width).svgHeight(rect.height);
        const svg = container.querySelector('svg.svg-chart-container');
        svg?.setAttribute('width', String(rect.width));
        svg?.setAttribute('height', String(rect.height));
        if (needsFrameRef.current && chartDataRef.current.length) {
          needsFrameRef.current = false;
          frameChart(current);
        }
      });
    });
    observer.observe(container);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      chart.clear(); // also removes the window resize listener the library registers
      container.removeEventListener('wheel', handleWheel, true);
      container.removeEventListener('click', handleClick, true);
      container.removeEventListener('keydown', handleKeyDown, true);
      container.removeEventListener('error', handleImageError, true);
      container.replaceChildren();
      chartRef.current = null;
      chartDataRef.current = [];
      renderedLayoutRef.current = null;
      renderedChartIdRef.current = null;
      needsFrameRef.current = false;
    };
  }, []);

  // Re-render when the chart, its data or the layout changes.
  useEffect(() => {
    const container = containerRef.current;
    const chart = chartRef.current;
    if (!container || !chart) return;

    // A different chart shares nothing with the previous one. Wipe the old nodes straight away rather than
    // letting d3 animate them out (when every node leaves, its exit animation targets the old root's missing
    // parent and emits translate(NaN,NaN)), and forget per-node state so equal ids don't inherit it.
    const chartChanged = renderedChartIdRef.current !== null && renderedChartIdRef.current !== chartId;
    renderedChartIdRef.current = chartId;
    if (!chartChanged) syncExpandedFlags(chart, chartDataRef.current);

    if (chartChanged || !canRender) {
      // render() with empty data removes the node/link layers.
      chartDataRef.current = [];
      chart.container(container).data([]).render();
    }
    if (!canRender) return;

    // Preserve each node's expanded/collapsed and highlighted state across edits; new nodes start expanded.
    const previous = new Map(chartDataRef.current.map(d => [d.id, d]));
    const chartData: ChartDatum[] = data.map(m => {
      const before = previous.get(m.id);
      return { ...m, _expanded: before?._expanded ?? true, _highlighted: before?._highlighted ?? false };
    });
    chartDataRef.current = chartData;

    const rect = container.getBoundingClientRect();
    try {
      chart
        .container(container)
        .data(chartData)
        .layout(layout)
        .svgWidth(rect.width)
        .svgHeight(rect.height)
        .rootMargin(0)
        .nodeId(d => d.id)
        .parentNodeId(d => d.parentId || undefined)
        .nodeHeight(() => NODE_HEIGHT)
        .nodeWidth(() => NODE_WIDTH)
        .childrenMargin(() => 50)
        .compactMarginBetween(() => 25)
        .compactMarginPair(() => 50)
        .onNodeClick(node => callbacksRef.current.onNodeClick(node.data.id))
        .nodeContent(node => renderNodeContent(node.data, node.width, node.height, !!node.data._highlighted))
        .buttonContent(({ node, state }) =>
          renderExpandButton(state.layout, !!node.children, node.data._directSubordinatesPaging ?? node.children?.length ?? 0),
        )
        // Theme-aware links: SVG presentation attributes can't use var(), so set inline styles.
        .linkUpdate(function (node) {
          const highlighted = !!node.data._upToTheRootHighlighted;
          this.removeAttribute('stroke');
          this.style.stroke = highlighted ? 'var(--link-highlight)' : 'var(--link-color)';
          this.style.strokeWidth = highlighted ? '3px' : '1.5px';
        })
        // Highlight is drawn by the node HTML itself; suppress the library's pink rect stroke.
        .nodeUpdate(function () {
          this.querySelector('.node-rect')?.setAttribute('stroke', 'none');
        })
        .render();

      // Newly loaded (app start or chart switch). A switched chart would otherwise inherit the previous pan/zoom.
      if (chartChanged || renderedLayoutRef.current === null) needsFrameRef.current = true;
      else if (!needsFrameRef.current && renderedLayoutRef.current !== layout) chart.fit();
      renderedLayoutRef.current = layout;
      // WebKit can run the app before the stylesheet applies, leaving the container 0px high. Fitting then
      // scales the chart to zero, so wait for the ResizeObserver to report a real size.
      if (needsFrameRef.current && rect.width > 0 && rect.height > 0) {
        needsFrameRef.current = false;
        frameChart(chart);
      }
    } catch (error) {
      console.error('Error rendering Org Chart:', error);
    }
  }, [chartId, data, layout, canRender]);

  return (
    <div className="org-chart-host">
      <div
        className="org-chart-container"
        data-testid="org-chart-container"
        ref={containerRef}
        style={{ height: '100%', width: '100%', background: 'var(--bg-gradient)' }}
      />
      {data.length === 0 && (
        <div className="chart-overlay" role="status">
          <h2>This chart is empty</h2>
          <p>Click <strong>Add Member</strong> in the toolbar to get started.</p>
        </div>
      )}
      {data.length > 0 && issues.length > 0 && (
        <div className="chart-overlay chart-overlay--error" role="alert">
          <h2>This chart can’t be drawn</h2>
          <ul>
            {issues.map((issue, i) => (
              <li key={i}>{issue.message}</li>
            ))}
          </ul>
          <p>Edit the affected members so that everyone reports up to a single top-level member.</p>
        </div>
      )}
    </div>
  );
});
