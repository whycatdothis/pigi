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

const PREVIEW_FRAME = { x: 1.5, y: 1.5, width: 23, height: 15, radius: 2.5 };
const PREVIEW_INSET = 1.5;
const PREVIEW_FRAME_PATH = superellipseRectPath(PREVIEW_FRAME);

/** The split drawn as a tiny window: the shaded pane is the right sidebar. */
function SplitPreview({ rightFraction }: { rightFraction: number }): React.JSX.Element {
  const splitX = PREVIEW_FRAME.x + PREVIEW_FRAME.width * (1 - rightFraction);
  const paneWidth = PREVIEW_FRAME.x + PREVIEW_FRAME.width - PREVIEW_INSET - splitX;
  const paneTop = PREVIEW_FRAME.y + PREVIEW_INSET;
  const paneHeight = PREVIEW_FRAME.height - PREVIEW_INSET * 2;
  return (
    <svg viewBox="0 0 26 18" fill="none" aria-hidden className="size-5 shrink-0">
      <rect
        x={splitX}
        y={paneTop}
        width={paneWidth}
        height={paneHeight}
        fill="currentColor"
        fillOpacity={0.45}
      />
      <path d={PREVIEW_FRAME_PATH} stroke="currentColor" strokeWidth="1.5" />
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
