import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeftToLine, ArrowRightToLine, Check, Loader2, Pencil, Plus, X } from 'lucide-react';
import type { ConnectionConfig, KeyRead } from '../../api/types';
import { api } from '../../api/client';
import { ConfirmButton } from '../ConfirmButton';

interface ListEditorProps {
  connection: ConnectionConfig;
  data: KeyRead;
  run: (action: () => Promise<unknown>, successMessage: string) => Promise<boolean>;
}

export function ListEditor({ connection, data, run }: ListEditorProps) {
  const items = data.listItems;
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [newValue, setNewValue] = useState('');

  useEffect(() => {
    setEditingIndex(null);
    setNewValue('');
  }, [data.key]);

  async function saveEdit(index: number) {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await run(
        () => api.setListItem(connection, data.key, index, editValue),
        `Updated item ${index}`,
      );
      if (ok) setEditingIndex(null);
    } finally {
      setBusy(false);
    }
  }

  async function push(direction: 'left' | 'right', event: FormEvent) {
    event.preventDefault();
    if (busy || newValue.length === 0) return;
    setBusy(true);
    try {
      const ok = await run(
        () => api.pushListItem(connection, data.key, direction, newValue),
        `Pushed to ${direction === 'left' ? 'head' : 'tail'}`,
      );
      if (ok) setNewValue('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <th className="w-14 px-3 py-2 text-right">#</th>
              <th className="px-3 py-2">Value</th>
              <th className="w-20 px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const editing = editingIndex === item.index;
              return (
                <tr key={`${item.index}-${item.value}`} className={editing ? 'bg-teal-50/40' : 'hover:bg-slate-50/60'}>
                  <td className="px-3 py-2.5 text-right align-top font-mono text-xs text-slate-400">
                    {item.index}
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
                            void saveEdit(item.index);
                          }
                          if (event.key === 'Escape') setEditingIndex(null);
                        }}
                        autoFocus
                        aria-label={`Value at index ${item.index}`}
                      />
                    ) : (
                      <span className="font-mono text-[13px] break-all whitespace-pre-wrap text-slate-700">
                        {item.value}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                    {editing ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn text-teal-700 hover:bg-teal-50 hover:text-teal-800"
                          aria-label={`Save item ${item.index}`}
                          disabled={busy}
                          onClick={() => void saveEdit(item.index)}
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
                          onClick={() => setEditingIndex(null)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit item ${item.index}`}
                          title="Edit value"
                          onClick={() => {
                            setEditingIndex(item.index);
                            setEditValue(item.value);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <ConfirmButton
                          label={`Delete item ${item.index}`}
                          confirmLabel="Delete"
                          onConfirm={() =>
                            run(
                              () => api.deleteListItem(connection, data.key, item.index),
                              `Deleted item ${item.index}`,
                            )
                          }
                        />
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr>
                <td colSpan={3} className="px-3 py-8 text-center text-sm text-slate-500">
                  This list is empty.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <form onSubmit={(event) => void push('right', event)} className="card flex flex-col gap-2 p-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="list-new-value">
            New item
          </label>
          <input
            id="list-new-value"
            className="field-mono"
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
            placeholder="value to push"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            className="btn-secondary"
            disabled={busy || newValue.length === 0}
            title="LPUSH — add to the head (index 0)"
            onClick={(event) => void push('left', event)}
          >
            <ArrowLeftToLine className="h-3.5 w-3.5" />
            Push head
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={busy || newValue.length === 0}
            title="RPUSH — add to the tail"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightToLine className="h-3.5 w-3.5" />}
            Push tail
          </button>
        </div>
      </form>
      <p className="flex items-center gap-1 text-xs text-slate-500">
        <Plus className="h-3 w-3" />
        Deleting an item shifts the indexes of everything after it.
      </p>
    </div>
  );
}
