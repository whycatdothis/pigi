const SEGMENT_COUNT = 10;
const SEGMENT_STEP = 100 / SEGMENT_COUNT;

/** How much of one 10% segment is filled at this reading (0..1). */
export function contextUsageSegmentFill(index: number, percent: number | null): number {
  if (percent === null) return 0;
  return Math.max(0, Math.min(1, (percent - index * SEGMENT_STEP) / SEGMENT_STEP));
}

export function contextUsageSegmentColor(index: number, percent: number | null): string {
  const fill = contextUsageSegmentFill(index, percent);
  if (fill >= 1) return 'currentColor';
  if (fill > 0) return `color-mix(in oklab, currentColor ${Math.round(fill * 100)}%, transparent)`;
  return 'color-mix(in oklab, currentColor 18%, transparent)';
}

export { SEGMENT_COUNT };
