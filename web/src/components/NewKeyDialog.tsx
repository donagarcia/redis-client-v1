import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import type { ConnectionConfig, CreateKeyInput, KeyType } from '../api/types';
import { api, errorMessage } from '../api/client';
import { Modal } from './Modal';
import { cn } from '../lib/format';

interface NewKeyDialogProps {
  open: boolean;
  connection: ConnectionConfig;
  onClose: () => void;
  onCreated: (input: CreateKeyInput) => void;
}

const TYPE_OPTIONS: Array<{ value: KeyType; label: string; hint: string }> = [
  { value: 'string', label: 'String', hint: 'A single text value.' },
  { value: 'hash', label: 'Hash', hint: 'A map of field → value pairs.' },
  { value: 'list', label: 'List', hint: 'An ordered list, seeded with one item.' },
  { value: 'set', label: 'Set', hint: 'An unordered collection of unique members.' },
  { value: 'zset', label: 'Sorted set', hint: 'Members ranked by a numeric score.' },
  { value: 'stream', label: 'Stream', hint: 'An append-only log, seeded with one entry.' },
];

const TTL_PRESETS: Array<{ label: string; seconds: number }> = [
  { label: '5m', seconds: 300 },
  { label: '1h', seconds: 3600 },
  { label: '1d', seconds: 86400 },
  { label: '7d', seconds: 604800 },
];

export function NewKeyDialog({ open, connection, onClose, onCreated }: NewKeyDialogProps) {
  const [key, setKey] = useState('');
  const [type, setType] = useState<KeyType>('string');
  const [value, setValue] = useState('');
  const [field, setField] = useState('');
  const [score, setScore] = useState('0');
  const [ttl, setTtl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKey('');
    setType('string');
    setValue('');
    setField('');
    setScore('0');
    setTtl('');
    setError(null);
    setBusy(false);
  }, [open]);

  const hint = TYPE_OPTIONS.find((option) => option.value === type)?.hint ?? '';

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!key.trim()) {
      setError('Key is required.');
      return;
    }

    const input: CreateKeyInput = {
      key,
      type,
      value: type === 'zset' ? null : value,
      field: type === 'hash' || type === 'stream' ? field : null,
      score: type === 'zset' ? Number(score) : 0,
      ttlSeconds: null,
    };

    if (type === 'hash' && !field) {
      setError('Hash field is required.');
      return;
    }

    if (type === 'stream' && !field) {
      setError('Stream field is required.');
      return;
    }

    if ((type === 'set' || type === 'zset') && value === '') {
      setError(`${type === 'set' ? 'Set member' : 'Sorted set member'} is required.`);
      return;
    }

    if (type === 'zset' && (score.trim() === '' || !Number.isFinite(Number(score)))) {
      setError('Score must be a finite number.');
      return;
    }

    if (ttl.trim() !== '') {
      const seconds = Number(ttl);
      if (!Number.isInteger(seconds) || seconds <= 0) {
        setError('TTL must be a positive whole number of seconds.');
        return;
      }
      input.ttlSeconds = seconds;
    }

    setBusy(true);
    setError(null);
    try {
      await api.createKey(connection, input);
      onCreated(input);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const fieldLabel =
    type === 'hash' ? 'Field' : type === 'stream' ? 'Entry field' : 'Member';
  const valueLabel = type === 'hash' || type === 'stream' ? 'Value' : 'Value';

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="New key"
      description="Adds a key only if its name is not already in this database."
      size="md"
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="new-key-name" className="mb-1.5 block text-sm font-medium text-slate-800">
            Key
          </label>
          <input
            id="new-key-name"
            className="field-mono"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder="user:42"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            autoFocus
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="new-key-type" className="mb-1.5 block text-sm font-medium text-slate-800">
              Type
            </label>
            <select
              id="new-key-type"
              className="field"
              value={type}
              onChange={(event) => {
                setType(event.target.value as KeyType);
                setError(null);
              }}
              disabled={busy}
            >
              {TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">{hint}</p>
          </div>

          <div>
            <label htmlFor="new-key-ttl" className="mb-1.5 block text-sm font-medium text-slate-800">
              TTL <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="new-key-ttl"
              className="field-mono"
              value={ttl}
              onChange={(event) => setTtl(event.target.value)}
              placeholder="No expiry"
              inputMode="numeric"
              disabled={busy}
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {TTL_PRESETS.map((preset) => (
                <button
                  key={preset.seconds}
                  type="button"
                  className={cn('btn-secondary px-2 py-0.5 text-xs', busy && 'opacity-50')}
                  onClick={() => setTtl(String(preset.seconds))}
                  disabled={busy}
                >
                  {preset.label}
                </button>
              ))}
              {ttl !== '' && (
                <button
                  type="button"
                  className="btn-ghost px-2 py-0.5 text-xs"
                  onClick={() => setTtl('')}
                  disabled={busy}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {(type === 'hash' || type === 'stream') && (
          <div>
            <label htmlFor="new-key-field" className="mb-1.5 block text-sm font-medium text-slate-800">
              {fieldLabel}
            </label>
            <input
              id="new-key-field"
              className="field-mono"
              value={field}
              onChange={(event) => setField(event.target.value)}
              placeholder={type === 'hash' ? 'name' : 'event'}
              autoComplete="off"
              disabled={busy}
            />
          </div>
        )}

        {type === 'zset' && (
          <div>
            <label htmlFor="new-key-score" className="mb-1.5 block text-sm font-medium text-slate-800">
              Score
            </label>
            <input
              id="new-key-score"
              className="field-mono"
              value={score}
              onChange={(event) => setScore(event.target.value)}
              inputMode="decimal"
              disabled={busy}
            />
          </div>
        )}

        {type === 'set' || type === 'zset' ? (
          <div>
            <label htmlFor="new-key-value" className="mb-1.5 block text-sm font-medium text-slate-800">
              {fieldLabel}
            </label>
            <input
              id="new-key-value"
              className="field-mono"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={type === 'zset' ? 'alice' : 'alpha'}
              autoComplete="off"
              disabled={busy}
            />
          </div>
        ) : (
          <div>
            <label htmlFor="new-key-value" className="mb-1.5 block text-sm font-medium text-slate-800">
              {valueLabel}
            </label>
            <textarea
              id="new-key-value"
              className="field-mono min-h-24 resize-y"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={type === 'list' ? 'First item' : 'Value'}
              rows={4}
              disabled={busy}
            />
          </div>
        )}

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
            Create key
          </button>
        </div>
      </form>
    </Modal>
  );
}
