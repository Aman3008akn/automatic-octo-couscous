/**
 * Single seasonal feature flag for Cartygo's "A Midnight Ride" Christmas scene.
 * Set `ENABLE_MIDNIGHT_RIDE` to `false` to disable the midnight ride cleanly everywhere.
 */
export const ENABLE_MIDNIGHT_RIDE = true;

/** Maximum automatic appearances allowed per browser session across all routes. */
export const MIDNIGHT_RIDE_MAX_AUTO = 2;

export const MIDNIGHT_RIDE_SESSION_KEY = "cartygo_midnight_ride_auto_v1";

/** Exact 13-second scene timing landmarks (in milliseconds). */
export const MIDNIGHT_TIMING = {
  totalMs: 13000,
  daylightEndMs: 1280,   // 0.00 - 1.28s: daylight, optional distant chime, fairy twinkle
  nightInEndMs: 1870,    // 1.28 - 1.87s: 590ms smooth transition into midnight village
  rideEndMs: 9750,       // 1.87 - 9.75s: Santa + red-gold sleigh + 2 white horses gallop
  greetingEndMs: 11400,  // 9.75 - 11.40s: sparkles fade + "Merry Christmas" warm ivory
} as const;
