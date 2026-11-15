import { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Member } from '../types';
import { avatarFor } from '../lib/html';

interface SearchBoxProps {
  members: Member[];
  onSelect: (member: Member) => void;
  onClear: () => void;
}

const MAX_RESULTS = 50;
const RESULTS_ID = 'member-search-results';
const optionId = (index: number) => `member-search-option-${index}`;

/**
 * Member search combobox: type to filter by name or role. Arrow keys move through the matches,
 * Enter picks the highlighted one (or the first), Escape clears. The list closes when focus leaves.
 */
export function SearchBox({ members, onSelect, onClear }: SearchBoxProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return members.filter(m => m.name.toLowerCase().includes(q) || m.role.toLowerCase().includes(q)).slice(0, MAX_RESULTS);
  }, [members, query]);

  const showResults = open && !!query.trim();
  const activeIndex = showResults && active < results.length ? active : -1;
  const activeOptionId = activeIndex >= 0 ? optionId(activeIndex) : undefined;

  // Keep the keyboard-selected option visible in the scrollable list.
  useEffect(() => {
    if (activeOptionId) document.getElementById(activeOptionId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeOptionId]);

  const select = (member: Member) => {
    setQuery(member.name);
    setOpen(false);
    setActive(-1);
    onSelect(member);
  };

  const clear = () => {
    setQuery('');
    setOpen(false);
    setActive(-1);
    onClear();
  };

  const move = (delta: 1 | -1) => {
    setOpen(true);
    setActive(current => (current < 0 ? (delta > 0 ? 0 : results.length - 1) : (current + delta + results.length) % results.length));
  };

  return (
    <div
      className="search"
      role="search"
      onBlur={e => {
        // Close when focus leaves the whole control (clicking the chart, tabbing away), not when it moves within it.
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor="member-search" className="visually-hidden">
        Search Members
      </label>
      <Search size={16} className="search__icon" aria-hidden="true" />
      <input
        id="member-search"
        type="search"
        role="combobox"
        aria-expanded={showResults}
        aria-controls={showResults ? RESULTS_ID : undefined}
        aria-activedescendant={activeOptionId}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Search people or roles…"
        className="search__input"
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => query && setOpen(true)}
        onKeyDown={e => {
          const picked = results[activeIndex >= 0 ? activeIndex : 0];
          if (e.key === 'Enter' && picked) {
            e.preventDefault();
            select(picked);
          } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length > 0) {
            e.preventDefault();
            move(e.key === 'ArrowDown' ? 1 : -1);
          } else if (e.key === 'Escape') {
            clear();
          }
        }}
      />
      {query && (
        <button type="button" className="search__clear" aria-label="Clear search" onClick={clear}>
          <X size={14} />
        </button>
      )}

      {showResults && (
        // Keep focus in the input while a result is pressed, so the blur handler above doesn't close the list first.
        <div id={RESULTS_ID} role="listbox" className="search-results" onMouseDown={e => e.preventDefault()}>
          {results.length > 0 ? (
            results.map((member, index) => (
              <button
                key={member.id}
                id={optionId(index)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === activeIndex}
                className={`search-result${index === activeIndex ? ' is-active' : ''}`}
                onClick={() => select(member)}
              >
                <img src={avatarFor(member)} alt="" className="search-result__avatar" referrerPolicy="no-referrer" />
                <span className="search-result__text">
                  <span className="search-result__name">{member.name}</span>
                  <span className="search-result__role">{member.role}</span>
                </span>
              </button>
            ))
          ) : (
            <div className="search-results__empty">No results found</div>
          )}
        </div>
      )}
    </div>
  );
}
