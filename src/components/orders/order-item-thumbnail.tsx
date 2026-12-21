"use client";

import { useState } from "react";
import { Package } from "lucide-react";

type OrderItemThumbnailProps = {
  src?: string | null;
  alt: string;
  size?: "sm" | "md";
};

export function OrderItemThumbnail({ src, alt, size = "md" }: OrderItemThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const dims = size === "sm" ? "h-16 w-16" : "h-20 w-20 sm:h-24 sm:w-24";

  if (!src || failed) {
    return (
      <div
        className={`${dims} shrink-0 rounded-xl border border-line bg-navy-50/70 flex items-center justify-center text-navy-300`}
        aria-label={alt}
      >
        <Package className="h-6 w-6" />
      </div>
    );
  }

  return (
    <div className={`${dims} shrink-0 overflow-hidden rounded-xl border border-line bg-white p-1.5 flex items-center justify-center`}>
      <img
        src={src}
        alt={alt}
        className="h-full w-full object-contain"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
