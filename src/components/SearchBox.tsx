import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Member } from '../types';
import { avatarFor } from '../lib/html';

interface SearchBoxProps {
  members: Member[];
  onSelect: (member: Member) => void;
  onClear: () => void;
}

const MAX_RESULTS = 50;

/** Member search combobox: type to filter by name or role, Enter picks the first match, Escape clears. */
export function SearchBox({ members, onSelect, onClear }: SearchBoxProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return members.filter(m => m.name.toLowerCase().includes(q) || m.role.toLowerCase().includes(q)).slice(0, MAX_RESULTS);
  }, [members, query]);

  const showResults = open && !!query.trim();

  const select = (member: Member) => {
    setQuery(member.name);
    setOpen(false);
    onSelect(member);
  };

  const clear = () => {
    setQuery('');
    setOpen(false);
    onClear();
  };

  return (
    <div className="search" role="search">
      <label htmlFor="member-search" className="visually-hidden">
        Search Members
      </label>
      <Search size={16} className="search__icon" aria-hidden="true" />
      <input
        id="member-search"
        type="search"
        role="combobox"
        aria-expanded={showResults}
        aria-controls="member-search-results"
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Search people or roles…"
        className="search__input"
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => query && setOpen(true)}
        onKeyDown={e => {
          if (e.key === 'Enter' && results[0]) {
            e.preventDefault();
            select(results[0]);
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
        <div id="member-search-results" role="listbox" className="search-results">
          {results.length > 0 ? (
            results.map(member => (
              <button key={member.id} type="button" role="option" aria-selected="false" className="search-result" onClick={() => select(member)}>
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
