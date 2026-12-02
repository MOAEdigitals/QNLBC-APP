import { useEffect, useRef, useState } from 'react';
import { uploadMediaToCloudStorage } from '../services/cloudMediaStorage';
import type { RecordingUploadPhase } from '../services/r2Media';

export function useTrackUpload() {
  const activeUpload = useRef<AbortController | null>(null);
  const [uploadPhase, setUploadPhase] = useState<RecordingUploadPhase | null>(null);

  useEffect(() => () => {
    const upload = activeUpload.current;
    activeUpload.current = null;
    upload?.abort();
  }, []);

  async function uploadFile(file: File, id: string) {
    if (activeUpload.current) return null;
    const upload = new AbortController();
    activeUpload.current = upload;
    setUploadPhase('preparing');
    const canceled = new Promise<null>(resolve => {
      upload.signal.addEventListener('abort', () => resolve(null), { once: true });
    });

    try {
      const result = await Promise.race([
        canceled,
        uploadMediaToCloudStorage(file, id, file.name, {
          signal: upload.signal,
          onPhase: phase => {
            if (!upload.signal.aborted) setUploadPhase(phase);
          },
        }),
      ]);
      return upload.signal.aborted ? null : result;
    } catch (error) {
      if (upload.signal.aborted) return null;
      throw error;
    } finally {
      if (activeUpload.current === upload) {
        activeUpload.current = null;
        setUploadPhase(null);
      }
      upload.abort();
    }
  }

  return { uploadPhase, uploadFile, cancelUpload: () => activeUpload.current?.abort() };
}
