import React, { useState, useCallback, useEffect } from 'react';
import { Plus, UserPlus, Edit2, X, Download, Upload, FolderOpen, Save, Check, ChevronDown, ChevronUp, Maximize, Trash2, Maximize2, Minimize2, Search } from 'lucide-react';
import { OrgChartWrapper, type OrgChartRef } from './components/OrgChartWrapper';
import { Tooltip } from './components/Tooltip';
import type { Member } from './types';

const DEFAULT_IMAGE = 'https://media.licdn.com/dms/image/v2/D5603AQEKX1AlF8EWIA/profile-displayphoto-shrink_800_800/B56ZZjxWl5GUAc-/0/1745430604613?e=1779926400&v=beta&t=yPsgYCVIVZGR5FTzAZ2pJNkhmyHSmb9IEcc7H1nM2X8';

const initialData: Member[] = [
  {
    id: '1',
    parentId: '',
    name: 'John Doe',
    role: 'Founder & CEO',
    imageUrl: DEFAULT_IMAGE,
  },
];

interface ModalState {
  isOpen: boolean;
  type: 'prompt' | 'confirm';
  title: string;
  description: string;
  defaultValue?: string;
  onConfirm: (value?: string) => void;
}

interface SavedChart {
  id: string;
  name: string;
  data: Member[];
}

const STORAGE_KEY = 'org_viz_charts_v2';
const CURRENT_CHART_KEY = 'org_viz_current_id';

