"use client";

import { useRef, useState } from "react";
import { Gift, X } from "lucide-react";

export function WelcomeOffer() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [revealed, setRevealed] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-haspopup="dialog"
        aria-label="Welcome gift"
        className="flex h-9 items-center gap-1.5 text-[#b71d2b] hover:text-[#8a1120]"
      >
        <Gift size={21} />
        <span className="hidden xl:inline">Welcome gift</span>
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="welcome-gift-title"
        className="m-auto w-[min(90vw,380px)] rounded-3xl bg-[#fffaf0] p-7 text-center text-[#103e33] shadow-2xl backdrop:bg-[#08291f]/60"
      >
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label="Close welcome gift"
          className="absolute right-4 top-4 rounded-full p-2 hover:bg-black/5"
        >
          <X size={18} />
        </button>
        <Gift className="mx-auto mb-4 mt-2 text-[#b71d2b]" size={42} strokeWidth={1.6} />
        <h2 id="welcome-gift-title" className="font-display text-3xl font-bold">
          A gift for you
        </h2>
        <div aria-live="polite">
          {revealed ? (
            <>
              <p className="mt-2 text-sm font-normal">Your welcome code for 15% off</p>
              <p className="my-6 rounded-xl border border-dashed border-[#b69355] bg-white py-5 font-mono text-2xl font-bold tracking-widest">
                WELCOME15
              </p>
              <button onClick={() => dialog.current?.close()} className="rounded-full bg-[#103e33] px-6 py-3 text-white">
                Continue shopping
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="mt-6 rounded-full bg-[#b71d2b] px-7 py-3 text-sm font-semibold text-white hover:bg-[#991524]"
            >
              Open welcome gift
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
