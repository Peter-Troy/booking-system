import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { saveFile } from "@/lib/storage";

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export type StoredPhoto = { key: string; width: number; height: number };

export class PhotoError extends Error {}

/**
 * Checks an uploaded photo, straightens it, shrinks it to at most 2000px,
 * converts it to WebP (smaller files, faster pages), and stores it.
 */
export async function storePhoto(file: File, folder: "photos" | "branding" = "photos"): Promise<StoredPhoto> {
  if (!(file instanceof File) || file.size === 0) {
    throw new PhotoError("Choose a photo to upload.");
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new PhotoError("That photo is larger than 8 MB. Please choose a smaller one.");
  }
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new PhotoError("Please upload a JPG, PNG, WebP, or AVIF image.");
  }

  const input = Buffer.from(await file.arrayBuffer());
  const output = await sharp(input)
    .rotate()
    .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true })
    .catch(() => {
      throw new PhotoError("That file could not be read as an image.");
    });

  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const key = `${folder}/${now.getUTCFullYear()}/${month}/${randomUUID()}.webp`;
  await saveFile(key, output.data);
  return { key, width: output.info.width, height: output.info.height };
}
