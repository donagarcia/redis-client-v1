import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Modal } from './Modal';

interface DeleteKeyDialogProps {
  open: boolean;
  keyName: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/**
 * Danger guard: deleting a key requires typing its exact name.
 * Works for a single key; a small helper is offered for copy/paste.
 */
export function DeleteKeyDialog({ open, keyName, busy, onClose, onConfirm }: DeleteKeyDialogProps) {
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (open) setTyped('');
  }, [open, keyName]);

  const matches = typed === keyName && keyName.length > 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (matches && !busy) onConfirm();
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Delete key"
      description="This permanently removes the key and its value from Redis. It cannot be undone."
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <p className="font-medium">You are about to delete:</p>
            <p className="mt-1 font-mono text-[13px] break-all whitespace-pre-wrap">{keyName}</p>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="delete-key-confirm">
            Type the key name to confirm
          </label>
          <input
            id="delete-key-confirm"
            className="field-mono"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={keyName.length > 48 ? `${keyName.slice(0, 48)}…` : keyName}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
          />
          <p className="mt-1.5 text-xs text-slate-500">
            {typed.length > 0 && !matches
              ? 'Does not match yet — check for typos, spaces, and casing.'
              : 'The Delete button unlocks only on an exact match.'}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn-danger min-w-24" disabled={!matches || busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Delete key
          </button>
        </div>
      </form>
    </Modal>
  );
}
