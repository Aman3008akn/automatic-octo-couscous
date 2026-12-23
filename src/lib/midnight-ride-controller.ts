"use client";

export const MIDNIGHT_PLAY_EVENT = "cartygo:midnight-play";
export const MIDNIGHT_ACTIVE_EVENT = "cartygo:midnight-active";
export const FAIRY_TWINKLE_EVENT = "cartygo:fairy-twinkle";

export function setRideActive(active: boolean) {
  document.documentElement.dataset.midnightRide = active ? "active" : "idle";
  window.dispatchEvent(new CustomEvent(MIDNIGHT_ACTIVE_EVENT, { detail: { active } }));
}
