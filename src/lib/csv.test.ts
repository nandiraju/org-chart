import { describe, expect, it } from 'vitest';
import sampleCsv from '../../actual.csv?raw';
import type { Member } from '../types';
import { exportFilename, membersToCSV, parseCSV, parseMembersCSV, toCSVField } from './csv';

describe('parseCSV', () => {
  it('parses simple rows', () => {
    expect(parseCSV('a,b,c\n1,2,3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
  });

  it('handles quoted commas, escaped quotes and embedded newlines', () => {
    const csv = 'name,details\n"Doe, John","He said ""hi""\nand left"';
    expect(parseCSV(csv)).toEqual([['name', 'details'], ['Doe, John', 'He said "hi"\nand left']]);
  });

  it('handles CRLF, BOM, trailing newline and blank lines', () => {
    expect(parseCSV('\uFEFFa,b\r\n1,2\r\n\r\n3,4\r\n')).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
  });

  it('keeps empty fields', () => {
    expect(parseCSV('a,b,c\n1,,3\n,,x')).toEqual([['a', 'b', 'c'], ['1', '', '3'], ['', '', 'x']]);
  });
});

describe('toCSVField', () => {
  it('quotes and escapes', () => {
    expect(toCSVField('a "b", c')).toBe('"a ""b"", c"');
    expect(toCSVField(undefined)).toBe('""');
  });

  it('neutralises spreadsheet formulas', () => {
    expect(toCSVField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(toCSVField('+1')).toBe(`"'+1"`);
    expect(toCSVField('@cmd')).toBe(`"'@cmd"`);
  });
});

describe('membersToCSV / parseMembersCSV round trip', () => {
  const members: Member[] = [
    { id: '1', parentId: '', name: 'Ada "The Countess" Lovelace', role: 'CEO, Founder', imageUrl: 'https://example.com/a.png?x=1,2' },
    { id: '2', parentId: '1', name: '=Danger', role: 'CTO', details: '<ul><li>Line one</li></ul>\nMultiline, with comma' },
    { id: '3', parentId: '1', name: 'Grace', role: '-Engineer' },
  ];

  it('preserves all data exactly', () => {
    const result = parseMembersCSV(membersToCSV(members));
    expect(result.errors).toEqual([]);
    expect(result.issues).toEqual([]);
    expect(result.members).toEqual(members);
  });
});

describe('parseMembersCSV', () => {
  it('accepts case-insensitive and spaced headers in any order', () => {
    const csv = 'Name,Parent ID,ID,Role\nBoss,,1,CEO\nWorker,1,2,Dev';
    const { members, errors } = parseMembersCSV(csv);
    expect(errors).toEqual([]);
    expect(members).toEqual([
      { id: '1', parentId: '', name: 'Boss', role: 'CEO' },
      { id: '2', parentId: '1', name: 'Worker', role: 'Dev' },
    ]);
  });

  it('rejects empty files and missing required columns', () => {
    expect(parseMembersCSV('').errors[0]).toMatch(/empty/i);
    expect(parseMembersCSV('foo,bar\n1,2').errors[0]).toMatch(/id.*name/i);
  });

  it('skips rows without an id and warns', () => {
    const { members, warnings } = parseMembersCSV('id,name,role\n1,A,R\n,B,R');
    expect(members).toHaveLength(1);
    expect(warnings[0]).toMatch(/Row 3/);
  });

  it('reports hierarchy issues (multiple roots, missing parents)', () => {
    const { issues } = parseMembersCSV('id,parentId,name,role\n1,,A,R\n2,,B,R\n3,99,C,R');
    const types = issues.map(i => i.type);
    expect(types).toContain('multiple-roots');
    expect(types).toContain('missing-parent');
  });

  it('imports the bundled sample actual.csv as a valid tree', () => {
    const { members, errors, issues } = parseMembersCSV(sampleCsv);
    expect(errors).toEqual([]);
    expect(issues).toEqual([]);
    expect(members.length).toBeGreaterThan(40);
    expect(members[0]).toMatchObject({ id: '1', parentId: '', name: 'Srikanth Nandiraju', role: 'CTO' });
  });
});

describe('exportFilename', () => {
  it('slugifies the chart name and appends the local date', () => {
    expect(exportFilename('My Team!', new Date(2026, 10, 5))).toBe('my_team_2026-11-05.csv');
  });

  it('uses the local calendar date, not the UTC one', () => {
    // 23:30 local on Dec 31 is already Jan 1 in UTC for any zone behind UTC; the filename must keep the local day.
    expect(exportFilename('x', new Date(2026, 11, 31, 23, 30))).toBe('x_2026-12-31.csv');
  });

  it('falls back to "chart" when the name has no usable characters', () => {
    expect(exportFilename('***', new Date(2026, 0, 2))).toBe('chart_2026-01-02.csv');
    expect(exportFilename(undefined, new Date(2026, 0, 2))).toBe('chart_2026-01-02.csv');
  });
});

describe('parseCSV quotes inside unquoted fields', () => {
  it('keeps them as text instead of swallowing the rest of the file', () => {
    expect(parseCSV('a,6" pipe,Bob "Bo" Lee\nb,c,  "d,e"')).toEqual([['a', '6" pipe', 'Bob "Bo" Lee'], ['b', 'c', '  d,e']]);
  });
});
