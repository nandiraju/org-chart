import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SearchBox } from './SearchBox';
import type { Member } from '../types';

const team: Member[] = [
  { id: '1', parentId: '', name: 'Ada Lovelace', role: 'CEO' },
  { id: '2', parentId: '1', name: 'Grace Hopper', role: 'CTO' },
  { id: '3', parentId: '2', name: 'Alan Turing', role: 'Engineer' },
];

function setup(members = team) {
  const onSelect = vi.fn();
  const onClear = vi.fn();
  render(<SearchBox members={members} onSelect={onSelect} onClear={onClear} />);
  return { onSelect, onClear, input: screen.getByRole('combobox', { name: 'Search Members' }) };
}

const optionNames = () => within(screen.getByRole('listbox')).getAllByRole('option').map(o => o.textContent);

describe('SearchBox', () => {
  it('is a labelled search combobox, collapsed until the user types', () => {
    const { input } = setup();
    expect(screen.getByRole('search')).toContainElement(input);
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
  });

  it('matches names and roles case-insensitively', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'LA');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(optionNames()).toEqual(['Ada LovelaceCEO', 'Alan TuringEngineer']);
    await user.clear(input);
    await user.type(input, 'cto');
    expect(optionNames()).toEqual(['Grace HopperCTO']);
  });

  it('ignores whitespace-only queries', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, '   ');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('caps the number of results at 50', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 60 }, (_, i) => ({ id: String(i), parentId: '', name: `Person ${i}`, role: 'R' }));
    const { input } = setup(many);
    await user.type(input, 'person');
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(50);
  });

  it('shows a message when nothing matches', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'zzz');
    expect(screen.getByRole('listbox')).toHaveTextContent('No results found');
  });

  it('selecting a result fills the box, closes the list and reports the member', async () => {
    const user = userEvent.setup();
    const { input, onSelect } = setup();
    await user.type(input, 'grace');
    await user.click(screen.getByRole('option', { name: /grace hopper/i }));
    expect(onSelect).toHaveBeenCalledWith(team[1]);
    expect(input).toHaveValue('Grace Hopper');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('Enter picks the first result; Enter with no results does nothing', async () => {
    const user = userEvent.setup();
    const { input, onSelect } = setup();
    await user.type(input, 'zzz{Enter}');
    expect(onSelect).not.toHaveBeenCalled();
    await user.clear(input);
    await user.type(input, 'a{Enter}');
    expect(onSelect).toHaveBeenCalledWith(team[0]);
  });

  it('Escape and the clear button empty the box and report the clear', async () => {
    const user = userEvent.setup();
    const { input, onClear } = setup();
    await user.type(input, 'ada{Escape}');
    expect(input).toHaveValue('');
    expect(onClear).toHaveBeenCalledTimes(1);

    await user.type(input, 'ada');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
    expect(onClear).toHaveBeenCalledTimes(2);
  });

  it('re-opens results when the box is focused again with a query', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'ada');
    await user.click(screen.getByRole('option', { name: /ada/i }));
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.tab(); // move focus away
    await user.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('closes the results when focus leaves the control (clicking elsewhere or tabbing away)', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'a');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.click(document.body); // e.g. clicking the chart
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input).toHaveValue('a'); // closing must not discard the query
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toHaveAttribute('aria-controls');

    await user.click(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.tab(); // to the clear button, still inside the control
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.tab(); // out of the control
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('pressing a result does not close the list before the click registers', async () => {
    const user = userEvent.setup();
    const { input, onSelect } = setup();
    await user.type(input, 'a');
    const option = screen.getByRole('option', { name: /alan turing/i });
    expect(fireEvent.mouseDown(option)).toBe(false); // default prevented: the input keeps focus
    expect(input).toHaveFocus();
    await user.click(option);
    expect(onSelect).toHaveBeenCalledWith(team[2]);
  });

  it('arrow keys move through the matches, wrap around and expose the active option', async () => {
    const user = userEvent.setup();
    const { input, onSelect } = setup();
    await user.type(input, 'a'); // matches all three people
    expect(optionNames()).toEqual(['Ada LovelaceCEO', 'Grace HopperCTO', 'Alan TuringEngineer']);
    const options = () => within(screen.getByRole('listbox')).getAllByRole('option');
    const activeIndex = () => options().findIndex(o => o.getAttribute('aria-selected') === 'true');
    expect(activeIndex()).toBe(-1);
    expect(input).not.toHaveAttribute('aria-activedescendant');

    await user.keyboard('{ArrowDown}');
    expect(activeIndex()).toBe(0);
    expect(options()[0]).toHaveClass('is-active');
    expect(input).toHaveAttribute('aria-activedescendant', options()[0].id);

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(activeIndex()).toBe(2);
    await user.keyboard('{ArrowDown}'); // wraps to the first
    expect(activeIndex()).toBe(0);
    await user.keyboard('{ArrowUp}'); // wraps back to the last
    expect(activeIndex()).toBe(2);

    await user.keyboard('{Enter}'); // picks the active option, not the first match
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(team[2]);
  });

  it('ArrowUp with nothing active starts from the last match; typing resets the active option', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'a');
    await user.keyboard('{ArrowUp}');
    const options = () => within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options().at(-1)).toHaveAttribute('aria-selected', 'true');
    await user.type(input, 'l');
    expect(input).not.toHaveAttribute('aria-activedescendant');
  });

  it('ArrowDown re-opens a closed list for the current query and does nothing without matches', async () => {
    const user = userEvent.setup();
    const { input } = setup();
    await user.type(input, 'ada');
    await user.click(screen.getByRole('option', { name: /ada/i }));
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'zzz{ArrowDown}');
    expect(screen.getByRole('listbox')).toHaveTextContent('No results found');
    expect(input).not.toHaveAttribute('aria-activedescendant');
  });

  it('scrolls the keyboard-selected option into view', async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const { input } = setup();
      await user.type(input, 'a{ArrowDown}');
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    } finally {
      // @ts-expect-error jsdom does not implement scrollIntoView, so remove the stub again.
      delete Element.prototype.scrollIntoView;
    }
  });
});
