import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Plus } from 'lucide-react';
import type { ConnectionConfig, KeyRead } from '../../api/types';
import { api } from '../../api/client';
import { ConfirmButton } from '../ConfirmButton';

interface SetEditorProps {
  connection: ConnectionConfig;
  data: KeyRead;
  run: (action: () => Promise<unknown>, successMessage: string) => Promise<boolean>;
}

export function SetEditor({ connection, data, run }: SetEditorProps) {
  const members = data.setMembers;
  const [newMember, setNewMember] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNewMember('');
  }, [data.key]);

  async function addMember(event: FormEvent) {
    event.preventDefault();
    if (busy || newMember.length === 0) return;
    setBusy(true);
    try {
      const ok = await run(
        () => api.addSetMember(connection, data.key, newMember),
        `Added member "${newMember}"`,
      );
      if (ok) setNewMember('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden">
        <ul className="divide-y divide-slate-100">
          {members.map((member) => (
            <li key={member} className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50/60">
              <span className="min-w-0 flex-1 font-mono text-[13px] break-all whitespace-pre-wrap text-slate-700">
                {member}
              </span>
              <ConfirmButton
                label={`Remove member ${member}`}
                confirmLabel="Remove"
                onConfirm={() =>
                  run(
                    () => api.removeSetMember(connection, data.key, member),
                    `Removed member "${member}"`,
                  )
                }
              />
            </li>
          ))}
          {members.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-slate-500">This set has no members.</li>
          )}
        </ul>
      </div>

      <form onSubmit={addMember} className="card flex flex-col gap-2 p-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label className="label" htmlFor="set-new-member">
            New member
          </label>
          <input
            id="set-new-member"
            className="field-mono"
            value={newMember}
            onChange={(event) => setNewMember(event.target.value)}
            placeholder="member"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <button type="submit" className="btn-primary shrink-0" disabled={busy || newMember.length === 0}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          Add member
        </button>
      </form>
      <p className="text-xs text-slate-500">Members are unique; adding an existing member changes nothing.</p>
    </div>
  );
}
