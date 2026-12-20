import { loadCharts, loadTheme, saveCharts, saveCurrentChartId, saveTheme, THEME_KEY } from './lib/storage';
import { membersToCSV } from './lib/csv';
import type { Member, Theme } from './types';

const SAMPLE_CHART_ID = 'northstar-sample';

const SAMPLE_TEAM: Member[] = [
  {
    id: '1',
    parentId: '',
    name: 'Elena Vance',
    role: 'Chief Executive Officer',
    details: '<ul><li>Company strategy &amp; board governance</li><li>Executive leadership &amp; culture</li></ul>',
  },
  {
    id: '2',
    parentId: '1',
    name: 'Marcus Chen',
    role: 'VP of Engineering',
    details: '<ul><li>Core platform architecture</li><li>Cloud infrastructure &amp; reliability</li></ul>',
  },
  {
    id: '3',
    parentId: '1',
    name: 'Priya Nair',
    role: 'Head of Product',
    details: '<ul><li>Multi-year product roadmap</li><li>Customer research &amp; product discovery</li></ul>',
  },
  {
    id: '4',
    parentId: '1',
    name: 'David Park',
    role: 'VP of Design',
    details: '<ul><li>Design systems &amp; accessibility</li><li>Brand &amp; interactive experiences</li></ul>',
  },
  {
    id: '5',
    parentId: '2',
    name: 'Hannah Brooks',
    role: 'Staff Systems Engineer',
    details: '<ul><li>Distributed storage &amp; performance</li><li>Security hardening</li></ul>',
  },
  {
    id: '6',
    parentId: '2',
    name: 'Mateo Silva',
    role: 'Frontend Tech Lead',
    details: '<ul><li>Interactive visualization engine</li><li>Web performance &amp; testing</li></ul>',
  },
  {
    id: '7',
    parentId: '3',
    name: 'Sarah Lin',
    role: 'Group Product Manager',
    details: '<ul><li>Enterprise workflows &amp; CSV integrations</li></ul>',
  },
  {
    id: '8',
    parentId: '3',
    name: 'Alex Rivera',
    role: 'Senior Product Manager',
    details: '<ul><li>Self-serve onboarding &amp; growth</li></ul>',
  },
  {
    id: '9',
    parentId: '4',
    name: 'Nadia Okafor',
    role: 'Principal Product Designer',
    details: '<ul><li>Core workspace &amp; navigation patterns</li></ul>',
  },
  {
    id: '10',
    parentId: '4',
    name: 'Liam O’Connor',
    role: 'Design Systems Lead',
    details: '<ul><li>Dark &amp; light theme tokens and WCAG contrast</li></ul>',
  },
];

function applyTheme(theme: Theme) {
  if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

// ---------- Theme Toggle (shared with /app/) ----------
const themeBtn = document.querySelector<HTMLButtonElement>('[data-action="toggle-theme"]');
applyTheme(loadTheme());

themeBtn?.addEventListener('click', () => {
  const next: Theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  applyTheme(next);
  saveTheme(next);
});

window.addEventListener('storage', event => {
  if (event.key === THEME_KEY) applyTheme(loadTheme());
});

// ---------- Interactive Hero Layout & Manager Preview ----------
const previewTree = document.querySelector<HTMLElement>('[data-preview-tree]');
const layoutButtons = document.querySelectorAll<HTMLButtonElement>('[data-layout-btn]');

layoutButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const layout = btn.dataset.layoutBtn ?? 'top';
    previewTree?.setAttribute('data-preview-layout', layout);
    layoutButtons.forEach(other => {
      other.setAttribute('aria-pressed', String(other === btn));
    });
  });
});

const previewNodes = document.querySelectorAll<HTMLButtonElement>('[data-preview-member]');
const managerStatus = document.querySelector<HTMLElement>('[data-manager-status]');

previewNodes.forEach(node => {
  node.addEventListener('click', () => {
    previewNodes.forEach(other => other.classList.toggle('is-selected', other === node));
    const member = node.dataset.previewMember ?? 'Elena Vance (CEO)';
    if (managerStatus) {
      managerStatus.textContent = `Default manager set to ${member} — just like clicking a card in the app.`;
    }
  });
});

// ---------- "Try with Sample Team" Launcher ----------
document.querySelectorAll<HTMLButtonElement>('[data-action="open-sample"]').forEach(btn => {
  btn.addEventListener('click', () => {
    const charts = loadCharts();
    charts[SAMPLE_CHART_ID] = {
      id: SAMPLE_CHART_ID,
      name: 'Northstar Org (Sample)',
      data: SAMPLE_TEAM,
    };
    saveCharts(charts);
    saveCurrentChartId(SAMPLE_CHART_ID);
    window.location.assign('/app/');
  });
});

// ---------- Copy CSV Template & Download Sample CSV ----------
const copyBtn = document.querySelector<HTMLButtonElement>('[data-action="copy-csv"]');
const csvCode = document.querySelector<HTMLElement>('#csv-template-code');

copyBtn?.addEventListener('click', async () => {
  const text = csvCode?.textContent?.trim() ?? '';
  if (!text || !navigator.clipboard) return;
  await navigator.clipboard.writeText(text);
  const original = copyBtn.textContent;
  copyBtn.textContent = 'Copied!';
  setTimeout(() => {
    copyBtn.textContent = original;
  }, 1800);
});

const downloadBtn = document.querySelector<HTMLButtonElement>('[data-action="download-sample-csv"]');
downloadBtn?.addEventListener('click', () => {
  const blob = new Blob(['\uFEFF' + membersToCSV(SAMPLE_TEAM)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'northstar-sample-org.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
});

// ---------- Stick-figure mascot ----------
// Loaded after the page, and not at all for readers who ask for reduced motion.
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const start = () => void import('./mascot/mascot').then(mascot => mascot.startMascot());
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
