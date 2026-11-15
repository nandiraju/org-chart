import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tooltip } from './Tooltip';

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

/** Gives the anchor wrapper and the tooltip deterministic geometry (jsdom has no layout). */
function mockGeometry(anchor: DOMRect, tipWidth: number) {
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('tooltip-container')) return anchor;
    if (this.getAttribute('role') === 'tooltip') {
      const left = parseFloat(this.style.left) - tipWidth / 2; // top/bottom tooltips are centred via translate(-50%)
      return rect(left, parseFloat(this.style.top), tipWidth, 40);
    }
    return rect(0, 0, 0, 0);
  });
}

afterEach(() => vi.restoreAllMocks());

describe('Tooltip', () => {
  it('shows on hover with title and description, and hides on leave', async () => {
    const user = userEvent.setup();
    render(
      <Tooltip content="Save" description="Saves now">
        <button type="button">Target</button>
      </Tooltip>,
    );
    expect(screen.queryByRole('tooltip')).toBeNull();
    await user.hover(screen.getByRole('button'));
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('Save');
    expect(tip).toHaveTextContent('Saves now');
    expect(tip.parentElement).toBe(document.body); // rendered in a portal
    await user.unhover(screen.getByRole('button'));
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows on keyboard focus, links itself via aria-describedby, and hides on blur', async () => {
    const user = userEvent.setup();
    render(
      <Tooltip content="Hint">
        <button type="button">Target</button>
      </Tooltip>,
    );
    await user.tab();
    const tip = screen.getByRole('tooltip');
    expect(screen.getByRole('button').parentElement).toHaveAttribute('aria-describedby', tip.id);
    await user.tab();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it.each([
    ['bottom', { top: '128px', left: '150px' }],
    ['top', { top: '92px', left: '150px' }],
    ['left', { top: '110px', left: '92px' }],
    ['right', { top: '110px', left: '208px' }],
  ] as const)('positions a %s tooltip next to its anchor', async (position, expected) => {
    const user = userEvent.setup();
    mockGeometry(rect(100, 100, 100, 20), 0);
    render(
      <Tooltip content="Tip" position={position}>
        <button type="button">Target</button>
      </Tooltip>,
    );
    await user.hover(screen.getByRole('button'));
    expect(screen.getByRole('tooltip').style).toMatchObject(expected);
  });

  it('Escape dismisses a visible tooltip and other keys do not', async () => {
    const user = userEvent.setup();
    render(
      <Tooltip content="Save">
        <button type="button">Target</button>
      </Tooltip>,
    );
    await user.tab(); // keyboard focus shows the tooltip
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    await user.keyboard('a');
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(screen.getByRole('button')).toHaveFocus(); // dismissing must not steal or move focus
  });

  it('nudges a tooltip left when it would overflow the right edge of the viewport', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('innerWidth', 1000);
    mockGeometry(rect(960, 10, 30, 30), 200); // centred at 975 → would span 875..1075
    render(
      <Tooltip content="Edge" position="bottom">
        <button type="button">Target</button>
      </Tooltip>,
    );
    await user.hover(screen.getByRole('button'));
    // Right edge must end 8px inside the viewport: 1075 - 992 = 83px shift.
    expect(screen.getByRole('tooltip').style.left).toBe(`${975 - 83}px`);
    vi.unstubAllGlobals();
  });

  it('nudges a tooltip right when it would overflow the left edge of the viewport', async () => {
    const user = userEvent.setup();
    mockGeometry(rect(0, 10, 20, 30), 100); // centred at 10 → would span -40..60
    render(
      <Tooltip content="Edge" position="bottom">
        <button type="button">Target</button>
      </Tooltip>,
    );
    await user.hover(screen.getByRole('button'));
    expect(screen.getByRole('tooltip').style.left).toBe(`${10 + 48}px`);
  });
});
