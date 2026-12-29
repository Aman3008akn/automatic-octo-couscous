export const MAX_REVIEW_PHOTOS = 3;
export const MAX_ORIGINAL_BYTES = 5 * 1024 * 1024;
// Leave room in a 1 MiB server action for form fields and multipart headers.
export const MAX_PHOTO_BYTES = 280 * 1024;
export const REVIEW_FORMATS = ["image/jpeg", "image/png", "image/webp"];

export function photoSelectionError(files: readonly Pick<File, "size" | "type">[], existing = 0) {
  if (files.length + existing > MAX_REVIEW_PHOTOS) return "You can attach up to 3 photos.";
  if (files.some(file => !REVIEW_FORMATS.includes(file.type))) return "Choose JPG, PNG or WebP photos.";
  if (files.some(file => !file.size || file.size > MAX_ORIGINAL_BYTES)) return "Choose photos up to 5 MB each.";
  return null;
}