function App() {
  const chartRef = React.useRef<OrgChartRef>(null);
  const [charts, setCharts] = useState<Record<string, SavedChart>>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
    const defaultId = 'default-chart';
    return {
      [defaultId]: { id: defaultId, name: 'Default Chart', data: initialData }
    };
  });

  const [currentChartId, setCurrentChartId] = useState<string>(() => {
    const savedId = localStorage.getItem(CURRENT_CHART_KEY);
    const availableIds = Object.keys(charts);
    return (savedId && charts[savedId]) ? savedId : (availableIds[0] || 'default-chart');
  });

  const [layout, setLayout] = useState<'top' | 'left' | 'bottom' | 'right'>('top');

  const activeChart = charts[currentChartId] || { data: initialData, name: 'New Chart' };
  const data = activeChart.data;

  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);
  const [modal, setModal] = useState<ModalState>({
    isOpen: false,
    type: 'confirm',
    title: '',
    description: '',
    onConfirm: () => {},
  });

  const [isFullscreen, setIsFullscreen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const searchResults = searchQuery
    ? data.filter(m => 
        m.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
        m.role.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : [];

  const handleSelectSearchResult = (member: Member) => {
    chartRef.current?.highlightNode(member.id);
    setSearchQuery(member.name);
  };

  // Sync fullscreen state with native browser fullscreen
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
      // Trigger a window resize so that OrgChartWrapper correctly fits the new width/height
      window.dispatchEvent(new Event('resize'));
      setTimeout(() => {
        chartRef.current?.fit();
      }, 250);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch((err) => {
        console.error('Error enabling full screen:', err);
      });
    } else {
      document.exitFullscreen?.().catch((err) => {
        console.error('Error exiting full screen:', err);
      });
    }
  };

  // Sync state when chart changes
  useEffect(() => {
    if (data.length > 0) {
      // Check if current parentId exists in the new data
      const parentExists = data.some(m => m.id === parentId);
      if (!parentExists) {
        setParentId(data[0].id);
      }
    } else {
      setParentId('');
    }
  }, [currentChartId, data]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(charts));
    localStorage.setItem(CURRENT_CHART_KEY, currentChartId);
  }, [charts, currentChartId]);

  const updateActiveChartData = useCallback((newData: Member[]) => {
    setCharts(prev => ({
      ...prev,
      [currentChartId]: { ...prev[currentChartId], data: newData }
    }));
  }, [currentChartId]);

  const addMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !role) return;

    const newMember: Member = {
      id: Math.random().toString(36).substr(2, 9),
      parentId: parentId || '',
      name,
      role,
      imageUrl: imageUrl.trim() || DEFAULT_IMAGE,
    };

    updateActiveChartData([...data, newMember]);
    setName('');
    setRole('');
    setImageUrl('');
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;

    const updatedData = data.map(m => 
      m.id === editingMember.id ? editingMember : m
    );
    updateActiveChartData(updatedData);
    setEditingMember(null);
  };

  const handleNodeClick = useCallback((node: any) => {
    setParentId(node.data.id);
  }, []);

  const handleEditRequest = useCallback((member: Member) => {
    setEditingMember(member);
  }, []);

  const handleDeleteRequest = useCallback((id: string) => {
    const member = data.find(m => m.id === id);
    setModal({
      isOpen: true,
      type: 'confirm',
      title: 'Delete Member',
      description: `Are you sure you want to remove ${member?.name || 'this member'} and all their direct reports?`,
      onConfirm: () => {
        const idsToDelete = new Set([id]);
        let changed = true;
        
        // Recursively find all children to delete
        while (changed) {
          changed = false;
          data.forEach(m => {
            if (m.parentId && idsToDelete.has(m.parentId) && !idsToDelete.has(m.id)) {
              idsToDelete.add(m.id);
              changed = true;
            }
          });
        }

        const newData = data.filter(m => !idsToDelete.has(m.id));
        updateActiveChartData(newData);
        
        if (idsToDelete.has(parentId)) {
          setParentId(newData[0]?.id || '');
        }
      }
    });
  }, [data, parentId, updateActiveChartData]);

  const resetChart = () => {
    setModal({
      isOpen: true,
      type: 'prompt',
      title: 'Create New Chart',
      description: 'Enter a name for your new organizational chart:',
      defaultValue: 'New Team Chart',
      onConfirm: (name) => {
        if (!name) return;
        const newId = Date.now().toString();
        const newCharts = {
          ...charts,
          [newId]: {
            id: newId,
            name,
            data: initialData,
          },
        };
        setCharts(newCharts);
        setCurrentChartId(newId);
      }
    });
  };

  const deleteActiveChart = () => {
    const chartCount = Object.keys(charts).length;
    if (chartCount <= 1) {
      setModal({
        isOpen: true,
        type: 'confirm',
        title: 'Cannot Delete',
        description: 'You cannot delete the only remaining chart. Please create a new one first.',
        onConfirm: () => {}
      });
      return;
    }

    setModal({
      isOpen: true,
      type: 'confirm',
      title: 'Delete Chart',
      description: `Are you sure you want to delete the chart "${activeChart.name}"? This action cannot be undone.`,
      onConfirm: () => {
        const remainingCharts = { ...charts };
        delete remainingCharts[currentChartId];
        
        const nextId = Object.keys(remainingCharts)[0];
        setCharts(remainingCharts);
        setCurrentChartId(nextId);
      }
    });
  };

  const importCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const rows = content.split('\n').filter(r => r.trim());

        const parseCSVLine = (line: string): string[] => {
          const result: string[] = [];
          let current = '';
          let inQuotes = false;
          for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
              inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
              result.push(current);
              current = '';
            } else {
              current += char;
            }
          }
          result.push(current);
          return result;
        };

        const importedData: Member[] = rows.slice(1).map(row => {
          const columns = parseCSVLine(row);
          return {
            id: columns[0]?.trim().replace(/^"|"$/g, '') || '',
            parentId: columns[1]?.trim().replace(/^"|"$/g, '') || '',
            name: columns[2]?.trim().replace(/^"|"$/g, '') || '',
            role: columns[3]?.trim().replace(/^"|"$/g, '') || '',
            imageUrl: columns[4]?.trim().replace(/^"|"$/g, '') || DEFAULT_IMAGE,
          };
        });

        setModal({
          isOpen: true,
          type: 'prompt',
          title: 'Import Chart',
          description: 'Enter a name for the imported chart:',
          defaultValue: file.name.replace('.csv', ''),
          onConfirm: (name) => {
            if (!name) return;
            const newId = Date.now().toString();
            setCharts({
              ...charts,
              [newId]: {
                id: newId,
                name,
                data: importedData,
              },
            });
            setCurrentChartId(newId);
          }
        });
      } catch (error) {
        alert('Failed to parse CSV. Please ensure it follows the format exported by this tool.');
        console.error(error);
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset input
  };

  const exportToCSV = () => {
    const headers = ['id', 'parentId', 'name', 'role', 'imageUrl'];
    const rows = data.map(m => [
      m.id,
      m.parentId || '',
      `"${m.name.replace(/"/g, '""')}"`,
      `"${m.role.replace(/"/g, '""')}"`,
      m.imageUrl || ''
    ]);
    
    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `${activeChart.name.toLowerCase().replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const manualSave = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(charts));
    localStorage.setItem(CURRENT_CHART_KEY, currentChartId);
    setShowSavedFeedback(true);
    setTimeout(() => setShowSavedFeedback(false), 2000);
  };


  return (
    <div className={`app-container ${isFullscreen ? 'fullscreen-active' : ''}`}>
      <aside className="sidebar">

        <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '1rem', color: 'white', borderRadius: '12px', border: '1px solid #3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.1)', marginBottom: '1rem' }}>
            <FolderOpen size={20} style={{ color: '#3b82f6' }} />
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <span style={{ fontSize: '0.65rem', textTransform: 'uppercase', opacity: 0.6, letterSpacing: '0.05em' }}>Select Active Chart</span>
              <select 
                value={currentChartId} 
                onChange={(e) => setCurrentChartId(e.target.value)}
                style={{ background: 'none', border: 'none', color: 'white', width: '100%', cursor: 'pointer', outline: 'none', fontSize: '1rem', fontWeight: 600, marginTop: '2px' }}
              >
                {Object.values(charts).map(c => (
                  <option key={c.id} value={c.id} style={{ background: '#1e293b' }}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
            <div>
              <span style={{ fontSize: '0.65rem', textTransform: 'uppercase', opacity: 0.6, letterSpacing: '0.05em', marginBottom: '0.5rem', display: 'block' }}>Data Management</span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Tooltip content="New Chart" description="Create a fresh organizational chart from scratch.">
                  <button onClick={resetChart} className="icon-btn-secondary">
                    <Plus size={18} />
                  </button>
                </Tooltip>
                
                <Tooltip content="Import CSV" description="Upload a previously exported CSV to restore a team structure.">
                  <label className="icon-btn-secondary" style={{ cursor: 'pointer' }}>
                    <Upload size={18} />
                    <input type="file" accept=".csv" onChange={importCSV} style={{ display: 'none' }} />
                  </label>
                </Tooltip>

                <Tooltip content="Export CSV" description="Download current chart as a CSV for backup or sharing.">
                  <button onClick={exportToCSV} className="icon-btn-secondary">
                    <Download size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Delete Chart" description="Permanently remove the currently active chart.">
                  <button onClick={deleteActiveChart} className="icon-btn-secondary" style={{ color: '#ef4444' }}>
                    <Trash2 size={18} />
                  </button>
                </Tooltip>
              </div>
            </div>

            <div>
              <span style={{ fontSize: '0.65rem', textTransform: 'uppercase', opacity: 0.6, letterSpacing: '0.05em', marginBottom: '0.5rem', display: 'block' }}>Navigation</span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Tooltip content="Expand All" description="Reveal all members and fit the entire chart to screen.">
                  <button 
                    onClick={() => {
                      chartRef.current?.expandAll();
                      setTimeout(() => chartRef.current?.fit(), 200);
                    }} 
                    className="icon-btn-secondary"
                  >
                    <ChevronDown size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Collapse All" description="Hide all branches and focus on the top level.">
                  <button onClick={() => chartRef.current?.collapseAll()} className="icon-btn-secondary">
                    <ChevronUp size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Fit to Screen" description="Auto-scale and center the chart to fit your window.">
                  <button onClick={() => chartRef.current?.fit()} className="icon-btn-secondary">
                    <Maximize size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Full Screen" description="View the chart in immersive full screen mode.">
                  <button onClick={toggleFullscreen} className="icon-btn-secondary">
                    <Maximize2 size={18} />
                  </button>
                </Tooltip>

                <Tooltip content="Save Changes" description="Manually persist all updates to local storage.">
                  <button 
                    onClick={manualSave} 
                    className="icon-btn-secondary"
                    style={{ 
                      backgroundColor: showSavedFeedback ? '#059669' : '#1e293b',
                      borderColor: showSavedFeedback ? '#10b981' : '#334155',
                      color: showSavedFeedback ? 'white' : 'inherit'
                    }}
                  >
                    {showSavedFeedback ? <Check size={18} /> : <Save size={18} />}
                  </button>
                </Tooltip>
              </div>
            </div>

            <div>
              <span style={{ fontSize: '0.65rem', textTransform: 'uppercase', opacity: 0.6, letterSpacing: '0.05em', marginBottom: '0.5rem', display: 'block' }}>Layout Orientation</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.25rem', backgroundColor: '#0f172a', padding: '0.25rem', borderRadius: '8px', border: '1px solid #334155' }}>
                {(['top', 'left', 'right', 'bottom'] as const).map((l) => (
                  <button
                    key={l}
                    onClick={() => {
                      setLayout(l);
                      setTimeout(() => {
                        chartRef.current?.fit();
                      }, 250);
                    }}
                    style={{
                      background: layout === l ? '#3b82f6' : 'none',
                      border: 'none',
                      borderRadius: '6px',
                      color: layout === l ? 'white' : '#94a3b8',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      padding: '0.5rem 0',
                      cursor: 'pointer',
                      textTransform: 'capitalize',
                      transition: 'all 0.2s',
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </nav>

        <div style={{ position: 'relative', marginBottom: '1.5rem' }}>
          <span style={{ fontSize: '0.65rem', textTransform: 'uppercase', opacity: 0.6, letterSpacing: '0.05em', marginBottom: '0.5rem', display: 'block' }}>Search Members</span>
          <div style={{ position: 'relative' }}>
            <input 
              type="text" 
              placeholder="Search by name or role..." 
              className="form-input" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '100%', paddingLeft: '2.5rem', paddingRight: searchQuery ? '2.5rem' : '1rem', boxSizing: 'border-box' }}
            />
            <div style={{ position: 'absolute', left: '0.875rem', top: '50%', transform: 'translateY(-50%)', opacity: 0.5, display: 'flex', alignItems: 'center' }}>
              <Search size={18} />
            </div>
            {searchQuery && (
              <button 
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  chartRef.current?.highlightNode(null);
                }}
                style={{ position: 'absolute', right: '0.875rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          {/* Search Results Dropdown */}
          {searchQuery && searchResults.length > 0 && (
            <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', marginTop: '0.25rem', backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px', zIndex: 100, maxHeight: '200px', overflowY: 'auto', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3)' }}>
              {searchResults.map(member => (
                <div 
                  key={member.id} 
                  onClick={() => handleSelectSearchResult(member)}
                  style={{ padding: '0.75rem 1rem', cursor: 'pointer', borderBottom: '1px solid #334155', display: 'flex', gap: '0.75rem', alignItems: 'center', transition: 'background-color 0.2s' }}
                  onMouseOver={(e) => e.currentTarget.style.backgroundColor = '#334155'}
                  onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundImage: `url(${member.imageUrl || DEFAULT_IMAGE})`, backgroundSize: 'cover', backgroundPosition: 'center', border: '1px solid #3b82f6' }} />
                  <div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
                    <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'white', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.name}</span>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.role}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          {searchQuery && searchResults.length === 0 && (
            <div style={{ position: 'absolute', left: 0, right: 0, top: '100%', marginTop: '0.25rem', backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px', zIndex: 100, padding: '1rem', color: '#94a3b8', fontSize: '0.875rem', textAlign: 'center', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3)' }}>
              No results found
            </div>
          )}
        </div>

        {editingMember ? (
          <div className="form-container animate-fade-in" style={{ backgroundColor: '#1e293b', padding: '1.5rem', borderRadius: '12px', border: '1px solid #3b82f6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Edit2 size={18} />
                Edit Member
              </h3>
              <button onClick={() => setEditingMember(null)} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group">
                <label>Full Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={editingMember.name}
                  onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Role / Position</label>
                <input
                  type="text"
                  className="form-input"
                  value={editingMember.role}
                  onChange={(e) => setEditingMember({ ...editingMember, role: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Image URL (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="https://example.com/photo.jpg"
                  value={editingMember.imageUrl || ''}
                  onChange={(e) => setEditingMember({ ...editingMember, imageUrl: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Reports to</label>
                <select
                  className="form-input"
                  value={editingMember.parentId || ''}
                  onChange={(e) => setEditingMember({ ...editingMember, parentId: e.target.value })}
                >
                  <option value="">No Parent (Root)</option>
                  {data
                    .filter(m => m.id !== editingMember.id) // Cannot report to self
                    .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name} ({member.role})
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-primary" style={{ marginTop: '0.5rem', backgroundColor: '#3b82f6' }}>
                Update Member
              </button>
            </form>
          </div>
        ) : (
          <div className="form-container animate-fade-in" style={{ backgroundColor: '#111827', padding: '1.5rem', borderRadius: '12px', border: '1px solid var(--border)' }}>
            <h3 style={{ marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <UserPlus size={18} />
              Add New Member
            </h3>
            <form onSubmit={addMember} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-group">
                <label>Full Name</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="John Doe"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label>Role / Position</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Software Engineer"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label>Image URL (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="https://example.com/photo.jpg"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Reports to</label>
                <select
                  className="form-input"
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                >
                  <option value="">No Parent (Root)</option>
                  {data.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name} ({member.role})
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn-primary" style={{ marginTop: '0.5rem' }}>
                <Plus size={18} />
                Add to Chart
              </button>
            </form>
          </div>
        )}
        
        <div style={{ marginTop: 'auto', padding: '1rem', backgroundColor: '#0f172a', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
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
            <Tooltip content="Exit Full Screen" description="Return to standard layout.">
              <button 
                onClick={toggleFullscreen} 
                className="icon-btn-secondary" 
                style={{ 
                  position: 'absolute', 
                  top: '1.5rem', 
                  right: '1.5rem', 
                  zIndex: 50, 
                  backgroundColor: 'rgba(30, 41, 59, 0.75)', 
                  backdropFilter: 'blur(8px)', 
                  borderColor: 'rgba(51, 65, 85, 0.8)',
                  width: '48px',
                  height: '48px',
                  borderRadius: '12px',
                  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.3)'
                }}
              >
                <Minimize2 size={24} style={{ color: 'white' }} />
              </button>
            </Tooltip>
          )}
        </div>
      </main>

      {/* Modal Component */}
      {modal.isOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)' }}>
          <div className="animate-fade-in" style={{ backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border)', borderRadius: '16px', padding: '2rem', width: '400px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
            <h2 style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}>{modal.title}</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: '1.5' }}>{modal.description}</p>
            
            {modal.type === 'prompt' && (
              <input 
                id="modal-input"
                type="text" 
                className="form-input" 
                defaultValue={modal.defaultValue}
                autoFocus
                style={{ width: '100%', marginBottom: '1.5rem' }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    modal.onConfirm((e.target as HTMLInputElement).value);
                    setModal({ ...modal, isOpen: false });
                  }
                }}
              />
            )}
            
            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
              <button 
                className="icon-btn-secondary" 
                style={{ width: 'auto', padding: '0 1.5rem', height: '44px' }}
                onClick={() => setModal({ ...modal, isOpen: false })}
              >
                Cancel
              </button>
              <button 
                className="btn-primary" 
                style={{ height: '44px', padding: '0 1.5rem' }}
                onClick={() => {
                  const val = (document.getElementById('modal-input') as HTMLInputElement)?.value;
                  modal.onConfirm(val);
                  setModal({ ...modal, isOpen: false });
                }}
              >
                {modal.type === 'prompt' ? 'Confirm' : modal.title === 'Delete Chart' || modal.title === 'Delete Member' ? 'Delete' : 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
