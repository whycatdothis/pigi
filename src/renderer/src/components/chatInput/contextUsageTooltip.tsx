import type { ContextUsage } from '../../../../shared/ipcContract';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import {
  contextUsagePercentValue,
  contextUsageTone,
  formatAutoCompactExplanation,
  formatContextPercent,
  formatContextWindow,
  formatUsedContext,
  type ContextUsageTone,
} from './formatters';
import { contextUsageSegmentColor, SEGMENT_COUNT } from './contextUsageSegments';

const TONE_CLASS_NAMES: Record<ContextUsageTone, string> = {
  normal: 'text-muted-foreground',
  warning: 'text-warning-fg',
  danger: 'text-danger-fg',
};

/**
 * Context usage as ten segments with a dimension line under them: each segment
 * is 10% of the window, the bracket labels the full window, and the percent
 * sits to the right. The segments and percent pick up the threshold tone.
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
  const tone = contextUsageTone(percent);
  const ariaLabel =
    percent === null
      ? 'Context usage unavailable'
      : `Context usage ${percentLabel} of ${totalLabel}`;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={ariaLabel}
            data-tone={tone}
            className={cn(
              '-mx-1 flex shrink-0 items-center gap-2 rounded-chip px-1 py-0.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
              TONE_CLASS_NAMES[tone],
            )}
          >
            <span className="grid grid-cols-10 gap-0.5">
              {Array.from({ length: SEGMENT_COUNT }, (_, index) => (
                <span
                  key={index}
                  aria-hidden="true"
                  className="block h-2 w-1 rounded-full transition-colors duration-[var(--duration-base)] reduce-motion:transition-none"
                  style={{ backgroundColor: contextUsageSegmentColor(index, percent) }}
                />
              ))}
              <span aria-hidden="true" className="col-span-10 flex min-h-2 items-center">
                <span className="block h-1 w-px bg-border" />
                <span className="block h-px flex-1 bg-border" />
                <span className="px-0.5 text-3xs leading-none text-muted-foreground tabular-nums">
                  {totalLabel}
                </span>
                <span className="block h-px flex-1 bg-border" />
                <span className="block h-1 w-px bg-border" />
              </span>
            </span>
            <span className="text-caption leading-none font-medium tabular-nums">
              {percentLabel}
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" align="end" className="max-w-none">
          <div className="flex flex-col gap-1 text-left">
            <span>Total context window: {totalLabel}</span>
            <span>Used: {formatUsedContext(contextUsage)}</span>
            <span>{formatAutoCompactExplanation(autoCompactionEnabled)}</span>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
