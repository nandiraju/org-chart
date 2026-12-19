import type { ChangeEvent, ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  FolderPlus,
  Maximize2,
  Moon,
  Network,
  Pencil,
  Save,
  Scan,
  Sun,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import { Tooltip } from './Tooltip';
import type { Layout, SavedChart, Theme } from '../types';

export interface TopBarProps {
  charts: SavedChart[];
  currentChartId: string;
  onSwitchChart: (id: string) => void;
  onNewChart: () => void;
  onRenameChart: () => void;
  onDeleteChart: () => void;

  /** The search control, rendered in the centre of the bar. */
  search: ReactNode;

  onAddMember: () => void;
  /** Explains who a new member will report to; shown in the tooltip and as the button's description. */
  addMemberHint: string;

  onExpandAll: () => void;
  onCollapseAll: () => void;
  onFit: () => void;
  onToggleFullscreen: () => void;

  layout: Layout;
  onLayoutChange: (layout: Layout) => void;

  theme: Theme;
  onThemeChange: (theme: Theme) => void;

  onImport: (e: ChangeEvent<HTMLInputElement>) => void;
  onExport: () => void;
  exportDisabled: boolean;
  onSave: () => void;
  saved: boolean;
}

/** Rotation of the "network" glyph so it points the way the tree grows. */
const LAYOUTS: { value: Layout; label: string; tip: string; rotate: number }[] = [
  { value: 'top', label: 'Top', tip: 'Top-down', rotate: 0 },
  { value: 'left', label: 'Left', tip: 'Left to right', rotate: -90 },
  { value: 'right', label: 'Right', tip: 'Right to left', rotate: 90 },
  { value: 'bottom', label: 'Bottom', tip: 'Bottom-up', rotate: 180 },
];

const ICON = 18;

interface IconButtonProps {
  label: string;
  description?: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}

function IconButton({ label, description, onClick, children, className = '', disabled }: IconButtonProps) {
  return (
    <Tooltip content={label} description={description} position="bottom">
      <button type="button" className={`tb-btn ${className}`.trim()} aria-label={label} onClick={onClick} disabled={disabled}>
        {children}
      </button>
    </Tooltip>
  );
}

/** Application top navigation bar: chart picker, search, view/layout/data/theme controls and the Add Member action. */
export function TopBar(props: TopBarProps) {
  const { charts, currentChartId, layout, theme } = props;

  return (
    <header className="topbar">
      <div className="topbar__start">
        <a href={import.meta.env.BASE_URL} className="brand" aria-label="Org Chart home" title="Back to home">
          {/* Decorative: the heading beside it already names the app. */}
          <img className="brand__mark" src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={34} height={34} />
          <h1 className="brand__name">Org Chart</h1>
        </a>

        <div className="chart-picker">
          <label htmlFor="chart-select" className="visually-hidden">
            Select Active Chart
          </label>
          <select id="chart-select" className="chart-picker__select" value={currentChartId} onChange={e => props.onSwitchChart(e.target.value)}>
            {charts.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} className="chart-picker__chevron" aria-hidden="true" />
        </div>

        <div className="tb-group" role="group" aria-label="Chart">
          <IconButton label="New chart" description="Start a fresh organizational chart." onClick={props.onNewChart}>
            <FolderPlus size={ICON} />
          </IconButton>
          <IconButton label="Rename chart" description="Change the name of the active chart." onClick={props.onRenameChart}>
            <Pencil size={ICON} />
          </IconButton>
          <IconButton label="Delete chart" description="Permanently remove the active chart." onClick={props.onDeleteChart} className="tb-btn--danger">
            <Trash2 size={ICON} />
          </IconButton>
        </div>
      </div>

      <div className="topbar__center">{props.search}</div>

      <div className="topbar__end">
        <div className="tb-group" role="group" aria-label="View">
          <IconButton label="Expand all" description="Reveal every member and fit the chart to the screen." onClick={props.onExpandAll}>
            <ChevronsUpDown size={ICON} />
          </IconButton>
          <IconButton label="Collapse all" description="Fold all branches back to the top level." onClick={props.onCollapseAll}>
            <ChevronsDownUp size={ICON} />
          </IconButton>
          <IconButton label="Fit to screen" description="Scale and center the chart in the window." onClick={props.onFit}>
            <Scan size={ICON} />
          </IconButton>
          <IconButton label="Full screen" description="Hide the toolbar and use the whole screen." onClick={props.onToggleFullscreen}>
            <Maximize2 size={ICON} />
          </IconButton>
        </div>

        <span className="tb-divider" aria-hidden="true" />

        <div className="tb-seg" role="group" aria-label="Layout orientation">
          {LAYOUTS.map(l => (
            <Tooltip key={l.value} content={`${l.tip} layout`} position="bottom">
              <button
                type="button"
                className={`tb-seg__btn${layout === l.value ? ' is-active' : ''}`}
                aria-label={l.label}
                aria-pressed={layout === l.value}
                onClick={() => props.onLayoutChange(l.value)}
              >
                <Network size={16} style={{ transform: `rotate(${l.rotate}deg)` }} aria-hidden="true" />
              </button>
            </Tooltip>
          ))}
        </div>

        <span className="tb-divider" aria-hidden="true" />

        <div className="tb-group" role="group" aria-label="Data">
          <Tooltip content="Import CSV" description="Load a CSV export as a new chart." position="bottom">
            <label className="tb-btn" aria-label="Import CSV">
              <Upload size={ICON} aria-hidden="true" />
              <input data-testid="csv-input" type="file" accept=".csv,text/csv" onChange={props.onImport} className="visually-hidden" />
            </label>
          </Tooltip>
          <IconButton label="Export CSV" description="Download the active chart as a CSV file." onClick={props.onExport} disabled={props.exportDisabled}>
            <Download size={ICON} />
          </IconButton>
          <IconButton label="Save changes" description="Changes save automatically. Click to save now." onClick={props.onSave} className={props.saved ? 'is-success' : ''}>
            {props.saved ? <Check size={ICON} /> : <Save size={ICON} />}
          </IconButton>
        </div>

        <span className="tb-divider" aria-hidden="true" />

        <div className="tb-seg" role="group" aria-label="Theme">
          {(['dark', 'light'] as const).map(t => {
            const label = t === 'dark' ? 'Dark' : 'Light';
            return (
              <Tooltip key={t} content={`${label} theme`} position="bottom">
                <button type="button" className={`tb-seg__btn${theme === t ? ' is-active' : ''}`} aria-label={label} aria-pressed={theme === t} onClick={() => props.onThemeChange(t)}>
                  {t === 'dark' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
                </button>
              </Tooltip>
            );
          })}
        </div>

        <Tooltip content="Add a member" description={props.addMemberHint} position="bottom">
          <button type="button" id="add-member-btn" className="tb-primary" aria-label="Add Member" aria-describedby="add-member-hint" onClick={props.onAddMember}>
            <UserPlus size={ICON} aria-hidden="true" />
            <span className="tb-primary__label">Add Member</span>
          </button>
        </Tooltip>
        <span id="add-member-hint" data-testid="add-parent-hint" className="visually-hidden">
          {props.addMemberHint}
        </span>
      </div>
    </header>
  );
}
