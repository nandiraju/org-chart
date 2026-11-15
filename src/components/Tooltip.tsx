import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipProps {
  children: React.ReactNode;
  content: string;
  description?: string;
  position?: 'top' | 'bottom' | 'left' | 'right';
}

const GAP = 8;
/** Minimum distance kept between a tooltip and the viewport edge. */
const EDGE = 8;

/**
 * Tooltip rendered in a portal with fixed positioning so it is never clipped by
 * overflow containers. Shows on hover and on keyboard focus, and is nudged
 * horizontally to stay inside the viewport.
 */
export const Tooltip: React.FC<TooltipProps> = ({ children, content, description, position = 'right' }) => {
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [shift, setShift] = useState(0);
  const anchorRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  const show = useCallback(() => {
    if (!anchorRef.current) return;
    const r = anchorRef.current.getBoundingClientRect();
    const map = {
      top: { top: r.top - GAP, left: r.left + r.width / 2 },
      bottom: { top: r.bottom + GAP, left: r.left + r.width / 2 },
      left: { top: r.top + r.height / 2, left: r.left - GAP },
      right: { top: r.top + r.height / 2, left: r.right + GAP },
    };
    setShift(0);
    setCoords(map[position]);
  }, [position]);
  const hide = useCallback(() => setCoords(null), []);
  const isVisible = coords !== null;

  // Escape dismisses a visible tooltip without moving focus or the pointer (WCAG 1.4.13).
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isVisible, hide]);

  // After the tooltip is laid out, shift it back inside the viewport if it overflows.
  useLayoutEffect(() => {
    if (!coords || !tipRef.current) return;
    const rect = tipRef.current.getBoundingClientRect();
    const overflowRight = rect.right - (window.innerWidth - EDGE);
    const overflowLeft = EDGE - rect.left;
    const next = overflowRight > 0 ? -overflowRight : overflowLeft > 0 ? overflowLeft : 0;
    if (next !== 0) setShift(s => s + next);
  }, [coords]);

  const transforms = {
    top: 'translate(-50%, -100%)',
    bottom: 'translate(-50%, 0)',
    left: 'translate(-100%, -50%)',
    right: 'translate(0, -50%)',
  };

  const arrow: Record<typeof position, React.CSSProperties> = {
    right: { left: '-6px', top: '50%', transform: 'translateY(-50%)', borderWidth: '6px 6px 6px 0', borderColor: 'transparent var(--card-header-border) transparent transparent' },
    left: { right: '-6px', top: '50%', transform: 'translateY(-50%)', borderWidth: '6px 0 6px 6px', borderColor: 'transparent transparent transparent var(--card-header-border)' },
    top: { bottom: '-6px', left: `calc(50% - ${shift}px)`, transform: 'translateX(-50%)', borderWidth: '6px 6px 0 6px', borderColor: 'var(--card-header-border) transparent transparent transparent' },
    bottom: { top: '-6px', left: `calc(50% - ${shift}px)`, transform: 'translateX(-50%)', borderWidth: '0 6px 6px 6px', borderColor: 'transparent transparent var(--card-header-border) transparent' },
  };

  return (
    <div
      ref={anchorRef}
      className="tooltip-container"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      aria-describedby={isVisible ? tooltipId : undefined}
      style={{ position: 'relative', display: 'inline-block' }}
    >
      {children}
      {coords &&
        createPortal(
          <div
            ref={tipRef}
            id={tooltipId}
            role="tooltip"
            style={{ position: 'fixed', top: coords.top, left: coords.left + shift, transform: transforms[position], zIndex: 2000, pointerEvents: 'none' }}
          >
            <div
              className="tooltip-content"
              style={{
                position: 'relative',
                backgroundColor: 'var(--card-header-bg)',
                color: 'var(--text-primary)',
                padding: '8px 12px',
                borderRadius: '8px',
                border: '1px solid var(--card-header-border)',
                fontSize: '0.8rem',
                whiteSpace: 'nowrap',
                boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)',
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: description ? '2px' : '0' }}>{content}</div>
              {description && <div style={{ opacity: 0.7, fontSize: '0.7rem', whiteSpace: 'normal', minWidth: '150px', maxWidth: '240px' }}>{description}</div>}
              <div style={{ position: 'absolute', width: 0, height: 0, borderStyle: 'solid', ...arrow[position] }} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
