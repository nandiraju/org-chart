declare module 'd3-org-chart' {
  /** Minimal shape of the d3-hierarchy node objects that d3-org-chart passes to callbacks. */
  export interface OrgChartNode<T> {
    id: string;
    data: T & {
      _expanded?: boolean;
      _highlighted?: boolean;
      _upToTheRootHighlighted?: boolean;
      _centered?: boolean;
      _directSubordinates?: number;
      _totalSubordinates?: number;
    };
    depth: number;
    width: number;
    height: number;
    parent: OrgChartNode<T> | null;
    children?: OrgChartNode<T>[];
  }

  type NodeFn<T, R> = (node: OrgChartNode<T>) => R;

  export interface FitOptions<T> {
    animate?: boolean;
    nodes?: OrgChartNode<T>[];
    scale?: boolean;
    onCompleted?: () => void;
  }

  export class OrgChart<T = unknown> {
    constructor();
    container(selector: string | HTMLElement): this;
    data(data: T[]): this;
    data(): T[];
    layout(layout: 'top' | 'left' | 'bottom' | 'right'): this;
    svgWidth(width: number): this;
    svgHeight(height: number): this;
    rootMargin(margin: number): this;
    duration(duration: number): this;
    compact(compact: boolean): this;
    nodeId(fn: (d: T) => string): this;
    parentNodeId(fn: (d: T) => string | undefined): this;
    nodeHeight(fn: NodeFn<T, number>): this;
    nodeWidth(fn: NodeFn<T, number>): this;
    childrenMargin(fn: NodeFn<T, number>): this;
    compactMarginBetween(fn: NodeFn<T, number>): this;
    compactMarginPair(fn: NodeFn<T, number>): this;
    neighbourMargin(fn: (a: OrgChartNode<T>, b: OrgChartNode<T>) => number): this;
    onNodeClick(fn: (node: OrgChartNode<T>) => void): this;
    nodeContent(fn: (node: OrgChartNode<T>, index: number, arr: unknown[], state: unknown) => string): this;
    buttonContent(fn: (args: { node: OrgChartNode<T> & { data: { _directSubordinatesPaging?: number } }; state: { layout: 'top' | 'left' | 'bottom' | 'right' } }) => string): this;
    linkUpdate(fn: (this: SVGPathElement, node: OrgChartNode<T>, index: number, arr: unknown[]) => void): this;
    nodeUpdate(fn: (this: SVGGElement, node: OrgChartNode<T>, index: number, arr: unknown[]) => void): this;
    render(): this;
    fit(options?: FitOptions<T>): this;
    /** Sets the zoom level that `fit({ scale: false })` keeps. */
    initialZoom(level: number): this;
    expandAll(): this;
    collapseAll(): this;
    setExpanded(id: string, expanded?: boolean): this;
    setCentered(id: string): this;
    setHighlighted(id: string): this;
    setUpToTheRootHighlighted(id: string): this;
    clearHighlighting(): this;
    zoomIn(): void;
    zoomOut(): void;
    exportImg(options?: { full?: boolean; scale?: number; save?: boolean; backgroundColor?: string }): void;
    exportSvg(): this;
    getChartState(): Record<string, unknown>;
    /** Removes the SVG contents and the library's window resize listener. */
    clear(): void;
  }
}
