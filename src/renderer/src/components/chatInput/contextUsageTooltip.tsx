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
import { contextUsageFillFraction } from './contextUsageCapsule';

const TONE_CLASS_NAMES: Record<ContextUsageTone, string> = {
  normal: 'text-muted-foreground',
  warning: 'text-warning-fg',
  danger: 'text-danger-fg',
};

/**
 * Context usage as a capsule: the percent sits on the left, the window size on
 * the right, and the tinted fill advances with usage. The tone tracks the
 * threshold so a nearly full window shows without reading the numbers.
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
            className="-mx-1 flex shrink-0 items-center rounded-chip px-1 py-0.5 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className={cn(
                'relative flex h-5 w-24 items-center justify-between overflow-hidden rounded-full bg-current/10 px-2',
                TONE_CLASS_NAMES[tone],
              )}
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-full origin-left bg-current/25 transition-transform duration-[var(--duration-slow)] ease-standard reduce-motion:transition-none"
                style={{ transform: `scaleX(${contextUsageFillFraction(percent)})` }}
              />
              <span className="relative text-2xs leading-none font-medium tabular-nums">
                {percentLabel}
              </span>
              <span className="relative text-3xs leading-none text-muted-foreground tabular-nums">
                {totalLabel}
              </span>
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
