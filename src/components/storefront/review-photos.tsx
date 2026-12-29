"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ChevronLeft, ChevronRight, X } from "lucide-react";
import { MAX_PHOTO_BYTES, MAX_REVIEW_PHOTOS, REVIEW_FORMATS, photoSelectionError } from "@/lib/review-photos";

async function compressPhoto(file: File): Promise<File> {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    for (const [size, quality] of [[1440, .84], [1120, .84], [840, .84], [600, .65], [480, .55]] as const) {
      const ratio = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
      context.fillStyle = "white";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= MAX_PHOTO_BYTES) return new File([blob], "review.jpg", { type: "image/jpeg" });
    }
    throw new Error("Unable to resize");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return <img src={url} alt="Review photo preview" className="h-full w-full rounded-xl border border-line object-cover" />;
}

export function ReviewPhotoPicker({ files, onChange, busy, onBusy, onError }: {
  files: File[];
  onChange: (files: File[]) => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onError: (error: string | null) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  async function select(next: File[]) {
    const error = photoSelectionError(next, files.length);
    onError(error);
    if (!next.length || error) return;
    onBusy(true);
    try {
      const prepared: File[] = [];
      // Decode one at a time to keep memory use low on phones.
      for (const file of next) prepared.push(await compressPhoto(file));
      onChange([...files, ...prepared]);
    } catch {
      onError("Could not open that photo. Try a different JPG, PNG or WebP.");
    } finally {
      onBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <div className="flex justify-between gap-3 text-xs font-semibold text-navy-800">
        <span>Product photos (optional)</span>
        <span>{files.length} / {MAX_REVIEW_PHOTOS}</span>
      </div>
      <p className="mt-1 text-xs text-navy-600">JPG, PNG or WebP · 5 MB each. Photos are public. Keep addresses and faces out of the frame.</p>
      <input ref={picker} type="file" className="hidden" multiple accept={REVIEW_FORMATS.join(",")}
        onChange={e => {
          const selected = Array.from(e.target.files ?? []);
          e.target.value = "";
          void select(selected);
        }} />
      <div className="mt-3 flex flex-wrap gap-3">
        {files.map((file, i) => (
          <div key={i} className="relative h-20 w-20">
            <Preview file={file} />
            <button type="button" aria-label={`Remove photo ${i + 1}`} disabled={busy}
              className="absolute -right-1 -top-1 grid h-7 w-7 place-items-center rounded-full bg-navy-900 text-white shadow-sm"
              onClick={() => { onChange(files.filter((_, index) => index !== i)); onError(null); }}>
              <X size={15} />
            </button>
          </div>
        ))}
        {files.length < MAX_REVIEW_PHOTOS && (
          <button type="button" onClick={() => picker.current?.click()} disabled={busy}
            className="flex h-20 w-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-navy-400 bg-navy-50/50 text-xs font-semibold text-navy-800 hover:border-amber-600">
            <Camera size={21} /> {busy ? "Preparing…" : "Add photos"}
          </button>
        )}
      </div>
    </div>
  );
}

export function ReviewGallery({ urls, name }: { urls: string[]; name: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<number | null>(null);
  const move = (by: number) => setIndex(current => ((current ?? 0) + by + urls.length) % urls.length);
  if (!urls.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pt-2">
      {urls.map((url, i) => (
        <button key={url} type="button" className="overflow-hidden rounded-xl border border-line hover:border-amber-600"
          aria-label={`View photo ${i + 1} from ${name}`} onClick={() => { setIndex(i); dialog.current?.showModal(); }}>
          <img src={url} loading="lazy" alt="" className="h-16 w-16 object-cover sm:h-24 sm:w-24" />
        </button>
      ))}
      <dialog ref={dialog} aria-label="Customer photos" onClose={() => setIndex(null)}
        onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}
        onKeyDown={e => { if (e.key === "ArrowRight") move(1); if (e.key === "ArrowLeft") move(-1); }}
        className="m-auto w-[min(92vw,760px)] overflow-hidden rounded-2xl bg-navy-950 text-white shadow-lg backdrop:bg-black/75">
        <div className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
          <span className="truncate">{name} · {(index ?? 0) + 1} / {urls.length}</span>
          <button type="button" aria-label="Close photos" className="rounded-full p-2" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        {index !== null && <img src={urls[index]} className="max-h-[72dvh] w-full object-contain" alt={`Product photo ${index + 1} from ${name}`} />}
        {urls.length > 1 && (
          <div className="flex justify-center gap-8 py-2">
            <button type="button" aria-label="Previous photo" onClick={() => move(-1)} className="rounded-full bg-white/10 p-2"><ChevronLeft /></button>
            <button type="button" aria-label="Next photo" onClick={() => move(1)} className="rounded-full bg-white/10 p-2"><ChevronRight /></button>
          </div>
        )}
      </dialog>
    </div>
  );
}
