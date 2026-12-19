import type { Member } from '../types';
import { normalizeMember, validateHierarchy, type HierarchyIssue } from './tree';

/**
 * RFC 4180 CSV parser. Handles quoted fields, escaped quotes (""),
 * commas/newlines inside quotes, CRLF/LF line endings and a UTF-8 BOM.
 */
export function parseCSV(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    // A quote only opens a quoted field at its start; elsewhere (6" pipe, Bob "Bo" Lee) it is literal text.
    if (char === '"' && field.trim() === '') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully blank lines
  return rows.filter(r => r.some(cell => cell.trim() !== ''));
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Quotes a value and neutralises spreadsheet formula injection (CWE-1236). */
export function toCSVField(value: string | undefined): string {
  let v = value ?? '';
  if (FORMULA_PREFIX.test(v)) v = `'${v}`;
  return `"${v.replace(/"/g, '""')}"`;
}

/** Reverses the formula-injection guard applied by {@link toCSVField}. */
function fromCSVField(value: string, trim = true): string {
  const v = trim ? value.trim() : value;
  return /^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v;
}

export const CSV_HEADERS = ['id', 'parentId', 'name', 'role', 'imageUrl', 'details'] as const;

export function membersToCSV(members: Member[]): string {
  const lines = [CSV_HEADERS.join(',')];
  for (const m of members) {
    lines.push([m.id, m.parentId, m.name, m.role, m.imageUrl, m.details].map(toCSVField).join(','));
  }
  return lines.join('\r\n');
}

export interface CSVImportResult {
  members: Member[];
  errors: string[];
  warnings: string[];
  issues: HierarchyIssue[];
}

/**
 * Parses an org chart CSV. Header names are case-insensitive; `id`, `name`
 * are required columns, others optional. Returns structural issues so the
 * caller can refuse to import data that cannot be rendered as a single tree.
 */
export function parseMembersCSV(text: string): CSVImportResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rows = parseCSV(text);

  if (rows.length === 0) {
    return { members: [], errors: ['The file is empty.'], warnings, issues: [] };
  }

  const headers = rows[0].map(h => h.trim().toLowerCase().replace(/[\s_-]/g, ''));
  const col = (name: string) => headers.indexOf(name.toLowerCase());
  const idx = {
    id: col('id'),
    parentId: col('parentid'),
    name: col('name'),
    role: col('role'),
    imageUrl: col('imageurl'),
    details: col('details'),
  };

  if (idx.id === -1 || idx.name === -1) {
    errors.push('CSV must contain at least "id" and "name" columns.');
    return { members: [], errors, warnings, issues: [] };
  }

  const members: Member[] = [];
  rows.slice(1).forEach((cols, i) => {
    const get = (k: keyof typeof idx) => (idx[k] === -1 ? '' : fromCSVField(cols[idx[k]] ?? ''));
    const member = normalizeMember({
      id: get('id'),
      parentId: get('parentId'),
      name: get('name'),
      role: get('role'),
      imageUrl: get('imageUrl'),
      details: idx.details === -1 ? '' : fromCSVField(cols[idx.details] ?? '', false),
    });
    if (!member.id) {
      warnings.push(`Row ${i + 2} skipped: missing id.`);
      return;
    }
    if (!member.name) {
      warnings.push(`Row ${i + 2}: missing name, using "Unnamed".`);
      member.name = 'Unnamed';
    }
    members.push(member);
  });

  if (members.length === 0) errors.push('No valid rows found.');

  return { members, errors, warnings, issues: validateHierarchy(members) };
}

/** `my_team_2026-11-15.csv`: a filesystem-safe chart name plus the *local* calendar date. */
export function exportFilename(chartName: string | undefined, date: Date = new Date()): string {
  const safeName = (chartName ?? 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'chart';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${safeName}_${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.csv`;
}
