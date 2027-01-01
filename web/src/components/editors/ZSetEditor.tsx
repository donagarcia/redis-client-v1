import { useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2, Pencil, Plus, X } from 'lucide-react';
import type { ConnectionConfig, KeyRead } from '../../api/types';
import { api } from '../../api/client';
import { ConfirmButton } from '../ConfirmButton';

interface ZSetEditorProps {
  connection: ConnectionConfig;
  data: KeyRead;
  run: (action: () => Promise<unknown>, successMessage: string) => Promise<boolean>;
}

export function ZSetEditor({ connection, data, run }: ZSetEditorProps) {
  const entries = data.zsetEntries;
  const [editingMember, setEditingMember] = useState<string | null>(null);
  const [editScore, setEditScore] = useState('');
  const [busy, setBusy] = useState(false);
  const [newMember, setNewMember] = useState('');
  const [newScore, setNewScore] = useState('0');

  useEffect(() => {
    setEditingMember(null);
    setNewMember('');
    setNewScore('0');
  }, [data.key]);

  async function saveScore(member: string) {
    const score = Number(editScore);
    if (busy || editScore.trim() === '' || !Number.isFinite(score)) return;
    setBusy(true);
    try {
      const ok = await run(
        () => api.setZSetEntry(connection, data.key, member, score),
        `Updated score for "${member}"`,
      );
      if (ok) setEditingMember(null);
    } finally {
      setBusy(false);
    }
  }

  async function addEntry(event: FormEvent) {
    event.preventDefault();
    const score = Number(newScore);
    if (busy || newMember.length === 0 || newScore.trim() === '' || !Number.isFinite(score)) return;
    setBusy(true);
    try {
      const ok = await run(
        () => api.setZSetEntry(connection, data.key, newMember, score),
        `Saved member "${newMember}"`,
      );
      if (ok) {
        setNewMember('');
        setNewScore('0');
      }
    } finally {
      setBusy(false);
    }
  }

  const scoreInvalid = editScore.trim() === '' || !Number.isFinite(Number(editScore));
  const newScoreInvalid = newScore.trim() === '' || !Number.isFinite(Number(newScore));

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <th className="w-12 px-3 py-2 text-right">#</th>
              <th className="px-3 py-2">Member</th>
              <th className="w-36 px-3 py-2 text-right">Score</th>
              <th className="w-20 px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((entry, rank) => {
              const editing = editingMember === entry.member;
              return (
                <tr key={entry.member} className={editing ? 'bg-teal-50/40' : 'hover:bg-slate-50/60'}>
                  <td className="px-3 py-2.5 text-right align-top font-mono text-xs text-slate-400">
                    {rank + 1}
                  </td>
                  <td className="px-3 py-2.5 align-top font-mono text-[13px] break-all whitespace-pre-wrap text-slate-700">
                    {entry.member}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top">
                    {editing ? (
                      <input
                        className="field-mono text-right"
                        value={editScore}
                        onChange={(event) => setEditScore(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void saveScore(entry.member);
                          }
                          if (event.key === 'Escape') setEditingMember(null);
                        }}
                        inputMode="decimal"
                        autoFocus
                        aria-label={`Score for ${entry.member}`}
                      />
                    ) : (
                      <span className="font-mono text-[13px] text-slate-700">{entry.score}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                    {editing ? (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn text-teal-700 hover:bg-teal-50 hover:text-teal-800"
                          aria-label={`Save score for ${entry.member}`}
                          disabled={busy || scoreInvalid}
                          onClick={() => void saveScore(entry.member)}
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
                          onClick={() => setEditingMember(null)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edit score for ${entry.member}`}
                          title="Edit score"
                          onClick={() => {
                            setEditingMember(entry.member);
                            setEditScore(String(entry.score));
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <ConfirmButton
                          label={`Remove member ${entry.member}`}
                          confirmLabel="Remove"
                          onConfirm={() =>
                            run(
                              () => api.removeZSetEntry(connection, data.key, entry.member),
                              `Removed member "${entry.member}"`,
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
                <td colSpan={4} className="px-3 py-8 text-center text-sm text-slate-500">
                  This sorted set has no members.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <form onSubmit={addEntry} className="card flex flex-col gap-2 p-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-[2]">
          <label className="label" htmlFor="zset-new-member">
            Member
          </label>
          <input
            id="zset-new-member"
            className="field-mono"
            value={newMember}
            onChange={(event) => setNewMember(event.target.value)}
            placeholder="member"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="w-full sm:w-32">
          <label className="label" htmlFor="zset-new-score">
            Score
          </label>
          <input
            id="zset-new-score"
            className="field-mono"
            value={newScore}
            onChange={(event) => setNewScore(event.target.value)}
            inputMode="decimal"
            autoComplete="off"
          />
        </div>
        <button
          type="submit"
          className="btn-primary shrink-0"
          disabled={busy || newMember.length === 0 || newScoreInvalid}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Set member
        </button>
      </form>
      <p className="text-xs text-slate-500">
        Sorted by score ascending. Setting an existing member overwrites its score.
      </p>
    </div>
  );
}
