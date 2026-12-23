import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { superellipseRectPath } from '../../lib/squirclePath';
import { SplitResizeIcon } from '../panelIcon';
import { Popover, PopoverAnchor, PopoverContent } from '../ui/popover';

/** Right-sidebar share of the width beside the app sidebar; the left side takes the rest. */
interface PanelSplit {
  id: string;
  label: string;
  rightFraction: number;
}

const PANEL_SPLITS: PanelSplit[] = [
  { id: 'right-third', label: 'Left 2/3, right 1/3', rightFraction: 1 / 3 },
  { id: 'even', label: 'Split evenly', rightFraction: 1 / 2 },
  { id: 'right-two-thirds', label: 'Left 1/3, right 2/3', rightFraction: 2 / 3 },
  { id: 'right-full', label: 'Right full width', rightFraction: 1 },
];

/** Time to cross the gap between the button and the popup before it closes. */
const CLOSE_DELAY_MS = 160;

const PREVIEW_FRAME = { x: 1, y: 2.5, width: 24, height: 13, radius: 2.5 };
const PREVIEW_PANES = { x: 3, y: 4.5, width: 20, height: 9, radius: 1 };
const PREVIEW_GAP = 2;
const PREVIEW_FRAME_PATH = superellipseRectPath(PREVIEW_FRAME);

/** The split drawn as a window holding two blocks: the block widths are the
 *  ratio, and the darker one is the right sidebar. */
function SplitPreview({ rightFraction }: { rightFraction: number }): React.JSX.Element {
  const paneTotal = PREVIEW_PANES.width - (rightFraction < 1 ? PREVIEW_GAP : 0);
  const leftWidth = paneTotal * (1 - rightFraction);
  const rightWidth = paneTotal * rightFraction;
  const rightX = PREVIEW_PANES.x + leftWidth + (leftWidth > 0 ? PREVIEW_GAP : 0);
  return (
    <svg viewBox="0 0 26 18" fill="none" aria-hidden className="h-7 w-10 shrink-0">
      <path d={PREVIEW_FRAME_PATH} stroke="currentColor" strokeWidth="1" />
      {leftWidth > 0 && (
        <path
          d={superellipseRectPath({ ...PREVIEW_PANES, width: leftWidth })}
          fill="currentColor"
          fillOpacity={0.18}
        />
      )}
      <path
        d={superellipseRectPath({ ...PREVIEW_PANES, x: rightX, width: rightWidth })}
        fill="currentColor"
        fillOpacity={0.55}
      />
    </svg>
  );
}

export const RightSidebarSplitMenu = memo(function RightSidebarSplitMenu({
  onSelect,
}: {
  onSelect: (rightFraction: number) => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const cancelClose = useCallback((): void => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const scheduleClose = useCallback((): void => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
    }, CLOSE_DELAY_MS);
  }, [cancelClose]);

  useEffect(() => cancelClose, [cancelClose]);

  const openNow = useCallback((): void => {
    cancelClose();
    setOpen(true);
  }, [cancelClose]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <button
          type="button"
          aria-label="Split width"
          aria-expanded={open}
          onPointerEnter={openNow}
          onPointerLeave={scheduleClose}
          onClick={openNow}
          className="flex size-7 shrink-0 items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [-webkit-app-region:no-drag]"
        >
          <SplitResizeIcon />
        </button>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        sideOffset={8}
        onPointerEnter={cancelClose}
        onPointerLeave={scheduleClose}
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="w-fit flex-row gap-1 p-2"
      >
        {PANEL_SPLITS.map((split) => (
          <button
            key={split.id}
            type="button"
            aria-label={split.label}
            title={split.label}
            onClick={() => {
              setOpen(false);
              onSelect(split.rightFraction);
            }}
            className="flex items-center justify-center rounded-control p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <SplitPreview rightFraction={split.rightFraction} />
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
});
