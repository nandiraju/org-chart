import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Download, FolderOpen, Maximize, Maximize2, Minimize2, Moon, Plus, Save, Search, Sun, Trash2, Upload, X } from 'lucide-react';
import { OrgChartWrapper, type OrgChartRef } from './components/OrgChartWrapper';
import { Tooltip } from './components/Tooltip';
import { Modal, type ModalConfig } from './components/Modal';
import { MemberForm, type MemberDraft } from './components/MemberForm';
import type { Layout, Member, SavedChart, Theme } from './types';
import { avatarFor, safeImageUrl } from './lib/html';
import { membersToCSV, parseMembersCSV } from './lib/csv';
import { generateId, getRoots, getValidParentOptions, removeMemberCascade, validateHierarchy } from './lib/tree';
import {
  createInitialData,
  loadCharts,
  loadCurrentChartId,
  loadLayout,
  loadTheme,
  saveCharts,
  saveLayout,
  saveTheme,
} from './lib/storage';

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const sectionLabel: React.CSSProperties = {
  fontSize: '0.65rem',
  textTransform: 'uppercase',
  opacity: 0.6,
  letterSpacing: '0.05em',
  marginBottom: '0.5rem',
  display: 'block',
};

const EMPTY_DRAFT: MemberDraft = { name: '', role: '', imageUrl: '', details: '', parentId: '' };

function draftToMember(draft: MemberDraft, id: string): Member {
  const member: Member = { id, parentId: draft.parentId, name: draft.name.trim(), role: draft.role.trim() };
  if (draft.imageUrl.trim()) member.imageUrl = draft.imageUrl.trim();
  if (draft.details.trim()) member.details = draft.details;
  return member;
}

function validateImageUrl(url: string): string | void {
  if (url.trim() && !safeImageUrl(url)) return 'Image URL must be a valid http(s) address.';
}

