import { useEffect, useMemo, useState } from 'react';
import { Braces, Loader2, RotateCcw, Save } from 'lucide-react';
import type { ConnectionConfig, KeyRead } from '../../api/types';
import { api } from '../../api/client';
import { cn, formatBytes } from '../../lib/format';

interface StringEditorProps {
  connection: ConnectionConfig;
  data: KeyRead;
  run: (action: () => Promise<unknown>, successMessage: string) => Promise<boolean>;
}

export function StringEditor({ connection, data, run }: StringEditorProps) {
  const original = data.stringValue ?? '';
  const [value, setValue] = useState(original);
  const [saving, setSaving] = useState(false);

  // Re-sync whenever the stored value changes (key switch, refresh, save).
  useEffect(() => {
    setValue(original);
  }, [data.key, original]);

  const dirty = value !== original;
  const size = useMemo(() => formatBytes(new TextEncoder().encode(value).length), [value]);
  const formattedJson = useMemo(() => prettyJson(value), [value]);

  async function save() {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await run(() => api.saveString(connection, data.key, value), 'Value saved');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2">
      <textarea
        className="scroll-slim field-mono min-h-[320px] w-full resize-y py-3 leading-6"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault();
            void save();
          }
        }}
        spellCheck={false}
        placeholder="Empty string"
        aria-label="String value"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          <span className="font-mono">{size}</span>
          {' · '}
          {dirty ? 'Unsaved changes — TTL is preserved when you save' : 'Saved · TTL is preserved when you save'}
          <span className="hidden sm:inline"> · Ctrl/⌘ + Enter to save</span>
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="btn-ghost"
            disabled={!formattedJson || saving}
            title={formattedJson ? 'Pretty-print as JSON' : 'Value is not valid JSON'}
            onClick={() => {
              if (formattedJson) setValue(formattedJson);
            }}
          >
            <Braces className="h-3.5 w-3.5" />
            Format JSON
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={!dirty || saving}
            onClick={() => setValue(original)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            className={cn('btn-primary', dirty && 'ring-2 ring-teal-600/20')}
            disabled={!dirty || saving}
            onClick={() => void save()}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

function prettyJson(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return null;
  }
}
