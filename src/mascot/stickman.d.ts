/** The parts of the stick-figure rig (stickman.js) that the landing page mascot uses. */
export default class StickMan {
  constructor(svg: SVGSVGElement, options?: { groundY?: number; look?: Record<string, string | number> });
  /** Plain numbers that drive every joint. Tween them with GSAP. */
  state: Record<string, number>;
  emote(name: 'smile' | 'happy' | 'excited' | 'wink' | 'surprised' | 'smug', options?: { faceOnly?: boolean }): this;
  /** Watch a point given in the SVG's viewBox coordinates. No arguments: look ahead. */
  lookAt(x?: number, y?: number): this;
  destroy(): void;
  /** A full standing pose with the given joints changed. */
  static body(pose: Record<string, number>): Record<string, number>;
}
