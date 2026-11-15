import { inArray } from 'drizzle-orm';
import { db } from '../db/client';
import { media } from '../db/schema';
import { logger } from '../lib/logger';
import { uploadMediaToR2 } from './remote-upload';

const pending = new Set<string>();
let draining = false;

function drain(): void {
  if (draining) return;
  draining = true;
  void (async () => {
    try {
      for (const id of [...pending]) {
        pending.delete(id);
        try {
          await uploadMediaToR2(id);
        } catch (error) {
          logger.warn({ mediaId: id, err: error }, 'queued media upload failed');
        }
      }
    } finally {
      draining = false;
      if (pending.size > 0) drain();
    }
  })();
}

export function enqueueMediaRemoteUpload(id: string): void {
  pending.add(id);
  drain();
}

export async function resumePendingRemoteUploads(): Promise<void> {
  const rows = await db
    .select({ id: media.id })
    .from(media)
    .where(inArray(media.remoteState, ['pending', 'uploading']));
  for (const row of rows) enqueueMediaRemoteUpload(row.id);
}
