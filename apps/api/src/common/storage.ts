import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Uploaded files are written to ./uploads by multer first. When Supabase Storage
 * is configured (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY), the file is moved
 * into the storage bucket and its public URL is stored instead of the local path,
 * because hosts like Render wipe the local disk on every restart.
 */
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'uploads';

export const isRemoteStorage = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

const publicPrefix = () => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;

/** Returns the path/URL to save in the database for a freshly uploaded file. */
export async function publishUpload(file: Express.Multer.File, folder: string): Promise<string> {
  const localPath = `/uploads/${folder}/${file.filename}`;
  if (!isRemoteStorage()) return localPath;

  const objectKey = `${folder}/${file.filename}`;
  const body = fs.readFileSync(file.path);
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${objectKey}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SUPABASE_KEY}`,
      apikey: SUPABASE_KEY,
      'Content-Type': file.mimetype || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`Не вдалося зберегти файл у сховищі (${res.status}): ${await res.text()}`);
  }
  try {
    fs.unlinkSync(file.path);
  } catch {}
  return publicPrefix() + objectKey;
}

/** Removes a previously published file, local or remote. Never throws. */
export async function removeUpload(storagePath?: string | null): Promise<void> {
  if (!storagePath) return;
  try {
    if (storagePath.startsWith('/uploads/')) {
      const abs = path.resolve(process.cwd(), 'uploads', storagePath.replace(/^\/uploads\//, ''));
      if (fs.existsSync(abs)) fs.unlinkSync(abs);
      return;
    }
    if (isRemoteStorage() && storagePath.startsWith(publicPrefix())) {
      const objectKey = storagePath.slice(publicPrefix().length);
      await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${SUPABASE_KEY}`,
          apikey: SUPABASE_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ prefixes: [objectKey] }),
      });
    }
  } catch {}
}
