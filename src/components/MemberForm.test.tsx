import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemberForm, type MemberDraft } from './MemberForm';
import type { Member } from '../types';
import * as image from '../lib/image';

const people: Member[] = [
  { id: '1', parentId: '', name: 'Ada', role: 'CEO' },
  { id: '2', parentId: '1', name: 'Grace', role: 'CTO' },
];

const empty: MemberDraft = { name: '', role: '', imageUrl: '', details: '', parentId: '2' };

function renderForm(props: Partial<React.ComponentProps<typeof MemberForm>> = {}) {
  const onSubmit = vi.fn<(d: MemberDraft) => string | void>();
  const onCancel = vi.fn();
  render(<MemberForm mode="add" initial={empty} parentOptions={people} allowRoot={false} onSubmit={onSubmit} onCancel={onCancel} {...props} />);
  return { onSubmit, onCancel };
}

describe('MemberForm', () => {
  it('add mode renders as a named modal dialog with the name field focused', () => {
    renderForm();
    const dialog = screen.getByRole('dialog', { name: 'Add New Member' });
    expect(dialog).toHaveAttribute('data-testid', 'add-member-form');
    expect(within(dialog).getByLabelText('Full Name')).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: /add to chart/i })).toBeInTheDocument();
  });

  it('edit mode is titled "Edit Member" and pre-fills every field', () => {
    renderForm({
      mode: 'edit',
      initial: { name: 'Grace', role: 'CTO', imageUrl: 'https://x.test/a.png', details: '<b>hi</b>', parentId: '1' },
    });
    const dialog = screen.getByRole('dialog', { name: 'Edit Member' });
    expect(dialog).toHaveAttribute('data-testid', 'edit-member-form');
    expect(screen.getByLabelText('Full Name')).toHaveValue('Grace');
    expect(screen.getByLabelText('Role / Position')).toHaveValue('CTO');
    expect(screen.getByLabelText(/image url/i)).toHaveValue('https://x.test/a.png');
    expect(screen.getByLabelText(/responsibilities/i)).toHaveValue('<b>hi</b>');
    expect(screen.getByLabelText('Reports to')).toHaveValue('1');
    expect(screen.getByRole('button', { name: 'Update Member' })).toBeInTheDocument();
  });

  it('pre-selects the given manager and only offers a root option when allowed', () => {
    renderForm();
    const select = screen.getByLabelText('Reports to');
    expect(select).toHaveValue('2');
    expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['Ada (CEO)', 'Grace (CTO)']);
  });

  it('offers "No Parent (Root)" when allowRoot is set', () => {
    renderForm({ allowRoot: true, parentOptions: [], initial: { ...empty, parentId: '' } });
    expect(screen.getByLabelText('Reports to')).toHaveValue('');
    expect(screen.getByRole('option', { name: 'No Parent (Root)' })).toBeInTheDocument();
  });

  it('requires name and role (whitespace does not count)', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await user.type(screen.getByLabelText('Full Name'), '   ');
    await user.click(screen.getByRole('button', { name: /add to chart/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Name and role are required.');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits the full draft including a changed manager', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await user.type(screen.getByLabelText('Full Name'), 'Alan');
    await user.type(screen.getByLabelText('Role / Position'), 'Engineer');
    await user.type(screen.getByLabelText(/image url/i), 'https://x.test/p.png');
    await user.type(screen.getByLabelText(/responsibilities/i), 'Builds things');
    await user.selectOptions(screen.getByLabelText('Reports to'), '1');
    await user.click(screen.getByRole('button', { name: /add to chart/i }));
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Alan', role: 'Engineer', imageUrl: 'https://x.test/p.png', details: 'Builds things', parentId: '1' });
  });

  it('shows an error returned by onSubmit and clears it once the user edits', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    onSubmit.mockReturnValue('Server says no');
    await user.type(screen.getByLabelText('Full Name'), 'A');
    await user.type(screen.getByLabelText('Role / Position'), 'B');
    await user.click(screen.getByRole('button', { name: /add to chart/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Server says no');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Full Name'), 'x');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('submits with Enter from a text field', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await user.type(screen.getByLabelText('Full Name'), 'A');
    await user.type(screen.getByLabelText('Role / Position'), 'B{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Close button', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Close' }))],
    ['Cancel button', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Cancel' }))],
    ['Escape key', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('%s cancels without submitting', async (_label, act) => {
    const user = userEvent.setup();
    const { onSubmit, onCancel } = renderForm();
    await act(user);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('limits input lengths', () => {
    renderForm();
    expect(screen.getByLabelText('Full Name')).toHaveAttribute('maxLength', '100');
    expect(screen.getByLabelText('Role / Position')).toHaveAttribute('maxLength', '120');
    expect(screen.getByLabelText(/image url/i)).toHaveAttribute('maxLength', '2048');
    expect(screen.getByLabelText(/responsibilities/i)).toHaveAttribute('maxLength', '5000');
  });
});

describe('MemberForm image upload', () => {
  const file = new File(['x'], 'me.png', { type: 'image/png' });
  const filled: MemberDraft = { ...empty, name: 'N', role: 'R' };

  it('uses the uploaded picture instead of a URL, and can remove it', async () => {
    const user = userEvent.setup();
    vi.spyOn(image, 'fileToAvatar').mockResolvedValue('data:image/jpeg;base64,abc');
    const { onSubmit } = renderForm({ initial: { ...filled, imageUrl: 'https://x.test/a.png' } });

    await user.upload(screen.getByLabelText('Upload image'), file);
    expect(screen.getByAltText('Uploaded image preview')).toHaveAttribute('src', 'data:image/jpeg;base64,abc');
    expect(screen.getByLabelText(/image url/i)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: /add to chart/i }));
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ imageUrl: 'data:image/jpeg;base64,abc' }));

    await user.click(screen.getByRole('button', { name: 'Remove image' }));
    expect(screen.queryByAltText('Uploaded image preview')).toBeNull();
    await user.click(screen.getByRole('button', { name: /add to chart/i }));
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ imageUrl: '' }));
  });

  it('blocks submitting while the picture is still being processed', async () => {
    const user = userEvent.setup();
    vi.spyOn(image, 'fileToAvatar').mockReturnValue(new Promise(() => {}));
    const { onSubmit } = renderForm({ initial: filled });
    await user.upload(screen.getByLabelText(/upload image|processing/i), file);
    expect(screen.getByRole('button', { name: /add to chart/i })).toBeDisabled();
    await user.type(screen.getByLabelText('Full Name'), '{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows why a picture was rejected', async () => {
    const user = userEvent.setup();
    vi.spyOn(image, 'fileToAvatar').mockRejectedValue(new Error('That image could not be read.'));
    renderForm();
    await user.upload(screen.getByLabelText('Upload image'), file);
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read');
  });
});
