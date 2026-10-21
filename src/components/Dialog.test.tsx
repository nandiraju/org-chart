import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { Dialog } from './Dialog';

function renderDialog(children = <button type="button">Only</button>, onClose = vi.fn()) {
  render(
    <Dialog labelledBy="t" describedBy="d" onClose={onClose} testId="dlg" className="extra">
      <h2 id="t">Title</h2>
      <p id="d">Description</p>
      {children}
    </Dialog>,
  );
  return { onClose, panel: screen.getByTestId('dlg') };
}

describe('Dialog', () => {
  it('renders an accessible modal panel', () => {
    const { panel } = renderDialog();
    const dialog = screen.getByRole('dialog', { name: 'Title' });
    expect(dialog).toBe(panel);
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Description');
    expect(dialog).toHaveClass('modal-panel', 'extra');
  });

  it('supports the alertdialog role', () => {
    render(
      <Dialog labelledBy="t" role="alertdialog" onClose={() => {}}>
        <h2 id="t">Alert</h2>
      </Dialog>,
    );
    expect(screen.getByRole('alertdialog', { name: 'Alert' })).toBeInTheDocument();
  });

  it('focuses the [data-autofocus] element when present', () => {
    renderDialog(
      <>
        <button type="button">First</button>
        <input aria-label="Preferred" data-autofocus />
      </>,
    );
    expect(screen.getByLabelText('Preferred')).toHaveFocus();
  });

  it('otherwise focuses the first focusable element, skipping disabled ones', () => {
    renderDialog(
      <>
        <button type="button" disabled>
          Disabled
        </button>
        <button type="button">Enabled</button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Enabled' })).toHaveFocus();
  });

  it('focuses the panel itself when it has no focusable content', () => {
    const { panel } = renderDialog(<span>Nothing to focus</span>);
    expect(panel).toHaveFocus();
  });

  it('respects a child that already took focus on mount (autoFocus)', () => {
    renderDialog(
      <>
        <button type="button">First</button>
        <input aria-label="Auto" autoFocus />
      </>,
    );
    expect(screen.getByLabelText('Auto')).toHaveFocus();
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on backdrop mousedown but not on mousedown inside the panel', () => {
    const { onClose, panel } = renderDialog();
    fireEvent.mouseDown(panel);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(panel.parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('traps Tab focus inside the dialog in both directions', async () => {
    const user = userEvent.setup();
    renderDialog(
      <>
        <button type="button">A</button>
        <button type="button">B</button>
      </>,
    );
    const a = screen.getByRole('button', { name: 'A' });
    const b = screen.getByRole('button', { name: 'B' });
    expect(a).toHaveFocus();
    await user.tab();
    expect(b).toHaveFocus();
    await user.tab();
    expect(a).toHaveFocus();
    await user.tab({ shift: true });
    expect(b).toHaveFocus();
  });

  it('restores focus to the opener when closed', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          {open && (
            <Dialog labelledBy="h" onClose={() => setOpen(false)}>
              <h2 id="h">Harness</h2>
              <button type="button">Inside</button>
            </Dialog>
          )}
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await user.click(opener);
    expect(screen.getByRole('button', { name: 'Inside' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
  });

  it('always calls the latest onClose callback', async () => {
    const user = userEvent.setup();
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(
      <Dialog labelledBy="t" onClose={first}>
        <h2 id="t">T</h2>
      </Dialog>,
    );
    rerender(
      <Dialog labelledBy="t" onClose={second}>
        <h2 id="t">T</h2>
      </Dialog>,
    );
    await user.keyboard('{Escape}');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
