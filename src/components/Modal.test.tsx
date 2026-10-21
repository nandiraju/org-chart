import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal, type ModalConfig } from './Modal';

function renderModal(config: Partial<ModalConfig> = {}) {
  const onClose = vi.fn();
  const onConfirm = vi.fn();
  render(<Modal config={{ type: 'confirm', title: 'Title', description: 'Desc', onConfirm, ...config }} onClose={onClose} />);
  return { onClose, onConfirm };
}

describe('Modal', () => {
  it('prompt: focuses and selects the default value, confirms the trimmed value with Enter', async () => {
    const user = userEvent.setup();
    const { onClose, onConfirm } = renderModal({ type: 'prompt', title: 'Name it', defaultValue: 'Draft' });
    const input = screen.getByRole('textbox', { name: 'Name it' }) as HTMLInputElement;
    expect(input).toHaveFocus();
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 5]);

    await user.keyboard('  Final  {Enter}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith('Final');
  });

  it('prompt: disables confirm for blank input and ignores Enter', async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderModal({ type: 'prompt', defaultValue: '' });
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    await user.type(screen.getByRole('textbox'), '   {Enter}');
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('confirm: focuses the confirm button, uses custom label and danger style', () => {
    renderModal({ confirmLabel: 'Delete', danger: true });
    const confirm = screen.getByRole('button', { name: 'Delete' });
    expect(confirm).toHaveFocus();
    expect(confirm).toHaveClass('btn-danger');
    expect(screen.getByRole('dialog', { name: 'Title' })).toHaveAccessibleDescription('Desc');
  });

  it('confirm: Cancel closes without confirming', async () => {
    const user = userEvent.setup();
    const { onClose, onConfirm } = renderModal();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('closes before running onConfirm so a follow-up modal is not overwritten', async () => {
    const user = userEvent.setup();
    const order: string[] = [];
    render(
      <Modal
        config={{ type: 'confirm', title: 'T', description: 'D', onConfirm: () => order.push('confirm') }}
        onClose={() => order.push('close')}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'OK' }));
    expect(order).toEqual(['close', 'confirm']);
  });

  it('alert: uses the alertdialog role, has only an OK button and lists details', async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal({ type: 'alert', onConfirm: undefined, details: ['first issue', 'second issue'] });
    const alert = screen.getByRole('alertdialog');
    expect(within(alert).queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(within(alert).getAllByRole('listitem').map(li => li.textContent)).toEqual(['first issue', 'second issue']);
    await user.click(within(alert).getByRole('button', { name: 'OK' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape closes the modal', async () => {
    const user = userEvent.setup();
    const { onClose, onConfirm } = renderModal();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
