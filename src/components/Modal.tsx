import { useEffect, useId, useRef, useState } from 'react';
import { Dialog } from './Dialog';

export interface ModalConfig {
  type: 'prompt' | 'confirm' | 'alert';
  title: string;
  description: string;
  /** Optional bullet list rendered under the description (e.g. validation issues). */
  details?: string[];
  defaultValue?: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm?: (value: string) => void;
}

interface ModalProps {
  config: ModalConfig;
  onClose: () => void;
}

/** Accessible dialog: focus is moved inside, Escape cancels, Enter confirms prompts. */
export function Modal({ config, onClose }: ModalProps) {
  const [value, setValue] = useState(config.defaultValue ?? '');
  const titleId = useId();
  const descId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // Dialog focuses the [data-autofocus] element; additionally pre-select prompt text.
  useEffect(() => {
    if (config.type === 'prompt') inputRef.current?.select();
  }, [config.type]);

  const promptInvalid = config.type === 'prompt' && !value.trim();

  const confirm = () => {
    if (promptInvalid) return;
    // Close first so onConfirm may open a follow-up modal without being overwritten.
    onClose();
    config.onConfirm?.(value.trim());
  };

  const confirmLabel = config.confirmLabel ?? (config.type === 'prompt' ? 'Confirm' : 'OK');

  return (
    <Dialog labelledBy={titleId} describedBy={descId} role={config.type === 'alert' ? 'alertdialog' : 'dialog'} onClose={onClose}>
        <h2 id={titleId} style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}>{config.title}</h2>
        <p id={descId} style={{ color: 'var(--text-secondary)', marginBottom: config.details?.length ? '0.75rem' : '1.5rem', lineHeight: 1.5 }}>
          {config.description}
        </p>
        {config.details && config.details.length > 0 && (
          <ul className="modal-details">
            {config.details.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        )}

        {config.type === 'prompt' && (
          <input
            ref={inputRef}
            data-autofocus
            aria-label={config.title}
            type="text"
            className="form-input"
            value={value}
            maxLength={120}
            onChange={e => setValue(e.target.value)}
            style={{ width: '100%', marginBottom: '1.5rem', boxSizing: 'border-box' }}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                confirm();
              }
            }}
          />
        )}

        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
          {config.type !== 'alert' && (
            <button type="button" className="icon-btn-secondary" style={{ width: 'auto', padding: '0 1.5rem', height: '44px' }} onClick={onClose}>
              Cancel
            </button>
          )}
          <button
            data-autofocus={config.type === 'prompt' ? undefined : true}
            type="button"
            className={`btn-primary${config.danger ? ' btn-danger' : ''}`}
            style={{ height: '44px', padding: '0 1.5rem' }}
            disabled={promptInvalid}
            onClick={confirm}
          >
            {confirmLabel}
          </button>
        </div>
    </Dialog>
  );
}
