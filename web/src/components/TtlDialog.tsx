import { useEffect, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from './Modal';
import { cn, formatDuration } from '../lib/format';

type TtlMode = 'none' | 'relative' | 'persist';

interface TtlDialogProps {
  open: boolean;
  keyName: string;
  /** Current PTTL at the time the dialog opened; -1 means no expiry. */
  currentPttlMs: number;
  busy: boolean;
  onClose: () => void;
  onApply: (ttlSeconds: number | null) => void;
}

const PRESETS: Array<{ label: string; seconds: number }> = [
  { label: '1 minute', seconds: 60 },
  { label: '5 minutes', seconds: 300 },
  { label: '1 hour', seconds: 3600 },
  { label: '1 day', seconds: 86400 },
  { label: '7 days', seconds: 604800 },
];

export function TtlDialog({ open, keyName, currentPttlMs, busy, onClose, onApply }: TtlDialogProps) {
  const [mode, setMode] = useState<TtlMode>('relative');
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState<'seconds' | 'minutes' | 'hours' | 'days'>('hours');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(currentPttlMs < 0 ? 'relative' : 'relative');
    setAmount(currentPttlMs >= 1000 ? String(Math.max(1, Math.round(currentPttlMs / 1000 / 60))) : '1');
    setUnit(currentPttlMs >= 60_000 ? 'minutes' : 'seconds');
    setLocalError(null);
  }, [open, currentPttlMs]);

  const multiplier = { seconds: 1, minutes: 60, hours: 3600, days: 86400 }[unit];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (mode === 'persist') {
      onApply(null);
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setLocalError('Enter a duration greater than zero.');
      return;
    }
    const seconds = Math.round(value * multiplier);
    if (seconds < 1) {
      setLocalError('The expiration must be at least 1 second.');
      return;
    }
    if (seconds > 2_147_483_647) {
      setLocalError('That duration is too large. Use at most about 68 years.');
      return;
    }
    setLocalError(null);
    onApply(seconds);
  }

  function pickPreset(seconds: number) {
    setMode('relative');
    if (seconds % 86400 === 0) {
      setUnit('days');
      setAmount(String(seconds / 86400));
    } else if (seconds % 3600 === 0) {
      setUnit('hours');
      setAmount(String(seconds / 3600));
    } else if (seconds % 60 === 0) {
      setUnit('minutes');
      setAmount(String(seconds / 60));
    } else {
      setUnit('seconds');
      setAmount(String(seconds));
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Edit expiration"
      description={`Set or remove the TTL for "${keyName.length > 60 ? `${keyName.slice(0, 60)}…` : keyName}".`}
      size="sm"
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Current TTL:{' '}
          <span className="font-mono font-medium text-slate-800">
            {currentPttlMs < 0 ? 'no expiry' : formatDuration(currentPttlMs)}
          </span>
        </p>

        <div className="space-y-2">
          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-sm has-checked:border-teal-600 has-checked:bg-teal-50/40">
            <input
              type="radio"
              name="ttl-mode"
              className="mt-0.5 h-4 w-4 accent-teal-700"
              checked={mode === 'relative'}
              onChange={() => setMode('relative')}
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-slate-900">Expire after</span>
              <span className="mt-2 flex gap-2">
                <input
                  className="field-mono w-24"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  onFocus={() => setMode('relative')}
                  inputMode="decimal"
                  aria-label="TTL amount"
                  disabled={mode !== 'relative'}
                />
                <select
                  className="field"
                  value={unit}
                  onChange={(event) => setUnit(event.target.value as typeof unit)}
                  aria-label="TTL unit"
                  disabled={mode !== 'relative'}
                >
                  <option value="seconds">seconds</option>
                  <option value="minutes">minutes</option>
                  <option value="hours">hours</option>
                  <option value="days">days</option>
                </select>
              </span>
              <span className="mt-2 flex flex-wrap gap-1.5">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.seconds}
                    type="button"
                    className={cn('btn-secondary px-2 py-0.5 text-xs', mode !== 'relative' && 'opacity-50')}
                    onClick={() => pickPreset(preset.seconds)}
                  >
                    {preset.label}
                  </button>
                ))}
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 p-3 text-sm has-checked:border-teal-600 has-checked:bg-teal-50/40">
            <input
              type="radio"
              name="ttl-mode"
              className="mt-0.5 h-4 w-4 accent-teal-700"
              checked={mode === 'persist'}
              onChange={() => setMode('persist')}
            />
            <span>
              <span className="block font-medium text-slate-900">No expiration</span>
              <span className="text-xs text-slate-500">
                Removes the TTL; the key stays until deleted (Redis PERSIST).
              </span>
            </span>
          </label>
        </div>

        {localError && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {localError}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary min-w-24"
            disabled={busy || (mode === 'persist' && currentPttlMs < 0)}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save TTL
          </button>
        </div>
      </form>
    </Modal>
  );
}
