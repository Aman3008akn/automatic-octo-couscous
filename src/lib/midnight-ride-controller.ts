"use client";

import { MIDNIGHT_RIDE_MAX_AUTO, MIDNIGHT_RIDE_SESSION_KEY } from "./seasonal-theme";

export const MIDNIGHT_PLAY_EVENT = "cartygo:midnight-play";
export const MIDNIGHT_ACTIVE_EVENT = "cartygo:midnight-active";
export const MIDNIGHT_PREEMPT_EVENT = "cartygo:midnight-preempt";
export const FAIRY_TWINKLE_EVENT = "cartygo:fairy-twinkle";

const BLOCKED_ROUTES = ["/login", "/signup", "/checkout", "/cart", "/admin", "/reseller"];

/** Singleton coordinator preventing duplicate timers across route changes and enforcing max 2 auto runs/session. */
class MidnightRideController {
  private activeOwnerId: string | null = null;
  private lastAutoFinishedAt = 0;
  private activeCooldownMs = 78000; // 70-100s active browsing before 2nd auto ride

  public getAutoCount(): number {
    if (typeof window === "undefined") return 0;
    try {
      return Number(sessionStorage.getItem(MIDNIGHT_RIDE_SESSION_KEY) || "0") || 0;
    } catch {
      return 0;
    }
  }

  public recordAutoRun() {
    if (typeof window === "undefined") return;
    try {
      const next = this.getAutoCount() + 1;
      sessionStorage.setItem(MIDNIGHT_RIDE_SESSION_KEY, String(next));
      this.activeCooldownMs = 70000 + Math.floor(Math.random() * 30000);
    } catch {
      // Ignore storage errors in private browsing
    }
  }

  public markFinished(ownerId: string, wasAuto: boolean) {
    if (this.activeOwnerId === ownerId) {
      this.activeOwnerId = null;
      this.emitActive(false);
    }
    if (wasAuto) {
      this.lastAutoFinishedAt = Date.now();
    }
  }

  public isBusy(): boolean {
    return this.activeOwnerId !== null;
  }

  public tryClaim(ownerId: string, forceManual = false): boolean {
    if (this.activeOwnerId && this.activeOwnerId !== ownerId) {
      if (!forceManual) return false;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(MIDNIGHT_PREEMPT_EVENT, { detail: { newOwnerId: ownerId } })
        );
      }
    }
    if (!forceManual && !this.canAutoPlay()) return false;
    this.activeOwnerId = ownerId;
    return true;
  }

  public release(ownerId: string) {
    if (this.activeOwnerId === ownerId) {
      this.activeOwnerId = null;
      this.emitActive(false);
    }
  }

  public setSceneNightActive(active: boolean) {
    this.emitActive(active);
  }

  private emitActive(active: boolean) {
    if (typeof window === "undefined") return;
    document.documentElement.dataset.midnightRide = active ? "active" : "idle";
    window.dispatchEvent(new CustomEvent(MIDNIGHT_ACTIVE_EVENT, { detail: { active } }));
  }

  public canAutoPlay(): boolean {
    if (typeof window === "undefined") return false;
    if (document.hidden) return false;
    if (this.activeOwnerId !== null) return false;

    const count = this.getAutoCount();
    if (count >= MIDNIGHT_RIDE_MAX_AUTO) return false;
    if (count === 1 && Date.now() - this.lastAutoFinishedAt < this.activeCooldownMs) {
      return false;
    }

    // Never interrupt login, checkout, cart, or admin pages
    const path = window.location.pathname;
    if (BLOCKED_ROUTES.some((p) => path.startsWith(p))) return false;

    // Never interrupt typing
    const active = document.activeElement;
    if (
      active &&
      (["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName) ||
        (active as HTMLElement).isContentEditable)
    ) {
      return false;
    }

    // Never interrupt open modal dialogs
    if (document.querySelector('[role="dialog"]')) return false;

    return true;
  }
}

export const midnightRideController = new MidnightRideController();
