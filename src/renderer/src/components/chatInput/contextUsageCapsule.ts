/** A 0.1% fill would vanish; 3% of the 96px capsule is still a visible sliver. */
const MIN_FILL_PERCENT = 3;

/** How much of the capsule is filled, clamped to 0..1 with a visible minimum. */
export function contextUsageFillFraction(percent: number | null): number {
  if (percent === null || percent <= 0) return 0;
  return Math.min(100, Math.max(percent, MIN_FILL_PERCENT)) / 100;
}
