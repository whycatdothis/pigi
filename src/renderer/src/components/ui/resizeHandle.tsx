import type { PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '@/lib/utils';

type ResizeEdge = 'left' | 'right' | 'top';

/** `left`: the content beside the border owns a scrollbar, so the strip leans
 *  into the panel (2px out, 14px in) instead of covering it. */
const HIT_AREA_CLASS: Record<ResizeEdge, string> = {
  left: 'inset-y-0 -left-0.5 w-4 cursor-col-resize',
  right: 'inset-y-0 -left-2 w-4 cursor-col-resize',
  top: 'inset-x-0 -top-2 h-4 cursor-row-resize',
};

const LINE_CLASS: Record<ResizeEdge, string> = {
  left: 'inset-y-0 left-0.5 w-0.5 -translate-x-1/2',
  right: 'inset-y-0 left-1/2 w-0.5 -translate-x-1/2',
  top: 'inset-x-0 top-1/2 h-0.5 -translate-y-1/2',
};

/**
 * The grab strip for a panel edge: a 16px hit area on the border, with a
 * theme-coloured line on the border that shows on hover and stays lit for the
 * whole drag. The hook marks the pressed handle with `data-resize-dragging`,
 * so only that edge lights up; callers keep it mounted while a panel collapses
 * so the marker survives.
 */
export default function ResizeHandle({
  ariaLabel,
  edge,
  onPointerDown,
}: {
  ariaLabel: string;
  edge: ResizeEdge;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
}): React.JSX.Element {
  const vertical = edge !== 'top';
  return (
    <div
      role="separator"
      aria-label={ariaLabel}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      onPointerDown={onPointerDown}
      className={cn(
        'group/resize absolute z-10 [-webkit-app-region:no-drag]',
        HIT_AREA_CLASS[edge],
      )}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute bg-[var(--system-accent)] opacity-0 transition-opacity duration-[var(--duration-fast)] ease-standard group-hover/resize:opacity-100 group-data-[resize-dragging]/resize:opacity-100',
          LINE_CLASS[edge],
        )}
      />
    </div>
  );
}
