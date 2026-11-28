import "server-only";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

// Local-disk file storage. Later this can be swapped for S3-compatible
// storage (Cloudflare R2 / Backblaze B2) behind the same functions.

const KEY_PATTERN = /^[a-z0-9][a-z0-9/_.-]*$/;

function storageRoot(): string {
  // The folder is chosen when the server starts (UPLOAD_DIR), e.g. a mounted volume
  // on the live server, so the build must not try to bundle it.
  return path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? "./storage/uploads");
}

/** Turns a storage key into a file path, refusing anything outside the storage folder. */
function keyToPath(key: string): string {
  if (!KEY_PATTERN.test(key) || key.includes("..")) {
    throw new Error("Invalid storage key");
  }
  const root = storageRoot();
  const filePath = path.resolve(root, key);
  if (!filePath.startsWith(root + path.sep)) {
    throw new Error("Invalid storage key");
  }
  return filePath;
}

export function isValidStorageKey(key: string): boolean {
  try {
    keyToPath(key);
    return true;
  } catch {
    return false;
  }
}

export async function saveFile(key: string, data: Buffer): Promise<void> {
  const filePath = keyToPath(key);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, data);
}

/** Returns the file, or null if it does not exist. */
export async function readStoredFile(key: string): Promise<Buffer | null> {
  try {
    return await readFile(keyToPath(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function deleteStoredFile(key: string): Promise<void> {
  try {
    await unlink(keyToPath(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

/** Public address of a stored file. */
export function fileUrl(key: string): string {
  return `/api/files/${key}`;
}
