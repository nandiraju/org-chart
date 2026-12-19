import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minimize2 } from 'lucide-react';
import { OrgChartWrapper, type OrgChartRef } from './components/OrgChartWrapper';
import { Tooltip } from './components/Tooltip';
import { Modal, type ModalConfig } from './components/Modal';
import { MemberForm, type MemberDraft } from './components/MemberForm';
import { TopBar } from './components/TopBar';
import { SearchBox } from './components/SearchBox';
import type { Layout, Member, SavedChart, Theme } from './types';
import { safeImageUrl } from './lib/html';
import { formatDocumentTitle } from './lib/seo';
import { exportFilename, membersToCSV, parseMembersCSV } from './lib/csv';
import { generateId, getRoots, getValidParentOptions, removeMemberCascade, validateHierarchy } from './lib/tree';
import {
  STORAGE_KEY,
  createInitialData,
  loadCharts,
  loadCurrentChartId,
  loadLayout,
  loadTheme,
  saveCharts,
  saveCurrentChartId,
  saveLayout,
  saveTheme,
} from './lib/storage';

/** Above what storage can hold, so an export with many uploaded pictures can always be re-imported. */
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
/** Browsers can cancel a download if its blob URL is revoked right after the click, so keep it alive for a while. */
const REVOKE_URL_DELAY_MS = 40_000;

