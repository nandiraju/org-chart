import { useId, useState } from 'react';
import { Edit2, Plus, UserPlus, X } from 'lucide-react';
import type { Member } from '../types';

export interface MemberDraft {
  name: string;
  role: string;
  imageUrl: string;
  details: string;
  parentId: string;
}

interface MemberFormProps {
  mode: 'add' | 'edit';
  initial: MemberDraft;
  /** Members that can be chosen as manager. */
  parentOptions: Member[];
  /** Whether "No Parent (Root)" is a legal choice. */
  allowRoot: boolean;
  /** Controlled parent id for add-mode (so clicking a chart node can select it). */
  parentId?: string;
  onParentChange?: (id: string) => void;
  onSubmit: (draft: MemberDraft) => string | void;
  onCancel?: () => void;
}

const LIMITS = { name: 100, role: 120, imageUrl: 2048, details: 5000 };

export function MemberForm({ mode, initial, parentOptions, allowRoot, parentId, onParentChange, onSubmit, onCancel }: MemberFormProps) {
  const [draft, setDraft] = useState<MemberDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  const isEdit = mode === 'edit';
  const currentParent = parentId ?? draft.parentId;

  const update = (patch: Partial<MemberDraft>) => {
    setError(null);
    setDraft(d => ({ ...d, ...patch }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const submitted = { ...draft, parentId: currentParent };
    if (!submitted.name.trim() || !submitted.role.trim()) {
      setError('Name and role are required.');
      return;
    }
    const result = onSubmit(submitted);
    if (typeof result === 'string') {
      setError(result);
      return;
    }
    if (!isEdit) setDraft({ name: '', role: '', imageUrl: '', details: '', parentId: currentParent });
  };

  return (
    <div
      className="form-container animate-fade-in"
      data-testid={isEdit ? 'edit-member-form' : 'add-member-form'}
      style={{
        backgroundColor: isEdit ? 'var(--card-header-bg)' : 'var(--bg-secondary)',
        padding: '1.5rem',
        borderRadius: '12px',
        border: `1px solid ${isEdit ? 'var(--accent)' : 'var(--border)'}`,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {isEdit ? <Edit2 size={18} /> : <UserPlus size={18} />}
          {isEdit ? 'Edit Member' : 'Add New Member'}
        </h3>
        {isEdit && onCancel && (
          <button type="button" aria-label="Cancel editing" onClick={onCancel} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        )}
      </div>
      <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div className="form-group">
          <label htmlFor={`${uid}-name`}>Full Name</label>
          <input id={`${uid}-name`} type="text" className="form-input" placeholder={isEdit ? undefined : 'John Doe'} value={draft.name} maxLength={LIMITS.name} onChange={e => update({ name: e.target.value })} required />
        </div>
        <div className="form-group">
          <label htmlFor={`${uid}-role`}>Role / Position</label>
          <input id={`${uid}-role`} type="text" className="form-input" placeholder={isEdit ? undefined : 'Software Engineer'} value={draft.role} maxLength={LIMITS.role} onChange={e => update({ role: e.target.value })} required />
        </div>
        <div className="form-group">
          <label htmlFor={`${uid}-image`}>Image URL (Optional)</label>
          <input id={`${uid}-image`} type="url" className="form-input" placeholder="https://example.com/photo.jpg" value={draft.imageUrl} maxLength={LIMITS.imageUrl} onChange={e => update({ imageUrl: e.target.value })} />
        </div>
        <div className="form-group">
          <label htmlFor={`${uid}-details`}>Responsibilities &amp; Details (HTML Supported)</label>
          <textarea
            id={`${uid}-details`}
            className="form-input"
            style={{ minHeight: '80px', resize: 'vertical', fontFamily: 'inherit' }}
            placeholder={'• Responsibility 1\n• Responsibility 2'}
            value={draft.details}
            maxLength={LIMITS.details}
            onChange={e => update({ details: e.target.value })}
          />
        </div>
        <div className="form-group">
          <label htmlFor={`${uid}-parent`}>Reports to</label>
          <select
            id={`${uid}-parent`}
            className="form-input"
            value={currentParent}
            onChange={e => (onParentChange ? onParentChange(e.target.value) : update({ parentId: e.target.value }))}
          >
            {allowRoot && <option value="">No Parent (Root)</option>}
            {parentOptions.map(member => (
              <option key={member.id} value={member.id}>
                {member.name} ({member.role})
              </option>
            ))}
          </select>
        </div>
        {error && (
          <div role="alert" className="form-error">
            {error}
          </div>
        )}
        <button type="submit" className="btn-primary" style={{ marginTop: '0.5rem' }}>
          {isEdit ? (
            'Update Member'
          ) : (
            <>
              <Plus size={18} />
              Add to Chart
            </>
          )}
        </button>
      </form>
    </div>
  );
}
