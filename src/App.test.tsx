import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { STORAGE_KEY } from './lib/storage';
import type { Member, SavedChart } from './types';

function seed(data: Member[], name = 'Seeded') {
  const charts: Record<string, SavedChart> = { seeded: { id: 'seeded', name, data } };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(charts));
}

function storedData(): Member[] {
  const charts = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as Record<string, SavedChart>;
  const id = localStorage.getItem('org_viz_current_id')!;
  return charts[id].data;
}

const team: Member[] = [
  { id: '1', parentId: '', name: 'Ada Lovelace', role: 'CEO' },
  { id: '2', parentId: '1', name: 'Grace Hopper', role: 'CTO' },
  { id: '3', parentId: '2', name: 'Alan Turing', role: 'Engineer' },
  { id: '4', parentId: '1', name: 'Katherine Johnson', role: 'CFO' },
];

const addForm = () => within(screen.getByTestId('add-member-form'));
const chart = () => screen.getByTestId('org-chart-container');

describe('App', () => {
  it('renders the default chart and draws its node', async () => {
    render(<App />);
    expect(screen.getByRole('combobox', { name: /select active chart/i })).toHaveDisplayValue('Default Chart');
    await waitFor(() => expect(chart().querySelector('[data-node-id="1"]')).not.toBeNull());
    expect(chart().textContent).toContain('John Doe');
  });

  it('adds a member under the selected manager and persists it', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    const form = addForm();
    await user.type(form.getByLabelText('Full Name'), 'Margaret Hamilton');
    await user.type(form.getByLabelText('Role / Position'), 'Lead Engineer');
    await user.selectOptions(form.getByLabelText('Reports to'), '2');
    await user.click(form.getByRole('button', { name: /add to chart/i }));

    const added = storedData().find(m => m.name === 'Margaret Hamilton');
    expect(added).toMatchObject({ parentId: '2', role: 'Lead Engineer' });
    expect(added!.id).toBeTruthy();
    await waitFor(() => expect(chart().textContent).toContain('Margaret Hamilton'));
    expect(form.getByLabelText('Full Name')).toHaveValue('');
  });

  it('does not offer a second root and validates required fields', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    const form = addForm();
    expect(within(form.getByLabelText('Reports to')).queryByText('No Parent (Root)')).toBeNull();
    await user.click(form.getByRole('button', { name: /add to chart/i }));
    expect(form.getByRole('alert')).toHaveTextContent(/required/i);
    expect(storedData()).toHaveLength(4);
  });

  it('rejects unsafe image URLs', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    const form = addForm();
    await user.type(form.getByLabelText('Full Name'), 'X');
    await user.type(form.getByLabelText('Role / Position'), 'Y');
    await user.type(form.getByLabelText(/image url/i), 'javascript:alert(1)');
    await user.click(form.getByRole('button', { name: /add to chart/i }));
    expect(form.getByRole('alert')).toHaveTextContent(/http/i);
    expect(storedData()).toHaveLength(4);
  });

  it('clicking a node selects it as the manager for new members', async () => {
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-node-id="3"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-node-id="3"] .org-node__name')!);
    expect(addForm().getByLabelText('Reports to')).toHaveValue('3');
  });

  it('edits a member from the node edit button, preventing cycles', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="edit"][data-id="2"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="edit"][data-id="2"]')!);

    const form = within(screen.getByTestId('edit-member-form'));
    const parentOptions = within(form.getByLabelText('Reports to')).getAllByRole('option').map(o => (o as HTMLOptionElement).value);
    // Grace (2) must not be able to report to herself or to her report Alan (3); and cannot become a second root.
    expect(parentOptions).toEqual(['1', '4']);

    await user.clear(form.getByLabelText('Role / Position'));
    await user.type(form.getByLabelText('Role / Position'), 'Chief Technology Officer');
    await user.selectOptions(form.getByLabelText('Reports to'), '4');
    await user.click(form.getByRole('button', { name: /update member/i }));

    expect(storedData().find(m => m.id === '2')).toMatchObject({ role: 'Chief Technology Officer', parentId: '4' });
    expect(screen.queryByTestId('edit-member-form')).toBeNull();
  });

  it('deletes a member and their reports after confirmation', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="delete"][data-id="2"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="delete"][data-id="2"]')!);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Grace Hopper');
    expect(dialog).toHaveTextContent('1 person');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(storedData().map(m => m.id)).toEqual(['1', '4']);
    await waitFor(() => expect(chart().querySelector('[data-node-id="3"]')).toBeNull());
  });

  it('cancelling delete (button or Escape) keeps data', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="delete"][data-id="4"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="delete"][data-id="4"]')!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(chart().querySelector('[data-action="delete"][data-id="4"]')!);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedData()).toHaveLength(4);
  });

  it('closes the edit form when the edited member is deleted', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="edit"][data-id="3"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="edit"][data-id="3"]')!);
    expect(screen.getByTestId('edit-member-form')).toBeInTheDocument();
    fireEvent.click(chart().querySelector('[data-action="delete"][data-id="2"]')!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(screen.queryByTestId('edit-member-form')).toBeNull();
  });

  it('shows an empty state after deleting the root, and lets you add a new root', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="delete"][data-id="1"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="delete"][data-id="1"]')!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(screen.getByText(/this chart is empty/i)).toBeInTheDocument();

    const form = addForm();
    expect(form.getByLabelText('Reports to')).toHaveValue('');
    await user.type(form.getByLabelText('Full Name'), 'New Boss');
    await user.type(form.getByLabelText('Role / Position'), 'CEO');
    await user.click(form.getByRole('button', { name: /add to chart/i }));
    expect(storedData()).toEqual([expect.objectContaining({ name: 'New Boss', parentId: '' })]);
  });

  it('shows a clear error overlay for invalid stored hierarchies instead of crashing', () => {
    seed([
      { id: '1', parentId: '', name: 'A', role: 'R' },
      { id: '2', parentId: '', name: 'B', role: 'R' },
    ]);
    render(<App />);
    expect(screen.getByRole('alert')).toHaveTextContent(/exactly one top-level member/i);
  });

  it('escapes HTML in member names (no XSS)', async () => {
    seed([{ id: '1', parentId: '', name: '<img src=x onerror="window.__pwned=1">', role: 'R' }]);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-node-id="1"]')).not.toBeNull());
    expect(chart().querySelector('.org-node__name img')).toBeNull();
    expect(chart().querySelector('.org-node__name')?.textContent).toContain('<img');
  });

  it('searches members and closes results after selection', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    const search = screen.getByRole('combobox', { name: /search members/i });
    await user.type(search, 'engin');
    const results = screen.getByRole('listbox');
    expect(within(results).getAllByRole('option')).toHaveLength(1);
    await user.click(within(results).getByRole('option', { name: /alan turing/i }));
    expect(search).toHaveValue('Alan Turing');
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.clear(search);
    await user.type(search, 'zzz');
    expect(screen.getByText(/no results found/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /clear search/i }));
    expect(search).toHaveValue('');
  });

  it('creates, switches and deletes charts', async () => {
    const user = userEvent.setup();
    seed(team, 'Team A');
    render(<App />);
    const select = screen.getByRole('combobox', { name: /select active chart/i });

    await user.click(screen.getByRole('button', { name: 'New chart' }));
    const input = within(screen.getByRole('dialog')).getByRole('textbox');
    await user.clear(input);
    await user.type(input, 'Team B{Enter}');
    expect(select).toHaveDisplayValue('Team B');
    expect(within(select).getAllByRole('option')).toHaveLength(2);

    await user.selectOptions(select, 'seeded');
    expect(select).toHaveDisplayValue('Team A');

    await user.click(screen.getByRole('button', { name: 'Delete chart' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(select).toHaveDisplayValue('Team B');

    await user.click(screen.getByRole('button', { name: 'Delete chart' }));
    const alert = screen.getByRole('alertdialog');
    expect(alert).toHaveTextContent(/only remaining chart/i);
    expect(within(alert).queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('does not allow empty chart names', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'New chart' }));
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByRole('textbox'));
    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });

  it('imports a CSV into a new chart', async () => {
    const user = userEvent.setup();
    render(<App />);
    const csv = 'id,parentId,name,role\n10,,"Doe, Jane",CEO\n11,10,Bob,"Eng ""Lead"""\n';
    const file = new File([csv], 'acme.csv', { type: 'text/csv' });
    await user.upload(screen.getByTestId('csv-input'), file);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Found 2 members');
    expect(within(dialog).getByRole('textbox')).toHaveValue('acme');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(screen.getByRole('combobox', { name: /select active chart/i })).toHaveDisplayValue('acme');
    expect(storedData()).toEqual([
      { id: '10', parentId: '', name: 'Doe, Jane', role: 'CEO' },
      { id: '11', parentId: '10', name: 'Bob', role: 'Eng "Lead"' },
    ]);
  });

  it('refuses to import a CSV that is not a single tree', async () => {
    const user = userEvent.setup();
    render(<App />);
    const file = new File(['id,parentId,name,role\n1,,A,R\n2,,B,R\n'], 'bad.csv', { type: 'text/csv' });
    await user.upload(screen.getByTestId('csv-input'), file);
    const alert = await screen.findByRole('alertdialog');
    expect(alert).toHaveTextContent(/exactly one top-level member/i);
  });

  it('exports the active chart as CSV', async () => {
    const user = userEvent.setup();
    seed(team, 'My Team!');
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(clickSpy).toHaveBeenCalledTimes(1);
    const anchor = clickSpy.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toMatch(/^my_team_\d{4}-\d{2}-\d{2}\.csv$/);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    const text = await blob.text();
    expect(text).toContain('"Grace Hopper"');
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:test'));
  });

  it('switches and persists theme and layout', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem('theme')).toBe('light');
    await user.click(screen.getByRole('button', { name: 'left' }));
    expect(screen.getByRole('button', { name: 'left' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('org_viz_layout')).toBe('left');
  });

  it('shows save confirmation feedback', async () => {
    const user = userEvent.setup();
    render(<App />);
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.click(save);
    expect(save).toHaveClass('is-success');
  });
});
