import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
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
});
