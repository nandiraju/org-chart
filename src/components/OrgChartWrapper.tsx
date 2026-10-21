import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import { OrgChart } from 'd3-org-chart';
import type { Layout, Member } from '../types';
import { validateHierarchy } from '../lib/tree';
import { NODE_HEIGHT, NODE_WIDTH, renderExpandButton, renderNodeContent } from '../lib/nodeTemplate';

/** d3-org-chart mutates the objects it is given, so it only ever receives these private copies. */
type ChartDatum = Member & { _expanded?: boolean; _highlighted?: boolean };

interface Props {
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
  { data, onNodeClick, onEdit, onDelete, layout = 'top' },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<OrgChart<ChartDatum> | null>(null);
  const chartDataRef = useRef<ChartDatum[]>([]);
  const renderedLayoutRef = useRef<Layout | null>(null);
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
      if (!chart || !chartDataRef.current.length) return;
      chart.clearHighlighting();
      if (id && chartDataRef.current.some(d => d.id === id)) {
        // setHighlighted expands all ancestors and marks the node as centered.
        chart.setHighlighted(id).render();
      }
    },
  }), []);

  // One-time setup: chart instance + delegated DOM listeners.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    chartRef.current = new OrgChart<ChartDatum>();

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

    container.addEventListener('click', handleClick, true);
    container.addEventListener('keydown', handleKeyDown, true);
    container.addEventListener('error', handleImageError, true);

    let frame = 0;
    const observer = new ResizeObserver(entries => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = entries[0]?.contentRect;
        const chart = chartRef.current;
        if (!rect || !chart || rect.width === 0 || rect.height === 0) return;
        chart.svgWidth(rect.width).svgHeight(rect.height);
        if (chartDataRef.current.length) chart.render();
      });
    });
    observer.observe(container);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      container.removeEventListener('click', handleClick, true);
      container.removeEventListener('keydown', handleKeyDown, true);
      container.removeEventListener('error', handleImageError, true);
      container.replaceChildren();
      chartRef.current = null;
      chartDataRef.current = [];
      renderedLayoutRef.current = null;
    };
  }, []);

  // Re-render when data or layout changes.
  useEffect(() => {
    const container = containerRef.current;
    const chart = chartRef.current;
    if (!container || !chart) return;

    if (!canRender) {
      // Clear any previously drawn chart; render() with empty data removes the node/link layers.
      chartDataRef.current = [];
      chart.container(container).data([]).render();
      return;
    }

    // Preserve each node's expanded/collapsed state across edits; new nodes start expanded.
    const previous = new Map(chartDataRef.current.map(d => [d.id, d._expanded]));
    const chartData: ChartDatum[] = data.map(m => ({ ...m, _expanded: previous.get(m.id) ?? true }));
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

      if (renderedLayoutRef.current !== null && renderedLayoutRef.current !== layout) {
        chart.fit();
      }
      renderedLayoutRef.current = layout;
    } catch (error) {
      console.error('Error rendering Org Chart:', error);
    }
  }, [data, layout, canRender]);

  return (
    <div className="org-chart-host">
      <div
        className="org-chart-container"
        data-testid="org-chart-container"
        ref={containerRef}
        style={{ height: '100%', width: '100%', background: 'var(--bg-gradient)', overflow: 'hidden' }}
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
