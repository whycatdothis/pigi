import type { ContextUsage } from '../../../../shared/ipcContract';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import {
  contextUsagePercentValue,
  formatAutoCompactExplanation,
  formatContextPercent,
  formatContextWindow,
  formatUsedContext,
  NO_USAGE_LABEL,
} from './formatters';
import { contextUsageFillFraction } from './contextUsageCapsule';

const TEXT_CLASS_NAME = 'text-foreground/70';

const ACCENT_TRACK = 'color-mix(in oklab, var(--system-accent) 20%, var(--background))';
const ACCENT_FILL = 'color-mix(in oklab, var(--system-accent) 70%, var(--background))';
/** The empty capsule stays neutral: no accent, but solid enough to read as a slot. */
const EMPTY_TRACK = 'color-mix(in oklab, var(--foreground) 20%, var(--background))';

/**
 * How long a missing reading counts as "still arriving". Switching sessions
 * lands on a session entry whose contextUsage is null until getState resolves,
 * and showing the status word for that gap made the capsule flash on every
 * switch. Past this window the absence is real, so the status word is honest.
 */
const LOADING_GRACE_MS = 1000;

/** False until the delay passes since `enabled` turned true. */
function useGraceElapsed(delayMs: number, enabled: boolean): boolean {
  const [elapsed, setElapsed] = useState(false);
  const [trackedEnabled, setTrackedEnabled] = useState(enabled);

  // Restart the window when loading begins, during render so a stale `true`
  // never reaches the first paint. The call site keys this component by session,
  // so a switch remounts it and this only covers within one session.
  if (trackedEnabled !== enabled) {
    setTrackedEnabled(enabled);
    setElapsed(false);
  }

  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => setElapsed(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, enabled]);

  return elapsed;
}

/**
 * Context usage as a capsule: the percent sits on the left, the window size on
 * the right, and the tinted fill advances with usage. With no reading at all
 * the capsule drops the two slots and shows one status word instead: two empty
 * slots would claim a comparison that does not exist.
 */

export function ContextUsageTooltip({
  contextUsage,
  autoCompactionEnabled,
}: {
  contextUsage: ContextUsage | null;
  autoCompactionEnabled: boolean;
}): React.JSX.Element {
  const percent = contextUsagePercentValue(contextUsage);
  const percentLabel = formatContextPercent(contextUsage);
  const totalLabel = formatContextWindow(contextUsage);
  const hasReading = percent !== null;
  const graceElapsed = useGraceElapsed(LOADING_GRACE_MS, !hasReading);
  // An empty capsule while the reading is on its way: same slots, no words, so
  // nothing changes shape when the numbers land.
  const isLoading = !hasReading && !graceElapsed;
  const ariaLabel = hasReading
    ? `Context usage ${percentLabel} of ${totalLabel}`
    : isLoading
      ? 'Context usage loading'
      : `Context usage ${NO_USAGE_LABEL.toLowerCase()}`;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={ariaLabel}
            className="flex shrink-0 items-center rounded-chip py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                'relative flex h-5 w-24 items-center justify-between overflow-hidden rounded-full px-2',
                TEXT_CLASS_NAME,
              )}
              style={{ backgroundColor: hasReading || isLoading ? ACCENT_TRACK : EMPTY_TRACK }}
            >
              {hasReading ? (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-full origin-left transition-transform duration-[var(--duration-slow)] ease-standard reduce-motion:transition-none"
                    style={{
                      backgroundColor: ACCENT_FILL,
                      transform: `scaleX(${contextUsageFillFraction(percent)})`,
                    }}
                  />
                  <span className="relative text-2xs leading-none font-medium tabular-nums">
                    {percentLabel}
                  </span>
                  <span className="relative text-2xs leading-none font-medium tabular-nums">
                    {totalLabel}
                  </span>
                </>
              ) : isLoading ? null : (
                <span className="relative mx-auto text-2xs leading-none font-medium">
                  {NO_USAGE_LABEL}
                </span>
              )}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" align="end" className="max-w-none">
          <div className="flex flex-col gap-1 text-left">
            {isLoading ? (
              <span>Loading context usage…</span>
            ) : contextUsage ? (
              <>
                <span>Total context window: {totalLabel}</span>
                <span>Used: {formatUsedContext(contextUsage)}</span>
              </>
            ) : (
              <span>Context usage is not available for this session.</span>
            )}
            <span>{formatAutoCompactExplanation(autoCompactionEnabled)}</span>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
