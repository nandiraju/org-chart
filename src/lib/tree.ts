import type { Member } from '../types';

/** Generates a collision-resistant id. Falls back when crypto.randomUUID is unavailable (non-secure contexts). */
export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

/** Returns the ids of every descendant of `id` (excluding `id` itself). Cycle-safe. */
export function getDescendantIds(data: Member[], id: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const m of data) {
    if (!m.parentId) continue;
    const list = childrenByParent.get(m.parentId) ?? [];
    list.push(m.id);
    childrenByParent.set(m.parentId, list);
  }
  const result = new Set<string>();
  const stack = [...(childrenByParent.get(id) ?? [])];
  while (stack.length) {
    const current = stack.pop()!;
    if (result.has(current) || current === id) continue;
    result.add(current);
    stack.push(...(childrenByParent.get(current) ?? []));
  }
  return result;
}

/** Removes a member and its whole subtree. Returns the new data and the removed ids. */
export function removeMemberCascade(data: Member[], id: string): { data: Member[]; removed: Set<string> } {
  const removed = getDescendantIds(data, id);
  removed.add(id);
  return { data: data.filter(m => !removed.has(m.id)), removed };
}

/** Members that `memberId` may legally report to (not itself, not one of its descendants). */
export function getValidParentOptions(data: Member[], memberId: string): Member[] {
  const blocked = getDescendantIds(data, memberId);
  blocked.add(memberId);
  return data.filter(m => !blocked.has(m.id));
}

export function getRoots(data: Member[]): Member[] {
  return data.filter(m => !m.parentId);
}

/** Ancestor chain from the member's parent up to the root (cycle-safe). */
export function getAncestorIds(data: Member[], id: string): string[] {
  const byId = new Map(data.map(m => [m.id, m]));
  const chain: string[] = [];
  const seen = new Set<string>([id]);
  let current = byId.get(id);
  while (current?.parentId && !seen.has(current.parentId)) {
    chain.push(current.parentId);
    seen.add(current.parentId);
    current = byId.get(current.parentId);
  }
  return chain;
}

export interface HierarchyIssue {
  type: 'empty-id' | 'duplicate-id' | 'missing-parent' | 'self-parent' | 'cycle' | 'multiple-roots' | 'no-root';
  message: string;
  ids: string[];
}

/**
 * Validates that the flat member list forms exactly one tree, which is what
 * d3-org-chart (via d3.stratify) requires. Any issue here would make the chart throw.
 */
export function validateHierarchy(data: Member[]): HierarchyIssue[] {
  const issues: HierarchyIssue[] = [];
  if (data.length === 0) return issues;

  const ids = new Set<string>();
  const duplicates = new Set<string>();
  for (const m of data) {
    if (!m.id) {
      issues.push({ type: 'empty-id', message: `"${m.name || 'Unnamed'}" has no id.`, ids: [] });
      continue;
    }
    if (ids.has(m.id)) duplicates.add(m.id);
    ids.add(m.id);
  }
  if (duplicates.size) {
    issues.push({ type: 'duplicate-id', message: `Duplicate ids: ${[...duplicates].join(', ')}.`, ids: [...duplicates] });
  }

  for (const m of data) {
    if (!m.parentId) continue;
    if (m.parentId === m.id) {
      issues.push({ type: 'self-parent', message: `"${m.name}" reports to themselves.`, ids: [m.id] });
    } else if (!ids.has(m.parentId)) {
      issues.push({ type: 'missing-parent', message: `"${m.name}" reports to unknown id "${m.parentId}".`, ids: [m.id] });
    }
  }

  const roots = getRoots(data);
  if (roots.length === 0) {
    issues.push({ type: 'no-root', message: 'No top-level member (every member has a manager).', ids: [] });
  } else if (roots.length > 1) {
    issues.push({
      type: 'multiple-roots',
      message: `A chart must have exactly one top-level member, found ${roots.length}: ${roots.map(r => r.name).join(', ')}.`,
      ids: roots.map(r => r.id),
    });
  }

  // Cycle detection: walk up from each node.
  const byId = new Map(data.map(m => [m.id, m]));
  const inCycle = new Set<string>();
  for (const m of data) {
    const path = new Set<string>();
    let current: Member | undefined = m;
    while (current && current.parentId && !inCycle.has(current.id)) {
      if (path.has(current.id)) {
        inCycle.add(current.id);
        break;
      }
      path.add(current.id);
      current = byId.get(current.parentId);
    }
  }
  const cycleIds = [...inCycle].filter(id => byId.get(id)?.parentId !== id);
  if (cycleIds.length) {
    issues.push({ type: 'cycle', message: 'The reporting structure contains a loop.', ids: cycleIds });
  }

  return issues;
}

/** Strips d3-org-chart's internal `_*` bookkeeping fields and normalizes a member. */
export function normalizeMember(raw: Partial<Member> & Record<string, unknown>): Member {
  const member: Member = {
    id: String(raw.id ?? '').trim(),
    parentId: String(raw.parentId ?? '').trim(),
    name: String(raw.name ?? '').trim(),
    role: String(raw.role ?? '').trim(),
  };
  if (typeof raw.imageUrl === 'string' && raw.imageUrl.trim()) member.imageUrl = raw.imageUrl.trim();
  if (typeof raw.details === 'string' && raw.details.trim()) member.details = raw.details;
  return member;
}
