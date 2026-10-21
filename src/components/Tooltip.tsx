import React, { useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipProps {
  children: React.ReactNode;
  content: string;
  description?: string;
  position?: 'top' | 'bottom' | 'left' | 'right';
}

const GAP = 8;

/**
 * Tooltip rendered in a portal with fixed positioning so it is never clipped by
 * the scrollable sidebar. Shows on hover and on keyboard focus.
 */
export const Tooltip: React.FC<TooltipProps> = ({ children, content, description, position = 'right' }) => {
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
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
    setCoords(map[position]);
  }, [position]);
  const hide = useCallback(() => setCoords(null), []);
  const isVisible = coords !== null;

  const transforms = {
    top: 'translate(-50%, -100%)',
    bottom: 'translate(-50%, 0)',
    left: 'translate(-100%, -50%)',
    right: 'translate(0, -50%)',
  };

  const arrow: Record<typeof position, React.CSSProperties> = {
    right: { left: '-6px', top: '50%', transform: 'translateY(-50%)', borderWidth: '6px 6px 6px 0', borderColor: 'transparent var(--card-header-border) transparent transparent' },
    left: { right: '-6px', top: '50%', transform: 'translateY(-50%)', borderWidth: '6px 0 6px 6px', borderColor: 'transparent transparent transparent var(--card-header-border)' },
    top: { bottom: '-6px', left: '50%', transform: 'translateX(-50%)', borderWidth: '6px 6px 0 6px', borderColor: 'var(--card-header-border) transparent transparent transparent' },
    bottom: { top: '-6px', left: '50%', transform: 'translateX(-50%)', borderWidth: '0 6px 6px 6px', borderColor: 'transparent transparent var(--card-header-border) transparent' },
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
            id={tooltipId}
            role="tooltip"
            style={{ position: 'fixed', top: coords.top, left: coords.left, transform: transforms[position], zIndex: 2000, pointerEvents: 'none' }}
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
