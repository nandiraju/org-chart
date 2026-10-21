import { describe, expect, it } from 'vitest';
import type { Member } from '../types';
import {
  generateId,
  getAncestorIds,
  getDescendantIds,
  getRoots,
  getValidParentOptions,
  normalizeMember,
  removeMemberCascade,
  validateHierarchy,
} from './tree';

const m = (id: string, parentId = '', name = `Person ${id}`): Member => ({ id, parentId, name, role: 'Role' });

// 1
// ├── 2
// │   ├── 4
// │   └── 5
// │       └── 7
// └── 3
//     └── 6
const tree: Member[] = [m('1'), m('2', '1'), m('3', '1'), m('4', '2'), m('5', '2'), m('6', '3'), m('7', '5')];

describe('generateId', () => {
  it('produces unique non-empty ids', () => {
    const ids = new Set(Array.from({ length: 1000 }, generateId));
    expect(ids.size).toBe(1000);
    ids.forEach(id => expect(id).toMatch(/\S+/));
  });
});

describe('getDescendantIds', () => {
  it('returns the full subtree excluding the node itself', () => {
    expect(getDescendantIds(tree, '2')).toEqual(new Set(['4', '5', '7']));
    expect(getDescendantIds(tree, '1').size).toBe(6);
  });

  it('returns an empty set for leaves and unknown ids', () => {
    expect(getDescendantIds(tree, '7').size).toBe(0);
    expect(getDescendantIds(tree, 'nope').size).toBe(0);
  });

  it('terminates on cyclic data', () => {
    const cyclic = [m('a', 'b'), m('b', 'a')];
    expect(getDescendantIds(cyclic, 'a')).toEqual(new Set(['b']));
  });
});

describe('removeMemberCascade', () => {
  it('removes the node and all descendants', () => {
    const { data, removed } = removeMemberCascade(tree, '2');
    expect(removed).toEqual(new Set(['2', '4', '5', '7']));
    expect(data.map(x => x.id)).toEqual(['1', '3', '6']);
  });

  it('removing the root empties the chart', () => {
    expect(removeMemberCascade(tree, '1').data).toEqual([]);
  });

  it('does not mutate the input', () => {
    const copy = structuredClone(tree);
    removeMemberCascade(tree, '3');
    expect(tree).toEqual(copy);
  });
});

describe('getValidParentOptions', () => {
  it('excludes the member and its descendants (prevents cycles)', () => {
    expect(getValidParentOptions(tree, '2').map(x => x.id)).toEqual(['1', '3', '6']);
  });

  it('allows everyone else for a leaf', () => {
    expect(getValidParentOptions(tree, '7').map(x => x.id)).toEqual(['1', '2', '3', '4', '5', '6']);
  });
});

describe('getRoots / getAncestorIds', () => {
  it('finds roots', () => {
    expect(getRoots(tree).map(x => x.id)).toEqual(['1']);
  });

  it('walks up to the root', () => {
    expect(getAncestorIds(tree, '7')).toEqual(['5', '2', '1']);
    expect(getAncestorIds(tree, '1')).toEqual([]);
  });

  it('is cycle-safe', () => {
    expect(getAncestorIds([m('a', 'b'), m('b', 'a')], 'a')).toEqual(['b']);
  });
});

describe('validateHierarchy', () => {
  it('accepts a valid single-root tree and empty data', () => {
    expect(validateHierarchy(tree)).toEqual([]);
    expect(validateHierarchy([])).toEqual([]);
  });

  it('detects multiple roots', () => {
    const issues = validateHierarchy([m('1'), m('2')]);
    expect(issues.map(i => i.type)).toContain('multiple-roots');
  });

  it('detects missing parents', () => {
    const issues = validateHierarchy([m('1'), m('2', 'ghost')]);
    expect(issues.find(i => i.type === 'missing-parent')?.ids).toEqual(['2']);
  });

  it('detects duplicate ids', () => {
    const issues = validateHierarchy([m('1'), m('2', '1'), m('2', '1')]);
    expect(issues.find(i => i.type === 'duplicate-id')?.ids).toEqual(['2']);
  });

  it('detects self-parenting', () => {
    const issues = validateHierarchy([m('1'), m('2', '2')]);
    expect(issues.map(i => i.type)).toContain('self-parent');
  });

  it('detects cycles and the absence of a root', () => {
    const issues = validateHierarchy([m('a', 'c'), m('b', 'a'), m('c', 'b')]);
    const types = issues.map(i => i.type);
    expect(types).toContain('cycle');
    expect(types).toContain('no-root');
  });

  it('detects a detached cycle alongside a valid root', () => {
    const issues = validateHierarchy([m('1'), m('a', 'b'), m('b', 'a')]);
    expect(issues.map(i => i.type)).toEqual(['cycle']);
  });

  it('detects empty ids', () => {
    expect(validateHierarchy([m('1'), m('', '1')]).map(i => i.type)).toContain('empty-id');
  });
});

describe('normalizeMember', () => {
  it('strips d3 bookkeeping fields and trims values', () => {
    const result = normalizeMember({ id: ' 1 ', parentId: ' ', name: ' A ', role: ' B ', _expanded: true, _pagingStep: 5 });
    expect(result).toEqual({ id: '1', parentId: '', name: 'A', role: 'B' });
  });

  it('coerces numeric ids and keeps optional fields', () => {
    const result = normalizeMember({ id: 5 as unknown as string, name: 'X', role: 'Y', imageUrl: 'https://x/y.png', details: 'line' });
    expect(result).toEqual({ id: '5', parentId: '', name: 'X', role: 'Y', imageUrl: 'https://x/y.png', details: 'line' });
  });
});
