import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import type { ConnectionConfig } from '../api/types';
import { api, errorMessage } from '../api/client';
import { Modal } from './Modal';

interface RenameKeyDialogProps {
  open: boolean;
  connection: ConnectionConfig;
  keyName: string;
  onClose: () => void;
  onRenamed: (oldName: string, newName: string) => void;
}

export function RenameKeyDialog({ open, connection, keyName, onClose, onRenamed }: RenameKeyDialogProps) {
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNewName(keyName);
    setError(null);
    setBusy(false);
  }, [open, keyName]);

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!newName) {
      setError('New key name is required.');
      return;
    }

    if (newName === keyName) {
      setError('New key name must be different from the current name.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await api.renameKey(connection, keyName, newName);
      onRenamed(keyName, newName);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Rename key"
      description="The value, type, and remaining TTL move with the key."
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-800">Current name</p>
          <p className="field-mono truncate bg-slate-50 text-slate-600" title={keyName}>
            {keyName}
          </p>
        </div>

        <div>
          <label htmlFor="rename-key-name" className="mb-1.5 block text-sm font-medium text-slate-800">
            New name
          </label>
          <input
            id="rename-key-name"
            className="field-mono"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
            disabled={busy}
          />
          <p className="mt-1.5 text-xs text-slate-500">
            The name is checked against existing keys when you confirm.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn-primary min-w-24" disabled={busy}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Rename
          </button>
        </div>
      </form>
    </Modal>
  );
}
