import { Loader2 } from 'lucide-react';
import type { RecordingUploadPhase } from '../services/r2Media';

const labels: Record<RecordingUploadPhase, string> = {
  preparing: 'Preparing file…',
  authorizing: 'Checking upload permission…',
  uploading: 'Uploading and waiting for confirmation…',
  verifying: 'Checking uploaded file…',
};

export function TrackUploadStatus({ phase, onCancel }: { phase: RecordingUploadPhase; onCancel: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 rounded-xl border border-sky-200 bg-sky-50 px-2.5 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
      <span role="status" className="flex items-center gap-1.5 py-2">
        <Loader2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 animate-spin" />
        {labels[phase]}
      </span>
      <button type="button" onClick={onCancel} className="min-h-11 font-semibold underline underline-offset-2">
        Cancel upload
      </button>
    </div>
  );
}
