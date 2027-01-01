import { useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2, Pencil, Plus, X } from 'lucide-react';
import type { ConnectionConfig, KeyRead } from '../../api/types';
import { api } from '../../api/client';
import { ConfirmButton } from '../ConfirmButton';

interface HashEditorProps {
  connection: ConnectionConfig;
  data: KeyRead;
  run: (action: () => Promise<unknown>, successMessage: string) => Promise<boolean>;
}

export function HashEditor({ connection, data, run }: HashEditorProps) {
  const entries = data.hashEntries;
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [newField, setNewField] = useState('');
  const [newValue, setNewValue] = useState('');

  // Clear inline editing when switching keys or after the field disappears.
  useEffect(() => {
    setEditingField(null);
    setNewField('');
    setNewValue('');
  }, [data.key]);

  function startEdit(field: string, value: string) {
    setEditingField(field);
    setEditValue(value);
  }

  async function saveEdit(field: string) {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await run(
        () => api.setHashField(connection, data.key, field, editValue),
        `Updated "${field}"`,
      );
      if (ok) setEditingField(null);
    } finally {
      setBusy(false);
    }
  }

  async function addField(event: FormEvent) {
    event.preventDefault();
    if (busy || newField.length === 0) return;
    setBusy(true);
    try {
      const ok = await run(
        () => api.setHashField(connection, data.key, newField, newValue),
        `Saved field "${newField}"`,
      );
      if (ok) {
        setNewField('');
        setNewValue('');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <th className="w-[35%] px-3 py-2">Field</th>
              <th className="px-3 py-2">Value</th>
              <th className="w-20 px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((entry) => {
              const editing = editingField === entry.field;
              return (
                <tr key={entry.field} className={editing ? 'bg-teal-50/40' : 'hover:bg-slate-50/60'}>
                  <td className="px-3 py-2.5 align-top font-mono text-[13px] break-all text-teal-800">
                    {entry.field}
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    {editing ? (
                      <input
                        className="field-mono"
                        value={editValue}
                        onChange={(event) => setEditValue(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void saveEdit(entry.field);
                          }
                          if (event.key === 'Escape') setEditingField(null);
                        }}
                        autoFocus
                        aria-label={`Value for ${entry.field}`}
                      />
                    ) : (
                      <span className="font-mono text-[13px] break-all whitespace-pre-wrap text-slate-700">
                        {entry.value}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                    {editing ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn text-teal-700 hover:bg-teal-50 hover:text-teal-800"
                          aria-label={`Save ${entry.field}`}
                          disabled={busy}
                          onClick={() => void saveEdit(entry.field)}
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label="Cancel edit"
                          onClick={() => setEditingField(null)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit ${entry.field}`}
                          title="Edit value"
                          onClick={() => startEdit(entry.field, entry.value)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <ConfirmButton
                          label={`Delete field ${entry.field}`}
                          confirmLabel="Delete"
                          onConfirm={() =>
                            run(
                              () => api.deleteHashField(connection, data.key, entry.field),
                              `Deleted field "${entry.field}"`,
                            )
                          }
                        />
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {entries.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-8 text-center text-sm text-slate-500">
                  This hash has no fields.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <form onSubmit={addField} className="card flex flex-col gap-2 p-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="hash-new-field">
            Field
          </label>
          <input
            id="hash-new-field"
            className="field-mono"
            value={newField}
            onChange={(event) => setNewField(event.target.value)}
            placeholder="field-name"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="hash-new-value">
            Value
          </label>
          <input
            id="hash-new-value"
            className="field-mono"
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
            placeholder="value"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <button type="submit" className="btn-primary shrink-0" disabled={busy || newField.length === 0}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Set field
        </button>
      </form>
      <p className="text-xs text-slate-500">
        Setting a field that already exists overwrites its value.
      </p>
    </div>
  );
}