function getFullscreenElement(): Element | null {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function App() {
  const chartRef = useRef<OrgChartRef>(null);
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const [layout, setLayout] = useState<Layout>(loadLayout);
  const [charts, setCharts] = useState<Record<string, SavedChart>>(loadCharts);
  const [requestedChartId, setCurrentChartId] = useState<string>(() => loadCurrentChartId(charts));
  // Fall back to the first chart if the requested id no longer exists.
  const currentChartId = charts[requestedChartId] ? requestedChartId : Object.keys(charts)[0] ?? requestedChartId;

  const [selectedParentId, setSelectedParentId] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);
  const [modal, setModal] = useState<(ModalConfig & { key: number }) | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const activeChart: SavedChart | undefined = charts[currentChartId];
  const data = useMemo(() => activeChart?.data ?? [], [activeChart]);
  const roots = useMemo(() => getRoots(data), [data]);
  const editingMember = editingId ? data.find(m => m.id === editingId) ?? null : null;

  // Derived (not synced via effect): fall back to the root when the selection is gone.
  const parentId = data.some(m => m.id === selectedParentId) ? selectedParentId : roots[0]?.id ?? '';

  const openModal = useCallback((config: ModalConfig) => setModal({ ...config, key: Date.now() + Math.random() }), []);
  const closeModal = useCallback(() => setModal(null), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => saveLayout(layout), [layout]);

  useEffect(() => {
    saveCharts(charts, currentChartId);
  }, [charts, currentChartId]);

  // Sync fullscreen state with the native browser fullscreen API.
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!getFullscreenElement());
      setTimeout(() => chartRef.current?.fit(), 250);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
    const action = getFullscreenElement()
      ? (doc.exitFullscreen ?? doc.webkitExitFullscreen)?.call(doc)
      : (el.requestFullscreen ?? el.webkitRequestFullscreen)?.call(el);
    Promise.resolve(action).catch(err => console.error('Fullscreen toggle failed:', err));
  };

  const updateActiveChartData = useCallback(
    (updater: (prev: Member[]) => Member[]) => {
      setCharts(prev => {
        const chart = prev[currentChartId];
        if (!chart) return prev;
        return { ...prev, [currentChartId]: { ...chart, data: updater(chart.data) } };
      });
    },
    [currentChartId],
  );

  const switchChart = (id: string) => {
    setCurrentChartId(id);
    setEditingId(null);
    setSearchQuery('');
    setSearchOpen(false);
  };

  // ---------- Search ----------
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return data.filter(m => m.name.toLowerCase().includes(q) || m.role.toLowerCase().includes(q)).slice(0, 50);
  }, [data, searchQuery]);

  const handleSelectSearchResult = (member: Member) => {
    chartRef.current?.highlightNode(member.id);
    setSearchQuery(member.name);
    setSearchOpen(false);
  };

  const clearSearch = () => {
    setSearchQuery('');
    setSearchOpen(false);
    chartRef.current?.highlightNode(null);
  };

  // ---------- Member CRUD ----------
  const addMember = (draft: MemberDraft): string | void => {
    const imgError = validateImageUrl(draft.imageUrl);
    if (imgError) return imgError;
    if (!draft.parentId && data.length > 0) {
      return 'A chart can only have one top-level member. Choose who this person reports to.';
    }
    if (draft.parentId && !data.some(m => m.id === draft.parentId)) {
      return 'The selected manager no longer exists.';
    }
    updateActiveChartData(prev => [...prev, draftToMember(draft, generateId())]);
  };

  const handleEditSubmit = (draft: MemberDraft): string | void => {
    if (!editingMember) return;
    const imgError = validateImageUrl(draft.imageUrl);
    if (imgError) return imgError;
    const updated = draftToMember(draft, editingMember.id);
    const next = data.map(m => (m.id === editingMember.id ? updated : m));
    const issues = validateHierarchy(next);
    if (issues.length) return issues[0].message;
    updateActiveChartData(() => next);
    setEditingId(null);
  };

  const handleNodeClick = useCallback((id: string) => setSelectedParentId(id), []);
  const handleEditRequest = useCallback((id: string) => setEditingId(id), []);

  // Latest data for the delete handler without changing its identity on every edit.
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const handleDeleteRequest = useCallback(
    (id: string) => {
      const member = dataRef.current.find(m => m.id === id);
      if (!member) return;
      const { removed } = removeMemberCascade(dataRef.current, id);
      const reports = removed.size - 1;
      openModal({
        type: 'confirm',
        title: 'Delete Member',
        description:
          reports > 0
            ? `Remove ${member.name} and everyone who reports to them (${reports} ${reports === 1 ? 'person' : 'people'})?`
            : `Remove ${member.name} from this chart?`,
        confirmLabel: 'Delete',
        danger: true,
        onConfirm: () => {
          updateActiveChartData(prev => removeMemberCascade(prev, id).data);
          setEditingId(current => (current && removed.has(current) ? null : current));
        },
      });
    },
    [openModal, updateActiveChartData],
  );

  // ---------- Chart management ----------
  const createChart = () => {
    openModal({
      type: 'prompt',
      title: 'Create New Chart',
      description: 'Enter a name for your new organizational chart:',
      defaultValue: 'New Team Chart',
      onConfirm: name => {
        const newId = generateId();
        setCharts(prev => ({ ...prev, [newId]: { id: newId, name, data: createInitialData() } }));
        switchChart(newId);
      },
    });
  };

  const deleteActiveChart = () => {
    if (Object.keys(charts).length <= 1) {
      openModal({ type: 'alert', title: 'Cannot Delete', description: 'You cannot delete the only remaining chart. Please create a new one first.' });
      return;
    }
    const name = activeChart?.name ?? 'this chart';
    openModal({
      type: 'confirm',
      title: 'Delete Chart',
      description: `Are you sure you want to delete the chart "${name}"? This action cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: () => {
        const remaining = { ...charts };
        delete remaining[currentChartId];
        setCharts(remaining);
        switchChart(Object.keys(remaining)[0]);
      },
    });
  };

  const importCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ''; // allow re-importing the same file
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      openModal({ type: 'alert', title: 'File Too Large', description: 'CSV files must be smaller than 5 MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => openModal({ type: 'alert', title: 'Import Failed', description: 'The file could not be read.' });
    reader.onload = () => {
      const result = parseMembersCSV(String(reader.result ?? ''));
      if (result.errors.length) {
        openModal({ type: 'alert', title: 'Import Failed', description: 'The CSV could not be imported:', details: result.errors });
        return;
      }
      if (result.issues.length) {
        openModal({
          type: 'alert',
          title: 'Import Failed',
          description: 'The CSV does not describe a valid single-root hierarchy:',
          details: result.issues.map(i => i.message),
        });
        return;
      }
      openModal({
        type: 'prompt',
        title: 'Import Chart',
        description: `Found ${result.members.length} members. Enter a name for the imported chart:`,
        details: result.warnings.length ? result.warnings.slice(0, 10) : undefined,
        defaultValue: file.name.replace(/\.csv$/i, ''),
        onConfirm: name => {
          const newId = generateId();
          setCharts(prev => ({ ...prev, [newId]: { id: newId, name, data: result.members } }));
          switchChart(newId);
        },
      });
    };
    reader.readAsText(file);
  };

  const exportToCSV = () => {
    const blob = new Blob(['\uFEFF' + membersToCSV(data)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const safeName = (activeChart?.name ?? 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'chart';
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}_${new Date().toISOString().split('T')[0]}.csv`;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  const manualSave = () => {
    if (!saveCharts(charts, currentChartId)) {
      openModal({ type: 'alert', title: 'Save Failed', description: 'Your browser storage is full or unavailable. Export to CSV to keep a backup.' });
      return;
    }
    setShowSavedFeedback(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setShowSavedFeedback(false), 2000);
  };

  const changeLayout = (l: Layout) => setLayout(l);

  const addParentOptions = data;
  const editParentOptions = editingMember ? getValidParentOptions(data, editingMember.id) : [];
  const editAllowRoot = !!editingMember && (roots.length === 0 || (roots.length === 1 && roots[0].id === editingMember.id));

  return (
    <div className={`app-container ${isFullscreen ? 'fullscreen-active' : ''}`}>
      <aside className="sidebar" aria-label="Chart controls">
        <h1 className="visually-hidden">Org Chart Builder</h1>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
          <div className="chart-selector">
            <FolderOpen size={20} style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <label htmlFor="chart-select" style={{ fontSize: '0.65rem', textTransform: 'uppercase', opacity: 0.6, letterSpacing: '0.05em' }}>
                Select Active Chart
              </label>
              <select
                id="chart-select"
                value={currentChartId}
                onChange={e => switchChart(e.target.value)}
                style={{ background: 'none', border: 'none', color: 'var(--text-primary)', width: '100%', cursor: 'pointer', outline: 'none', fontSize: '1rem', fontWeight: 600, marginTop: '2px' }}
              >
                {Object.values(charts).map(c => (
                  <option key={c.id} value={c.id} style={{ background: 'var(--card-header-bg)', color: 'var(--text-primary)' }}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
            <div>
              <span style={sectionLabel}>Data Management</span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Tooltip content="New Chart" description="Create a fresh organizational chart from scratch.">
                  <button type="button" onClick={createChart} className="icon-btn-secondary" aria-label="New chart">
                    <Plus size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Import CSV" description="Upload a previously exported CSV to restore a team structure.">
                  <label className="icon-btn-secondary" style={{ cursor: 'pointer' }} aria-label="Import CSV">
                    <Upload size={18} />
                    <input data-testid="csv-input" type="file" accept=".csv,text/csv" onChange={importCSV} className="visually-hidden" />
                  </label>
                </Tooltip>

                <Tooltip content="Export CSV" description="Download current chart as a CSV for backup or sharing.">
                  <button type="button" onClick={exportToCSV} className="icon-btn-secondary" aria-label="Export CSV" disabled={data.length === 0}>
                    <Download size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Delete Chart" description="Permanently remove the currently active chart.">
                  <button type="button" onClick={deleteActiveChart} className="icon-btn-secondary" style={{ color: '#ef4444' }} aria-label="Delete chart">
                    <Trash2 size={18} />
                  </button>
                </Tooltip>
              </div>
            </div>

            <div>
              <span style={sectionLabel}>Navigation</span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Tooltip content="Expand All" description="Reveal all members and fit the entire chart to screen.">
                  <button type="button" onClick={() => chartRef.current?.expandAll()} className="icon-btn-secondary" aria-label="Expand all">
                    <ChevronDown size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Collapse All" description="Hide all branches and focus on the top level.">
                  <button type="button" onClick={() => chartRef.current?.collapseAll()} className="icon-btn-secondary" aria-label="Collapse all">
                    <ChevronUp size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Fit to Screen" description="Auto-scale and center the chart to fit your window.">
                  <button type="button" onClick={() => chartRef.current?.fit()} className="icon-btn-secondary" aria-label="Fit to screen">
                    <Maximize size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Full Screen" description="View the chart in immersive full screen mode.">
                  <button type="button" onClick={toggleFullscreen} className="icon-btn-secondary" aria-label="Full screen">
                    <Maximize2 size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Save Changes" description="Changes are saved automatically. Click to save now.">
                  <button type="button" onClick={manualSave} className={`icon-btn-secondary${showSavedFeedback ? ' is-success' : ''}`} aria-label="Save changes">
                    {showSavedFeedback ? <Check size={18} /> : <Save size={18} />}
                  </button>
                </Tooltip>
              </div>
            </div>

            <div>
              <span style={sectionLabel}>Theme</span>
              <div className="segmented" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }} role="group" aria-label="Theme">
                {(['dark', 'light'] as const).map(t => (
                  <button key={t} type="button" aria-pressed={theme === t} className={`segmented__btn${theme === t ? ' is-active' : ''}`} onClick={() => setTheme(t)}>
                    {t === 'dark' ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
                    {t === 'dark' ? 'Dark' : 'Light'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span style={sectionLabel}>Layout Orientation</span>
              <div className="segmented" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }} role="group" aria-label="Layout orientation">
                {(['top', 'left', 'right', 'bottom'] as const).map(l => (
                  <button key={l} type="button" aria-pressed={layout === l} className={`segmented__btn${layout === l ? ' is-active' : ''}`} onClick={() => changeLayout(l)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </nav>

        <div style={{ position: 'relative', marginBottom: '1.5rem' }}>
          <label htmlFor="member-search" style={sectionLabel}>
            Search Members
          </label>
          <div style={{ position: 'relative' }}>
            <input
              id="member-search"
              type="search"
              role="combobox"
              aria-expanded={searchOpen && !!searchQuery.trim()}
              aria-controls="member-search-results"
              aria-autocomplete="list"
              autoComplete="off"
              placeholder="Search by name or role..."
              className="form-input"
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => searchQuery && setSearchOpen(true)}
              onKeyDown={e => {
                if (e.key === 'Enter' && searchResults[0]) {
                  e.preventDefault();
                  handleSelectSearchResult(searchResults[0]);
                } else if (e.key === 'Escape') {
                  clearSearch();
                }
              }}
              style={{ width: '100%', paddingLeft: '2.5rem', paddingRight: searchQuery ? '2.5rem' : '1rem', boxSizing: 'border-box' }}
            />
            <div style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', opacity: 0.5, display: 'flex', alignItems: 'center' }} aria-hidden="true">
              <Search size={18} />
            </div>
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={clearSearch}
                style={{ position: 'absolute', right: '0.875rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          {searchOpen && searchQuery.trim() && (
            <div id="member-search-results" role="listbox" className="search-results">
              {searchResults.length > 0 ? (
                searchResults.map(member => (
                  <button key={member.id} type="button" role="option" aria-selected="false" className="search-result" onClick={() => handleSelectSearchResult(member)}>
                    <img src={avatarFor(member)} alt="" className="search-result__avatar" referrerPolicy="no-referrer" />
                    <span style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden', textAlign: 'left' }}>
                      <span className="search-result__name">{member.name}</span>
                      <span className="search-result__role">{member.role}</span>
                    </span>
                  </button>
                ))
              ) : (
                <div style={{ padding: '1rem', color: 'var(--text-secondary)', fontSize: '0.875rem', textAlign: 'center' }}>No results found</div>
              )}
            </div>
          )}
        </div>

        {editingMember ? (
          <MemberForm
            key={`edit-${editingMember.id}`}
            mode="edit"
            initial={{
              name: editingMember.name,
              role: editingMember.role,
              imageUrl: editingMember.imageUrl ?? '',
              details: editingMember.details ?? '',
              parentId: editingMember.parentId,
            }}
            parentOptions={editParentOptions}
            allowRoot={editAllowRoot}
            onSubmit={handleEditSubmit}
            onCancel={() => setEditingId(null)}
          />
        ) : (
          <MemberForm
            key={`add-${currentChartId}`}
            mode="add"
            initial={EMPTY_DRAFT}
            parentOptions={addParentOptions}
            allowRoot={data.length === 0}
            parentId={parentId}
            onParentChange={setSelectedParentId}
            onSubmit={addMember}
          />
        )}

        <div className="sidebar-tip">
          <p>Tip: Click on a node in the chart to automatically select it as the parent for a new member.</p>
        </div>
      </aside>

      <main className="main-content">
        <div className="org-chart-wrapper">
          <OrgChartWrapper
            ref={chartRef}
            data={data}
            layout={layout}
            onNodeClick={handleNodeClick}
            onEdit={handleEditRequest}
            onDelete={handleDeleteRequest}
          />
          {isFullscreen && (
            <Tooltip content="Exit Full Screen" description="Return to standard layout." position="left">
              <button type="button" onClick={toggleFullscreen} className="icon-btn-secondary exit-fullscreen-btn" aria-label="Exit full screen">
                <Minimize2 size={24} />
              </button>
            </Tooltip>
          )}
        </div>
      </main>

      {modal && <Modal key={modal.key} config={modal} onClose={closeModal} />}
    </div>
  );
}

export default App;
