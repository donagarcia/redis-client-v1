import { Info } from 'lucide-react';
import type { KeyRead } from '../../api/types';

interface StreamViewerProps {
  data: KeyRead;
}

export function StreamViewer({ data }: StreamViewerProps) {
  const entries = data.streamEntries;

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-600">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span>
          Streams are read-only in this version. Showing up to {entries.length} newest{' '}
          {entries.length === 1 ? 'entry' : 'entries'}.
        </span>
      </div>

      <div className="space-y-2">
        {entries.map((entry) => (
          <div key={entry.id} className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-3 py-2">
              <span className="font-mono text-xs font-medium text-slate-600">{entry.id}</span>
            </div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {entry.fields.map((field, index) => (
                  <tr key={`${entry.id}-${field.field}-${index}`}>
                    <td className="w-[35%] px-3 py-1.5 align-top font-mono text-[13px] break-all text-teal-800">
                      {field.field}
                    </td>
                    <td className="px-3 py-1.5 align-top font-mono text-[13px] break-all whitespace-pre-wrap text-slate-700">
                      {field.value}
                    </td>
                  </tr>
                ))}
                {entry.fields.length === 0 && (
                  <tr>
                    <td className="px-3 py-2 text-sm text-slate-500">Entry has no fields.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ))}
        {entries.length === 0 && (
          <div className="card px-3 py-8 text-center text-sm text-slate-500">This stream is empty.</div>
        )}
      </div>
    </div>
  );
}
