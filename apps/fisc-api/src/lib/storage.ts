import crypto from 'node:crypto';
import { Files } from 'files-sdk';
import { neon } from 'files-sdk/neon';

const BUCKET = 'uploads';

let cachedFiles: Files | null = null;

function getFilesClient(): Files {
  if (!cachedFiles) {
    if (
      !process.env.AWS_ACCESS_KEY_ID ||
      !process.env.AWS_SECRET_ACCESS_KEY ||
      !process.env.AWS_ENDPOINT_URL_S3
    ) {
      throw new Error(
        'Neon Object Storage env vars (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_ENDPOINT_URL_S3) are missing. Run `neon deploy`.'
      );
    }
    cachedFiles = new Files({
      adapter: neon({ bucket: BUCKET }),
    });
  }
  return cachedFiles;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function isStorageKey(value: string | null | undefined): boolean {
  if (!value) return false;
  return !value.startsWith('http://') && !value.startsWith('https://') && !value.startsWith('data:');
}

export async function uploadStudentPhoto(
  studentCode: string,
  buffer: Buffer,
  contentType: string
): Promise<{ key: string; url: string }> {
  const files = getFilesClient();
  const ext = MIME_TO_EXT[contentType] ?? 'jpg';
  const key = `students/${studentCode}/${crypto.randomUUID()}.${ext}`;
  await files.upload(key, buffer, { contentType });
  const url = await files.url(key, { expiresIn: 3600 });
  return { key, url };
}

export async function resolvePhotoUrl(photoValue: string | null | undefined): Promise<string> {
  if (!photoValue) return '';
  if (!isStorageKey(photoValue)) return photoValue;
  try {
    const files = getFilesClient();
    return await files.url(photoValue, { expiresIn: 3600 });
  } catch {
    return '';
  }
}

export async function deleteStudentPhoto(photoValue: string | null | undefined): Promise<void> {
  if (!isStorageKey(photoValue) || !photoValue) return;
  try {
    const files = getFilesClient();
    await files.delete(photoValue);
  } catch {
    // Ignore missing object on delete
  }
}

export async function verifyObjectStorageConnection(): Promise<{
  ok: boolean;
  bucket: string;
  objectCount?: number;
  error?: string;
}> {
  try {
    const files = getFilesClient();
    const list = await files.list({ prefix: 'students/' });
    return {
      ok: true,
      bucket: BUCKET,
      objectCount: Array.isArray(list) ? list.length : 0,
    };
  } catch (err) {
    return {
      ok: false,
      bucket: BUCKET,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
