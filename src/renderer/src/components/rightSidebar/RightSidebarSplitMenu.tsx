import { memo } from 'react';
import { superellipseRectPath } from '../../lib/squirclePath';
import { SplitResizeIcon } from '../panelIcon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';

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
    <svg viewBox="0 0 26 18" fill="none" aria-hidden className="size-5 shrink-0">
      <path d={PREVIEW_FRAME_PATH} stroke="currentColor" strokeWidth="1.5" />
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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Split width"
          title="Split width"
          className="flex size-7 shrink-0 items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [-webkit-app-region:no-drag]"
        >
          <SplitResizeIcon />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="menu-content w-fit min-w-0 bg-popover/50 backdrop-blur-md"
      >
        {PANEL_SPLITS.map((split) => (
          <DropdownMenuItem key={split.id} onSelect={() => onSelect(split.rightFraction)}>
            <SplitPreview rightFraction={split.rightFraction} />
            {split.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
