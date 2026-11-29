/**
 * Handling constants in one place so they can be tuned together. tests/handling.test.ts drives cars with a
 * keyboard-like bot, so re-run it after changing anything here.
 */
export const TUNING = {
  /** Multipliers on every car's lateral grip and top speed (computer cars included). */
  grip: 1.2,
  speed: 0.93,

  /**
   * Barrier response: bounce, sideways friction, slowdown while scraping, and when damage starts. Brushing a wall
   * should cost a little speed, not stop the car, since the tracks are new every race.
   */
  wallRestitution: 0.12,
  wallFriction: 0.12,
  wallScrape: 0.45,
  wallDamageSpeed: 220,
  wallDamageRate: 0.025,

  /** Driving aid: brake automatically when the car is this much faster than the next corner allows. */
  assistMargin: 0.08,
  /** Share of the car's braking power the aid plans with. */
  assistBrake: 0.6,
};
