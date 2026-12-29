import { describe, expect, it, vi, beforeEach } from "vitest";
import sharp from "sharp";
import { MAX_ORIGINAL_BYTES, MAX_PHOTO_BYTES, photoSelectionError } from "../src/lib/review-photos";
import { prepareReviewPhotos, saveWithReviewPhotos } from "../src/server/review-photos";

const storage = vi.hoisted(() => ({
  upload: vi.fn(), remove: vi.fn(),
  getPublicUrl: (path: string) => ({ data: { publicUrl: "https://example.test/" + path } }),
}));

vi.mock("@supabase/storage-js", () => ({
  StorageClient: class { from() { return storage; } },
}));

function makeFile(bytes: Uint8Array, mime = "image/jpeg") {
  return new File([new Uint8Array(bytes)], "sample.jpg", { type: mime });
}

describe("review photo attachments", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.test");
    storage.upload.mockReset().mockResolvedValue({ error: null });
    storage.remove.mockReset().mockResolvedValue({ error: null });
  });

  it("checks file type, size and combined count before processing", () => {
    const photo = { size: MAX_ORIGINAL_BYTES, type: "image/png" };
    expect(photoSelectionError([photo], 2)).toBeNull();
    expect(photoSelectionError([photo], 3)).toBeTruthy();
    expect(photoSelectionError([{ ...photo, size: photo.size + 1 }])).toBeTruthy();
    expect(photoSelectionError([{ ...photo, type: "image/svg+xml" }])).toBeTruthy();
  });

  it("rejects bad, mislabeled and oversized uploads on the server", async () => {
    const fake = makeFile(new Uint8Array([0, 1, 2]));
    await expect(prepareReviewPhotos([fake])).rejects.toThrow();
    await expect(prepareReviewPhotos(["https://example.test/file.jpg"])).rejects.toThrow();
    await expect(prepareReviewPhotos([fake, fake, fake, fake])).rejects.toThrow();
    await expect(prepareReviewPhotos([makeFile(new Uint8Array(MAX_PHOTO_BYTES + 1))])).rejects.toThrow();
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#fff" } }).png().toBuffer();
    await expect(prepareReviewPhotos([makeFile(png)])).rejects.toThrow();
  });

  it("writes clean WebP without source metadata", async () => {
    const jpeg = await sharp({ create: { width: 10, height: 20, channels: 3, background: "gold" } })
      .withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const [output] = await prepareReviewPhotos([makeFile(jpeg)]);
    const metadata = await sharp(output).metadata();
    expect(metadata).toMatchObject({ format: "webp", width: 20, height: 10 });
    expect(metadata.exif).toBeUndefined();
  });

  it("supports text-only reviews and saves multiple distinct public URLs", async () => {
    const save = vi.fn(async (urls: string[]) => urls);
    expect(await saveWithReviewPhotos("product", [], save)).toEqual([]);
    expect(storage.upload).not.toHaveBeenCalled();
    const result = await saveWithReviewPhotos("product", [Buffer.from("a"), Buffer.from("b")], save);
    expect(new Set(result).size).toBe(2);
    expect(result[0]).toMatch(/^https:\/\/example.test\/reviews\/product\/.+\.webp$/);
  });

  it("removes successful uploads when another upload or the review write fails", async () => {
    const save = vi.fn(async () => { throw new Error("Database write failed"); });
    storage.upload.mockResolvedValueOnce({ error: new Error("failed") });
    await expect(saveWithReviewPhotos("id", [Buffer.from("a"), Buffer.from("b")], save)).rejects.toThrow();
    expect(save).not.toHaveBeenCalled();
    expect(storage.remove.mock.calls[0]?.[0]).toHaveLength(1);
    await expect(saveWithReviewPhotos("id", [Buffer.from("c")], save)).rejects.toThrow();
    expect(storage.remove).toHaveBeenCalledTimes(2);
  });
});