type MemberDialogState = { mode: 'add' } | { mode: 'edit'; id: string } | null;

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
  const [memberDialog, setMemberDialog] = useState<MemberDialogState>(null);
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);
  const [modal, setModal] = useState<(ModalConfig & { key: number }) | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeChart: SavedChart | undefined = charts[currentChartId];
  const data = useMemo(() => activeChart?.data ?? [], [activeChart]);
  const roots = useMemo(() => getRoots(data), [data]);
  const editingId = memberDialog?.mode === 'edit' ? memberDialog.id : null;
  const editingMember = editingId ? data.find(m => m.id === editingId) ?? null : null;
  const closeMemberDialog = useCallback(() => setMemberDialog(null), []);

  // Derived (not synced via effect): fall back to the root when the selection is gone.
  const parentId = data.some(m => m.id === selectedParentId) ? selectedParentId : roots[0]?.id ?? '';

  const openModal = useCallback((config: ModalConfig) => setModal({ ...config, key: Date.now() + Math.random() }), []);
  const closeModal = useCallback(() => setModal(null), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.title = formatDocumentTitle(activeChart?.name);
  }, [activeChart?.name]);

  useEffect(() => saveLayout(layout), [layout]);

  // Autosave. Warn once per failure streak: otherwise a full or blocked storage silently loses every edit.
  const saveWarned = useRef(false);
  useEffect(() => {
    if (saveCharts(charts)) {
      saveWarned.current = false;
      return;
    }
    if (saveWarned.current) return;
    saveWarned.current = true;
    openModal({
      type: 'alert',
      title: 'Changes Not Saved',
      description: 'Your latest changes could not be saved because browser storage is full or unavailable. Export to CSV to keep a backup.',
    });
  }, [charts, openModal]);

  useEffect(() => {
    saveCurrentChartId(currentChartId);
  }, [currentChartId]);

  // Another tab saved its charts: adopt them, otherwise our next save would silently overwrite that work.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      const incoming = loadCharts();
      // Keep unchanged charts by identity so an edit to another chart doesn't redraw the one on screen.
      setCharts(prev => {
        let changed = Object.keys(prev).length !== Object.keys(incoming).length;
        for (const [id, chart] of Object.entries(incoming)) {
          if (prev[id] && JSON.stringify(prev[id]) === JSON.stringify(chart)) incoming[id] = prev[id];
          else changed = true;
        }
        return changed ? incoming : prev;
      });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Sync fullscreen state with the native browser fullscreen API.
  const fitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!getFullscreenElement());
      clearTimeout(fitTimer.current);
      fitTimer.current = setTimeout(() => chartRef.current?.fit(), 250);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      clearTimeout(fitTimer.current);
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
    setMemberDialog(null);
  };

  // ---------- Member CRUD ----------
  /** Validates a candidate member list; returns the first problem as a user-facing message. */
  const validateNext = (draft: MemberDraft, next: Member[]): string | void => {
    const imgError = validateImageUrl(draft.imageUrl);
    if (imgError) return imgError;
    const issues = validateHierarchy(next);
    if (issues.length) return issues[0].message;
  };

  const addMember = (draft: MemberDraft): string | void => {
    const next = [...data, draftToMember(draft, generateId())];
    const error = validateNext(draft, next);
    if (error) return error;
    updateActiveChartData(() => next);
    // Remember the manager so the next "Add Member" defaults to the same team.
    setSelectedParentId(draft.parentId);
    setMemberDialog(null);
  };

  const editMember = (member: Member, draft: MemberDraft): string | void => {
    const next = data.map(m => (m.id === member.id ? draftToMember(draft, member.id) : m));
    const error = validateNext(draft, next);
    if (error) return error;
    updateActiveChartData(() => next);
    setMemberDialog(null);
  };

  const handleNodeClick = useCallback((id: string) => setSelectedParentId(id), []);
  const handleEditRequest = useCallback((id: string) => setMemberDialog({ mode: 'edit', id }), []);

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
        onConfirm: () => updateActiveChartData(prev => removeMemberCascade(prev, id).data),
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

  const renameActiveChart = () => {
    if (!activeChart) return;
    openModal({
      type: 'prompt',
      title: 'Rename Chart',
      description: 'Enter a new name for this chart:',
      defaultValue: activeChart.name,
      confirmLabel: 'Rename',
      onConfirm: name =>
        setCharts(prev => {
          const chart = prev[currentChartId];
          if (!chart || chart.name === name) return prev;
          return { ...prev, [currentChartId]: { ...chart, name } };
        }),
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
        const deletedId = currentChartId;
        const nextId = Object.keys(charts).find(id => id !== deletedId);
        setCharts(prev => {
          const remaining = { ...prev };
          delete remaining[deletedId];
          return remaining;
        });
        if (nextId) switchChart(nextId);
      },
    });
  };

  const importCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ''; // allow re-importing the same file
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      openModal({ type: 'alert', title: 'File Too Large', description: 'CSV files must be smaller than 10 MB.' });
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
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFilename(activeChart?.name);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_URL_DELAY_MS);
  };

  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  const manualSave = () => {
    const chartsSaved = saveCharts(charts);
    const currentSaved = saveCurrentChartId(currentChartId);
    if (!chartsSaved || !currentSaved) {
      openModal({ type: 'alert', title: 'Save Failed', description: 'Your browser storage is full or unavailable. Export to CSV to keep a backup.' });
      return;
    }
    setShowSavedFeedback(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setShowSavedFeedback(false), 2000);
  };

  const editParentOptions = editingMember ? getValidParentOptions(data, editingMember.id) : [];
  const editAllowRoot = !!editingMember && (roots.length === 0 || (roots.length === 1 && roots[0].id === editingMember.id));
  const selectedParent = data.find(m => m.id === parentId);
  const addMemberHint = selectedParent
    ? `New members will report to ${selectedParent.name}. Click a card in the chart to change this.`
    : 'No members yet. The first person you add becomes the top of the chart.';

  return (
    <div className={`app-container ${isFullscreen ? 'fullscreen-active' : ''}`}>
      <TopBar
        charts={Object.values(charts)}
        currentChartId={currentChartId}
        onSwitchChart={switchChart}
        onNewChart={createChart}
        onRenameChart={renameActiveChart}
        onDeleteChart={deleteActiveChart}
        search={
          <SearchBox
            key={currentChartId}
            members={data}
            onSelect={member => chartRef.current?.highlightNode(member.id)}
            onClear={() => chartRef.current?.highlightNode(null)}
          />
        }
        onAddMember={() => setMemberDialog({ mode: 'add' })}
        addMemberHint={addMemberHint}
        onExpandAll={() => chartRef.current?.expandAll()}
        onCollapseAll={() => chartRef.current?.collapseAll()}
        onFit={() => chartRef.current?.fit()}
        onToggleFullscreen={toggleFullscreen}
        layout={layout}
        onLayoutChange={setLayout}
        theme={theme}
        onThemeChange={setTheme}
        onImport={importCSV}
        onExport={exportToCSV}
        exportDisabled={data.length === 0}
        onSave={manualSave}
        saved={showSavedFeedback}
      />

      <main className="main-content">
        <div className="org-chart-wrapper">
          <OrgChartWrapper
            ref={chartRef}
            chartId={currentChartId}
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

      {memberDialog?.mode === 'add' && (
        <MemberForm
          key={`add-${currentChartId}`}
          mode="add"
          initial={{ name: '', role: '', imageUrl: '', details: '', parentId }}
          parentOptions={data}
          allowRoot={data.length === 0}
          onSubmit={addMember}
          onCancel={closeMemberDialog}
        />
      )}
      {editingMember && (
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
          onSubmit={draft => editMember(editingMember, draft)}
          onCancel={closeMemberDialog}
        />
      )}
      {modal && <Modal key={modal.key} config={modal} onClose={closeModal} />}
    </div>
  );
}

export default App;
