import { randomUUID } from "node:crypto";
import { StorageClient } from "@supabase/storage-js";
import sharp from "sharp";
import { MAX_PHOTO_BYTES, MAX_REVIEW_PHOTOS } from "../lib/review-photos";

export async function prepareReviewPhotos(files: FormDataEntryValue[]) {
  if (files.length > MAX_REVIEW_PHOTOS) throw new Error("Too many photos");
  return Promise.all(files.map(async file => {
    if (typeof file === "string" || !file.size || file.size > MAX_PHOTO_BYTES || file.type !== "image/jpeg") {
      throw new Error("Invalid review photo");
    }
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 1600 * 1600 });
    const metadata = await image.metadata();
    if (metadata.format !== "jpeg" || !metadata.width || !metadata.height || metadata.width > 1600 || metadata.height > 1600) {
      throw new Error("Invalid review photo");
    }
    // Re-encode to remove EXIF, including location tags, before public storage.
    return image.rotate().webp({ quality: 82 }).toBuffer();
  }));
}

export async function saveWithReviewPhotos<T>(
  productId: string,
  images: Buffer[],
  save: (urls: string[]) => Promise<T>,
): Promise<T> {
  if (!images.length) return save([]);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) throw new Error("Review storage is unavailable");
  const bucket = new StorageClient(`${url}/storage/v1`, {
    apikey: key, Authorization: `Bearer ${key}`,
  }).from("product-images");

  const stored: string[] = [];
  try {
    const uploads = await Promise.allSettled(images.map(async image => {
      const path = `reviews/${productId}/${randomUUID()}.webp`;
      const { error } = await bucket.upload(path, image, { contentType: "image/webp", cacheControl: "31536000" });
      if (error) throw error;
      stored.push(path);
      return bucket.getPublicUrl(path).data.publicUrl;
    }));
    const urls = uploads.map(result => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
    return await save(urls);
  } catch (error) {
    if (stored.length) {
      const cleanup = await bucket.remove(stored);
      if (cleanup.error) console.warn("Review photo cleanup failed", cleanup.error.message);
    }
    throw error;
  }
}
