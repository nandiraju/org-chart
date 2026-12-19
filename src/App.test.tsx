import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OrgChart } from 'd3-org-chart';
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

const addMemberButton = () => screen.getByRole('button', { name: 'Add Member' });
/** Opens the Add Member dialog and returns queries scoped to it. */
const openAddForm = () => {
  fireEvent.click(addMemberButton());
  return within(screen.getByTestId('add-member-form'));
};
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
    expect(screen.queryByTestId('add-member-form')).toBeNull();
    const form = openAddForm();
    await user.type(form.getByLabelText('Full Name'), 'Margaret Hamilton');
    await user.type(form.getByLabelText('Role / Position'), 'Lead Engineer');
    await user.selectOptions(form.getByLabelText('Reports to'), '2');
    await user.type(form.getByLabelText(/image url/i), '  https://example.com/m.png  ');
    await user.type(form.getByLabelText(/responsibilities/i), 'Apollo guidance');
    await user.click(form.getByRole('button', { name: /add to chart/i }));

    const added = storedData().find(m => m.name === 'Margaret Hamilton');
    expect(added).toMatchObject({ parentId: '2', role: 'Lead Engineer', imageUrl: 'https://example.com/m.png', details: 'Apollo guidance' });
    expect(added!.id).toBeTruthy();
    await waitFor(() => expect(chart().textContent).toContain('Margaret Hamilton'));
    // The dialog closes on success, and the next add defaults to the same manager.
    expect(screen.queryByTestId('add-member-form')).toBeNull();
    const next = openAddForm();
    expect(next.getByLabelText('Reports to')).toHaveValue('2');
    expect(next.getByLabelText('Full Name')).toHaveValue('');
  });

  it('opens the add form as a modal dialog that can be cancelled with Escape or Cancel', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await user.click(addMemberButton());
    const form = within(screen.getByTestId('add-member-form'));
    expect(screen.getByRole('dialog', { name: 'Add New Member' })).toHaveAttribute('aria-modal', 'true');
    expect(form.getByLabelText('Full Name')).toHaveFocus();

    await user.type(form.getByLabelText('Full Name'), 'Draft');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(addMemberButton()).toHaveFocus();

    await user.click(openAddForm().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedData()).toHaveLength(4);
  });

  it('does not offer a second root and validates required fields', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    const form = openAddForm();
    expect(within(form.getByLabelText('Reports to')).queryByText('No Parent (Root)')).toBeNull();
    await user.click(form.getByRole('button', { name: /add to chart/i }));
    expect(form.getByRole('alert')).toHaveTextContent(/required/i);
    expect(screen.getByTestId('add-member-form')).toBeInTheDocument();
    expect(storedData()).toHaveLength(4);
  });

  it('rejects unsafe image URLs', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    const form = openAddForm();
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
    expect(screen.getByTestId('add-parent-hint')).toHaveTextContent('Alan Turing');
    expect(openAddForm().getByLabelText('Reports to')).toHaveValue('3');
  });

  it('edits a member from the node edit button, preventing cycles', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="edit"][data-id="2"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="edit"][data-id="2"]')!);

    expect(screen.getByRole('dialog', { name: 'Edit Member' })).toBeInTheDocument();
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

  it('cancelling the edit dialog closes it and keeps data unchanged', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="edit"][data-id="3"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="edit"][data-id="3"]')!);
    const form = within(screen.getByRole('dialog', { name: 'Edit Member' }));
    await user.clear(form.getByLabelText('Full Name'));
    await user.type(form.getByLabelText('Full Name'), 'Changed');
    await user.click(form.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedData()).toEqual(team);
  });

  it('keeps the edit dialog open and shows the error when validation fails', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="edit"][data-id="3"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="edit"][data-id="3"]')!);
    const form = within(screen.getByRole('dialog', { name: 'Edit Member' }));
    await user.type(form.getByLabelText(/image url/i), 'ftp://nope');
    await user.click(form.getByRole('button', { name: /update member/i }));
    expect(form.getByRole('alert')).toHaveTextContent(/http/i);
    expect(screen.getByRole('dialog', { name: 'Edit Member' })).toBeInTheDocument();
    expect(storedData()).toEqual(team);
  });

  it('the Add Member button describes who new members will report to', async () => {
    seed(team);
    render(<App />);
    // Defaults to the root until a node is clicked.
    expect(addMemberButton()).toHaveAccessibleDescription(/New members will report to Ada Lovelace/);
  });

  it('renders a top navigation bar and no sidebar', () => {
    render(<App />);
    expect(screen.getByRole('banner')).toContainElement(addMemberButton());
    expect(screen.queryByRole('complementary')).toBeNull();
  });

  it('collapse all and expand all control the chart from the toolbar', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    const count = () => chart().querySelectorAll('.org-node').length;
    await waitFor(() => expect(count()).toBe(4));
    await user.click(screen.getByRole('button', { name: 'Collapse all' }));
    await waitFor(() => expect(count()).toBe(1));
    await user.click(screen.getByRole('button', { name: 'Expand all' }));
    await waitFor(() => expect(count()).toBe(4));
    // Fit just re-frames the chart; it must not change what is shown.
    await user.click(screen.getByRole('button', { name: 'Fit to screen' }));
    expect(count()).toBe(4);
  });

  it('shows an empty state after deleting the root, and lets you add a new root', async () => {
    const user = userEvent.setup();
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-action="delete"][data-id="1"]')).not.toBeNull());
    fireEvent.click(chart().querySelector('[data-action="delete"][data-id="1"]')!);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    expect(screen.getByText(/this chart is empty/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/click add member/i);
    expect(screen.getByTestId('add-parent-hint')).toHaveTextContent(/no members yet/i);

    const form = openAddForm();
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

  it('clears the search when switching charts', async () => {
    const user = userEvent.setup();
    seed(team, 'Team A');
    render(<App />);
    const search = screen.getByRole('combobox', { name: /search members/i });
    await user.type(search, 'grace');
    await user.click(screen.getByRole('button', { name: 'New chart' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }));
    expect(screen.getByRole('combobox', { name: /search members/i })).toHaveValue('');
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

  it('exports the active chart as CSV and revokes the blob URL only after the download has had time to start', async () => {
    seed(team, 'My Team!');
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<App />);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clickSpy.mock.contexts[0] as HTMLAnchorElement;
      expect(anchor.download).toMatch(/^my_team_\d{4}-\d{2}-\d{2}\.csv$/);
      const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
      expect(await blob.text()).toContain('"Grace Hopper"');

      // Revoking immediately can cancel the download in Safari/Firefox.
      vi.advanceTimersByTime(1000);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(40_000);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');
    } finally {
      vi.useRealTimers();
    }
  });

  it('switches and persists theme and layout', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem('theme')).toBe('light');
    await user.click(screen.getByRole('button', { name: 'Left' }));
    expect(screen.getByRole('button', { name: 'Left' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('org_viz_layout')).toBe('left');
  });

  it('shows save confirmation feedback', async () => {
    const user = userEvent.setup();
    render(<App />);
    const save = screen.getByRole('button', { name: 'Save changes' });
    await user.click(save);
    expect(save).toHaveClass('is-success');
  });

  describe('multiple charts', () => {
    const seedTwoCharts = () => {
      const charts: Record<string, SavedChart> = {
        a: { id: 'a', name: 'Chart A', data: team },
        b: { id: 'b', name: 'Chart B', data: team.map(m => ({ ...m, name: `${m.name} (B)` })) },
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(charts));
    };

    it('does not carry collapsed state over to another chart that reuses the same ids', async () => {
      const user = userEvent.setup();
      seedTwoCharts();
      render(<App />);
      const count = () => chart().querySelectorAll('.org-node').length;
      await waitFor(() => expect(count()).toBe(4));
      await user.click(screen.getByRole('button', { name: 'Collapse all' }));
      await waitFor(() => expect(count()).toBe(1));

      await user.selectOptions(screen.getByRole('combobox', { name: /select active chart/i }), 'b');
      await waitFor(() => expect(count()).toBe(4));
      expect(chart().textContent).toContain('Grace Hopper (B)');
      expect(chart().textContent).not.toContain('Chart A');
    });

    it('frames the newly shown chart instead of keeping the previous pan and zoom', async () => {
      const user = userEvent.setup();
      seedTwoCharts();
      // jsdom has no layout: give the chart container a size so it can be framed.
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1440, 800));
      const fit = vi.spyOn(OrgChart.prototype, 'fit');
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      expect(fit).toHaveBeenCalled(); // the first load is framed too
      fit.mockClear();

      await user.selectOptions(screen.getByRole('combobox', { name: /select active chart/i }), 'b');
      await waitFor(() => expect(chart().textContent).toContain('(B)'));
      expect(fit).toHaveBeenCalledWith(expect.objectContaining({ animate: false }));
    });

    it('wipes the old chart before drawing the new one so d3 never animates every node out at once', async () => {
      const user = userEvent.setup();
      seedTwoCharts();
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      const original = OrgChart.prototype.render;
      const dataSizes: number[] = [];
      vi.spyOn(OrgChart.prototype, 'render').mockImplementation(function (this: OrgChart) {
        dataSizes.push((this.getChartState().data as unknown[]).length);
        return original.call(this);
      });
      await user.selectOptions(screen.getByRole('combobox', { name: /select active chart/i }), 'b');
      await waitFor(() => expect(chart().textContent).toContain('(B)'));
      expect(dataSizes).toEqual([0, 4]); // cleared first, then the new members
    });
  });

  describe('search highlight', () => {
    it('re-renders once per selection, not once to clear and once to highlight', async () => {
      const user = userEvent.setup();
      seed(team);
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      const render_ = vi.spyOn(OrgChart.prototype, 'render');
      const clearHighlighting = vi.spyOn(OrgChart.prototype, 'clearHighlighting');

      await user.type(screen.getByRole('combobox', { name: /search members/i }), 'engin');
      await user.click(screen.getByRole('option', { name: /alan turing/i }));
      expect(render_).toHaveBeenCalledTimes(1);
      expect(clearHighlighting).not.toHaveBeenCalled();
      await waitFor(() => expect(chart().querySelector('[data-node-id="3"]')).toHaveClass('org-node--highlighted'));
    });

    it('survives editing another member', async () => {
      const user = userEvent.setup();
      seed(team);
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      await user.type(screen.getByRole('combobox', { name: /search members/i }), 'engin');
      await user.click(screen.getByRole('option', { name: /alan turing/i }));
      await waitFor(() => expect(chart().querySelector('[data-node-id="3"]')).toHaveClass('org-node--highlighted'));

      fireEvent.click(chart().querySelector('[data-action="edit"][data-id="4"]')!);
      const form = within(screen.getByRole('dialog', { name: 'Edit Member' }));
      await user.clear(form.getByLabelText('Role / Position'));
      await user.type(form.getByLabelText('Role / Position'), 'Chief Financial Officer');
      await user.click(form.getByRole('button', { name: /update member/i }));

      await waitFor(() => expect(chart().textContent).toContain('Chief Financial Officer'));
      expect(chart().querySelector('[data-node-id="3"]')).toHaveClass('org-node--highlighted');
    });

    it('clearing the search removes the highlight', async () => {
      const user = userEvent.setup();
      seed(team);
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      await user.type(screen.getByRole('combobox', { name: /search members/i }), 'engin');
      await user.click(screen.getByRole('option', { name: /alan turing/i }));
      await waitFor(() => expect(chart().querySelector('.org-node--highlighted')).not.toBeNull());
      await user.click(screen.getByRole('button', { name: /clear search/i }));
      await waitFor(() => expect(chart().querySelector('.org-node--highlighted')).toBeNull());
    });
  });

  it('resizing only resizes the SVG viewport and does not rebuild every card', async () => {
    const original = globalThis.ResizeObserver;
    let notify: ResizeObserverCallback = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          notify = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    try {
      seed(team);
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      const render_ = vi.spyOn(OrgChart.prototype, 'render');

      act(() => notify([{ contentRect: { width: 640, height: 480 } } as ResizeObserverEntry], {} as ResizeObserver));
      await waitFor(() => expect(chart().querySelector('svg.svg-chart-container')).toHaveAttribute('width', '640'));
      expect(chart().querySelector('svg.svg-chart-container')).toHaveAttribute('height', '480');
      expect(render_).not.toHaveBeenCalled();

      // A collapsed (0x0) container, e.g. a hidden tab, must not shrink the SVG to nothing.
      act(() => notify([{ contentRect: { width: 0, height: 0 } } as ResizeObserverEntry], {} as ResizeObserver));
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(chart().querySelector('svg.svg-chart-container')).toHaveAttribute('width', '640');
    } finally {
      vi.stubGlobal('ResizeObserver', original);
    }
  });

  it('waits for the container to have a size before framing a newly loaded chart', async () => {
    const original = globalThis.ResizeObserver;
    let notify: ResizeObserverCallback = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          notify = callback;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    try {
      seed(team);
      // jsdom containers are 0x0, like WebKit running the app before the stylesheet applies.
      const fit = vi.spyOn(OrgChart.prototype, 'fit');
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      expect(fit).not.toHaveBeenCalled();

      const resize = () =>
        act(() => notify([{ contentRect: { width: 640, height: 480 } } as ResizeObserverEntry], {} as ResizeObserver));
      resize();
      await waitFor(() => expect(fit).toHaveBeenCalledWith(expect.objectContaining({ animate: false })));
      await new Promise(r => setTimeout(r, 50));
      fit.mockClear();

      resize(); // later resizes must not undo the user's pan and zoom
      await new Promise(r => setTimeout(r, 50));
      expect(fit).not.toHaveBeenCalled();
    } finally {
      vi.stubGlobal('ResizeObserver', original);
    }
  });

  describe('persistence', () => {
    it('warns once, instead of failing silently, when autosave cannot write to storage', async () => {
      const user = userEvent.setup();
      seed(team);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
      render(<App />);

      const alert = await screen.findByRole('alertdialog');
      expect(alert).toHaveTextContent('Changes Not Saved');
      expect(alert).toHaveTextContent(/could not be saved/i);
      await user.click(within(alert).getByRole('button', { name: 'OK' }));

      // The next failing save doesn't nag again.
      const form = openAddForm();
      await user.type(form.getByLabelText('Full Name'), 'Margaret Hamilton');
      await user.type(form.getByLabelText('Role / Position'), 'Engineer');
      await user.click(form.getByRole('button', { name: /add to chart/i }));
      await waitFor(() => expect(chart().textContent).toContain('Margaret Hamilton'));
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    it('adopts charts saved by another tab instead of overwriting them later', async () => {
      seed(team);
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));

      const updated: Record<string, SavedChart> = {
        seeded: { id: 'seeded', name: 'Seeded', data: [...team, { id: '5', parentId: '1', name: 'Margaret Hamilton', role: 'Engineer' }] },
      };
      const raw = JSON.stringify(updated);
      const fromOtherTab = (init: StorageEventInit) => act(() => void window.dispatchEvent(new StorageEvent('storage', init)));

      // Unrelated keys and removals are ignored.
      localStorage.setItem(STORAGE_KEY, raw);
      fromOtherTab({ key: 'theme', newValue: 'light' });
      fromOtherTab({ key: STORAGE_KEY, newValue: null });
      expect(chart().textContent).not.toContain('Margaret Hamilton');

      fromOtherTab({ key: STORAGE_KEY, newValue: raw });
      await waitFor(() => expect(chart().textContent).toContain('Margaret Hamilton'));
      expect(storedData()).toHaveLength(5);

      // An event that carries what we already have must not redraw the chart.
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(5));
      const render_ = vi.spyOn(OrgChart.prototype, 'render');
      fromOtherTab({ key: STORAGE_KEY, newValue: localStorage.getItem(STORAGE_KEY) });
      expect(render_).not.toHaveBeenCalled();
    });

    it('does not rewrite every chart when only the active chart changes', async () => {
      const user = userEvent.setup();
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ a: { id: 'a', name: 'A', data: team }, b: { id: 'b', name: 'B', data: team } }),
      );
      render(<App />);
      await waitFor(() => expect(chart().querySelectorAll('.org-node')).toHaveLength(4));
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      await user.selectOptions(screen.getByRole('combobox', { name: /select active chart/i }), 'b');
      expect(setItem.mock.calls.map(([key]) => key)).toEqual(['org_viz_current_id']);
    });
  });

  it('keeps a collapsed card on screen when the chart is rebuilt', async () => {
    const user = userEvent.setup();
    // A single chain, so no sibling can hold the collapsed card open.
    seed([...team.slice(0, 3), { id: '5', parentId: '3', name: 'Linus Pauling', role: 'Intern' }]);
    render(<App />);
    const card = (id: string) => chart().querySelector(`[data-node-id="${id}"]`);
    await waitFor(() => expect(card('5')).not.toBeNull());
    fireEvent.click(card('3')!.closest('g.node')!.querySelector('.node-button-rect')!);
    await waitFor(() => expect(card('5')).toBeNull());

    fireEvent.click(chart().querySelector('[data-action="edit"][data-id="1"]')!);
    const form = within(screen.getByTestId('edit-member-form'));
    await user.type(form.getByLabelText('Full Name'), ' II');
    await user.click(form.getByRole('button', { name: 'Update Member' }));

    await waitFor(() => expect(chart().textContent).toContain('Ada Lovelace II'));
    // Removed cards linger until d3's exit transition ends, so wait it out before asserting.
    const transitionsDone = () => act(() => new Promise<void>(resolve => setTimeout(resolve, 600)));
    await transitionsDone();
    expect(card('3')).not.toBeNull();
    expect(card('5')).toBeNull();

    // Search rebuilds the tree too.
    await user.type(screen.getByRole('combobox', { name: /search members/i }), 'Ada{Enter}');
    await transitionsDone();
    expect(card('3')).not.toBeNull();
    expect(card('5')).toBeNull();
  });

  it('lets long card details scroll instead of zooming the chart', async () => {
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('.org-node__details')).not.toBeNull());
    const details = chart().querySelector<HTMLElement>('.org-node__details')!;
    const reachedSvg = vi.fn();
    chart().querySelector('svg.svg-chart-container')!.addEventListener('wheel', reachedSvg);

    fireEvent.wheel(details); // nothing to scroll: zoom as usual
    expect(reachedSvg).toHaveBeenCalledTimes(1);

    Object.defineProperty(details, 'scrollHeight', { value: 500 });
    fireEvent.wheel(details);
    expect(reachedSvg).toHaveBeenCalledTimes(1);
    fireEvent.wheel(details, { ctrlKey: true }); // pinch still zooms
    expect(reachedSvg).toHaveBeenCalledTimes(2);
  });

  it('does not redraw when another tab only changes a different chart', async () => {
    seed(team);
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-node-id="1"]')).not.toBeNull());
    const renderSpy = vi.spyOn(OrgChart.prototype as unknown as { update: () => void }, 'update');
    const charts = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as Record<string, SavedChart>;
    charts.other = { id: 'other', name: 'From another tab', data: team.slice(0, 1) };
    const newValue = JSON.stringify(charts);
    localStorage.setItem(STORAGE_KEY, newValue);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue })));

    expect(screen.getByRole('option', { name: 'From another tab' })).toBeInTheDocument();
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it('renames the active chart, keeping its members and without redrawing it', async () => {
    const user = userEvent.setup();
    seed(team, 'Old Name');
    render(<App />);
    await waitFor(() => expect(chart().querySelector('[data-node-id="1"]')).not.toBeNull());
    const renderSpy = vi.spyOn(OrgChart.prototype as unknown as { update: () => void }, 'update');
    const picker = screen.getByRole('combobox', { name: /select active chart/i });

    await user.click(screen.getByRole('button', { name: 'Rename chart' }));
    const input = screen.getByRole('textbox', { name: 'Rename Chart' });
    expect(input).toHaveValue('Old Name');
    await user.clear(input);
    expect(screen.getByRole('button', { name: 'Rename' })).toBeDisabled();
    await user.type(input, '  Platform Team  {Enter}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(picker).toHaveDisplayValue('Platform Team');
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as Record<string, SavedChart>;
    expect(stored.seeded).toEqual({ id: 'seeded', name: 'Platform Team', data: team });
    expect(renderSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Rename chart' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(picker).toHaveDisplayValue('Platform Team');
  });
});
