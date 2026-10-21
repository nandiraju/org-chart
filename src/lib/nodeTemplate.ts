import type { Layout, Member } from '../types';
import { avatarFor, escapeHtml, initialsAvatar, renderDetails } from './html';

export const NODE_WIDTH = 300;
export const NODE_HEIGHT = 250;

/** Chevron rotation (degrees, 0 = pointing down) per layout and expanded state. */
const CHEVRON_ROTATION: Record<Layout, { expanded: number; collapsed: number }> = {
  top: { expanded: 180, collapsed: 0 },
  bottom: { expanded: 0, collapsed: 180 },
  left: { expanded: 90, collapsed: -90 },
  right: { expanded: -90, collapsed: 90 },
};

/** Theme-aware expand/collapse pill showing direct-report count and a direction chevron. */
export function renderExpandButton(layout: Layout, expanded: boolean, count: number): string {
  const rotation = CHEVRON_ROTATION[layout][expanded ? 'expanded' : 'collapsed'];
  const label = `${expanded ? 'Collapse' : 'Expand'} ${count} direct report${count === 1 ? '' : 's'}`;
  return `<div class="org-expand-btn" title="${label}" aria-label="${label}" data-expanded="${expanded}">
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="transform: rotate(${rotation}deg)" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    <span>${Number.isFinite(count) ? count : 0}</span>
  </div>`;
}

const PLACEHOLDER_BULLETS = [
  'Drives strategic technical initiatives and system design.',
  'Collaborates with cross-functional product and engineering teams.',
  'Mentors team members and champions engineering best practices.',
  'Designs robust, scalable, and secure system architectures.',
  'Optimizes application workflows and database performance.',
  'Ensures high quality through rigorous code reviews and testing.',
  'Researches and integrates modern tooling and framework patterns.',
  'Facilitates agile sprints and technical scoping sessions.',
  'Monitors application health, telemetry, and infrastructure metrics.',
];

/** Deterministically picks 3–5 placeholder bullets for a member without details. */
export function placeholderBullets(id: string): string[] {
  const nodeId = id || '1';
  let seed = 0;
  for (let i = 0; i < nodeId.length; i++) seed += nodeId.charCodeAt(i);
  const count = 3 + (seed % 3);
  const shuffled = [...PLACEHOLDER_BULLETS];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = (seed + i) % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

const EDIT_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>';
const DELETE_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>';

/**
 * Builds the HTML for one chart node. Every user-controlled value is escaped
 * or sanitised; actions are exposed through `data-action` attributes and handled
 * via event delegation (no inline JS, no window globals).
 */
export function renderNodeContent(member: Member, width: number, height: number, highlighted = false): string {
  const name = member.name || 'Unknown';
  const role = member.role || 'No Role';
  const id = escapeHtml(member.id);

  const details = member.details?.trim()
    ? renderDetails(member.details)
    : `<ul class="node-placeholder-list">${placeholderBullets(member.id)
        .map(b => `<li>${escapeHtml(b)}</li>`)
        .join('')}</ul>`;

  return `
    <div class="org-node${highlighted ? ' org-node--highlighted' : ''}" data-node-id="${id}" style="width: ${width}px; height: ${height}px;">
      <div class="org-node__actions">
        <div class="node-action-btn" role="button" tabindex="0" data-action="edit" data-id="${id}" title="Edit ${escapeHtml(name)}" aria-label="Edit ${escapeHtml(name)}">${EDIT_ICON}</div>
        <div class="node-action-btn node-action-btn--danger" role="button" tabindex="0" data-action="delete" data-id="${id}" title="Delete ${escapeHtml(name)}" aria-label="Delete ${escapeHtml(name)}">${DELETE_ICON}</div>
      </div>
      <img class="org-node__avatar" src="${escapeHtml(avatarFor(member))}" data-fallback="${escapeHtml(initialsAvatar(name))}" alt="" referrerpolicy="no-referrer" draggable="false" />
      <div class="org-node__name" title="${escapeHtml(name)}">${escapeHtml(name)}</div>
      <div class="org-node__role" title="${escapeHtml(role)}">${escapeHtml(role)}</div>
      <div class="org-node__details scrollbar-custom">${details}</div>
    </div>
  `;
}
