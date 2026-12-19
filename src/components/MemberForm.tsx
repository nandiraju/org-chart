import { useId, useRef, useState } from 'react';
import { Edit2, Plus, Upload, UserPlus, X } from 'lucide-react';
import type { Member } from '../types';
import { Dialog } from './Dialog';
import { fileToAvatar } from '../lib/image';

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
  /** Return an error message to keep the dialog open, or nothing on success. */
  onSubmit: (draft: MemberDraft) => string | void;
  onCancel: () => void;
}

const LIMITS = { name: 100, role: 120, imageUrl: 2048, details: 5000 };

/** Add/edit member form, presented as a modal dialog. */
export function MemberForm({ mode, initial, parentOptions, allowRoot, onSubmit, onCancel }: MemberFormProps) {
  const [draft, setDraft] = useState<MemberDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  const isEdit = mode === 'edit';
  const titleId = `${uid}-title`;
  const uploaded = draft.imageUrl.startsWith('data:');
  const [reading, setReading] = useState(false);
  const latestUpload = useRef(0);

  const update = (patch: Partial<MemberDraft>) => {
    setError(null);
    setDraft(d => ({ ...d, ...patch }));
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again
    if (!file) return;
    const ticket = ++latestUpload.current;
    setReading(true);
    setError(null);
    try {
      const imageUrl = await fileToAvatar(file);
      if (ticket === latestUpload.current) update({ imageUrl });
    } catch (err) {
      if (ticket === latestUpload.current) setError((err as Error).message);
    } finally {
      if (ticket === latestUpload.current) setReading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (reading) return;
    if (!draft.name.trim() || !draft.role.trim()) {
      setError('Name and role are required.');
      return;
    }
    const result = onSubmit(draft);
    if (typeof result === 'string') setError(result);
  };

  return (
    <Dialog labelledBy={titleId} onClose={onCancel} className="modal-panel--form" testId={isEdit ? 'edit-member-form' : 'add-member-form'}>
      <div className="modal-header">
        <h2 id={titleId} className="modal-title">
          {isEdit ? <Edit2 size={20} aria-hidden="true" /> : <UserPlus size={20} aria-hidden="true" />}
          {isEdit ? 'Edit Member' : 'Add New Member'}
        </h2>
        <button type="button" className="modal-close" aria-label="Close" onClick={onCancel}>
          <X size={18} />
        </button>
      </div>
      <form onSubmit={handleSubmit} noValidate className="member-form">
        <div className="member-form__row">
          <div className="form-group">
            <label htmlFor={`${uid}-name`}>Full Name</label>
            <input id={`${uid}-name`} data-autofocus type="text" className="form-input" placeholder={isEdit ? undefined : 'John Doe'} value={draft.name} maxLength={LIMITS.name} onChange={e => update({ name: e.target.value })} required />
          </div>
          <div className="form-group">
            <label htmlFor={`${uid}-role`}>Role / Position</label>
            <input id={`${uid}-role`} type="text" className="form-input" placeholder={isEdit ? undefined : 'Software Engineer'} value={draft.role} maxLength={LIMITS.role} onChange={e => update({ role: e.target.value })} required />
          </div>
        </div>
        <div className="form-group">
          <label htmlFor={`${uid}-parent`}>Reports to</label>
          <select id={`${uid}-parent`} className="form-input" value={draft.parentId} onChange={e => update({ parentId: e.target.value })}>
            {allowRoot && <option value="">No Parent (Root)</option>}
            {parentOptions.map(member => (
              <option key={member.id} value={member.id}>
                {member.name} ({member.role})
              </option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor={`${uid}-image`}>Image URL (Optional)</label>
          {/* An uploaded picture is stored as a long data: URL, which is not something to show in a text field. */}
          <input id={`${uid}-image`} type="url" className="form-input" placeholder={uploaded ? 'Using the uploaded image. Type a URL to replace it.' : 'https://example.com/photo.jpg'} value={uploaded ? '' : draft.imageUrl} maxLength={LIMITS.imageUrl} onChange={e => update({ imageUrl: e.target.value })} />
          <div className="photo-row">
            {uploaded && <img src={draft.imageUrl} alt="Uploaded image preview" className="photo-row__preview" />}
            <label className="btn-secondary photo-row__upload">
              <Upload size={16} aria-hidden="true" />
              {reading ? 'Processing...' : 'Upload image'}
              <input type="file" accept="image/*" className="visually-hidden" onChange={upload} />
            </label>
            {uploaded && (
              <button type="button" className="btn-secondary photo-row__remove" onClick={() => update({ imageUrl: '' })}>
                Remove image
              </button>
            )}
          </div>
        </div>
        <div className="form-group">
          <label htmlFor={`${uid}-details`}>Responsibilities &amp; Details (HTML Supported)</label>
          <textarea
            id={`${uid}-details`}
            className="form-input"
            style={{ minHeight: '96px', resize: 'vertical', fontFamily: 'inherit' }}
            placeholder={'• Responsibility 1\n• Responsibility 2'}
            value={draft.details}
            maxLength={LIMITS.details}
            onChange={e => update({ details: e.target.value })}
          />
        </div>
        {error && (
          <div role="alert" className="form-error">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={reading}>
            {isEdit ? (
              'Update Member'
            ) : (
              <>
                <Plus size={18} aria-hidden="true" />
                Add to Chart
              </>
            )}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
