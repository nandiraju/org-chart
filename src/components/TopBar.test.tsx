import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TopBar, type TopBarProps } from './TopBar';

function setup(overrides: Partial<TopBarProps> = {}) {
  const props: TopBarProps = {
    charts: [
      { id: 'a', name: 'Alpha', data: [] },
      { id: 'b', name: 'Beta', data: [] },
    ],
    currentChartId: 'a',
    onSwitchChart: vi.fn(),
    onNewChart: vi.fn(),
    onRenameChart: vi.fn(),
    onDeleteChart: vi.fn(),
    search: <input aria-label="Search slot" />,
    onAddMember: vi.fn(),
    addMemberHint: 'New members will report to Ada.',
    onExpandAll: vi.fn(),
    onCollapseAll: vi.fn(),
    onFit: vi.fn(),
    onToggleFullscreen: vi.fn(),
    layout: 'top',
    onLayoutChange: vi.fn(),
    theme: 'dark',
    onThemeChange: vi.fn(),
    onImport: vi.fn(),
    onExport: vi.fn(),
    exportDisabled: false,
    onSave: vi.fn(),
    saved: false,
    ...overrides,
  };
  render(<TopBar {...props} />);
  return props;
}

describe('TopBar', () => {
  it('renders a banner with the app heading and the search slot', () => {
    setup();
    const banner = screen.getByRole('banner');
    expect(within(banner).getByRole('heading', { level: 1, name: 'Org Chart' })).toBeInTheDocument();
    expect(within(banner).getByRole('textbox', { name: 'Search slot' })).toBeInTheDocument();
  });

  it('shows the app icon next to the heading and links back to the landing page', () => {
    setup();
    const banner = screen.getByRole('banner');
    const link = within(banner).getByRole('link', { name: 'Org Chart home' });
    expect(link).toHaveAttribute('href', '/');
    const icon = link.querySelector('img.brand__mark');
    expect(icon?.getAttribute('src')).toMatch(/\/icon\.svg$/);
  });

  it('lists charts and switches the active one', async () => {
    const user = userEvent.setup();
    const props = setup();
    const select = screen.getByRole('combobox', { name: 'Select Active Chart' });
    expect(select).toHaveDisplayValue('Alpha');
    expect(within(select).getAllByRole('option').map(o => o.textContent)).toEqual(['Alpha', 'Beta']);
    await user.selectOptions(select, 'b');
    expect(props.onSwitchChart).toHaveBeenCalledWith('b');
  });

  it.each([
    ['New chart', 'onNewChart'],
    ['Rename chart', 'onRenameChart'],
    ['Delete chart', 'onDeleteChart'],
    ['Expand all', 'onExpandAll'],
    ['Collapse all', 'onCollapseAll'],
    ['Fit to screen', 'onFit'],
    ['Full screen', 'onToggleFullscreen'],
    ['Export CSV', 'onExport'],
    ['Save changes', 'onSave'],
    ['Add Member', 'onAddMember'],
  ] as const)('the "%s" icon button calls %s', async (name, handler) => {
    const user = userEvent.setup();
    const props = setup();
    await user.click(screen.getByRole('button', { name }));
    expect(props[handler]).toHaveBeenCalledTimes(1);
  });

  it('groups related controls for assistive technology', () => {
    setup();
    for (const name of ['Chart', 'View', 'Layout orientation', 'Data', 'Theme']) {
      expect(screen.getByRole('group', { name })).toBeInTheDocument();
    }
  });

  it('shows a tooltip with label and description on hover', async () => {
    const user = userEvent.setup();
    setup();
    await user.hover(screen.getByRole('button', { name: 'Fit to screen' }));
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('Fit to screen');
    expect(tip).toHaveTextContent('Scale and center the chart in the window.');
  });

  it('layout buttons reflect and change the orientation', async () => {
    const user = userEvent.setup();
    const props = setup({ layout: 'left' });
    const group = within(screen.getByRole('group', { name: 'Layout orientation' }));
    expect(group.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Top', 'Left', 'Right', 'Bottom']);
    expect(group.getByRole('button', { name: 'Left' })).toHaveAttribute('aria-pressed', 'true');
    expect(group.getByRole('button', { name: 'Top' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(group.getByRole('button', { name: 'Bottom' }));
    expect(props.onLayoutChange).toHaveBeenCalledWith('bottom');
  });

  it('rotates the layout glyph to point the way the tree grows', () => {
    setup();
    const rotation = (name: string) => screen.getByRole('button', { name }).querySelector('svg')!.style.transform;
    expect(rotation('Top')).toBe('rotate(0deg)');
    expect(rotation('Left')).toBe('rotate(-90deg)');
    expect(rotation('Right')).toBe('rotate(90deg)');
    expect(rotation('Bottom')).toBe('rotate(180deg)');
  });

  it('theme buttons reflect and change the theme', async () => {
    const user = userEvent.setup();
    const props = setup({ theme: 'light' });
    expect(screen.getByRole('button', { name: 'Light' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Dark' }));
    expect(props.onThemeChange).toHaveBeenCalledWith('dark');
  });

  it('disables export when there is nothing to export', () => {
    setup({ exportDisabled: true });
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  });

  it('shows a success state after saving', () => {
    setup({ saved: true });
    expect(screen.getByRole('button', { name: 'Save changes' })).toHaveClass('is-success');
  });

  it('forwards CSV file selection to onImport', () => {
    const props = setup();
    const input = screen.getByTestId('csv-input');
    expect(input.closest('label')).toHaveAccessibleName('Import CSV');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.csv')] } });
    expect(props.onImport).toHaveBeenCalledTimes(1);
  });

  it('describes who new members will report to on the Add Member button', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Add Member' })).toHaveAccessibleDescription('New members will report to Ada.');
  });
});
