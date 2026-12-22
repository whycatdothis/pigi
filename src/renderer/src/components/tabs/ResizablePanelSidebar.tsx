import { useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { usePanelResize } from '../../hooks/usePanelResize';
import {
  TAB_SIDEBAR_MIN_CONTENT_WIDTH,
  TAB_SIDEBAR_MIN_WIDTH,
  TAB_SIDEBAR_WIDTH_PROPERTY,
} from '../../lib/layoutConstants';
import { cn } from '../../lib/utils';

export default function ResizablePanelSidebar({
  panelRef,
  defaultWidth,
  ariaLabel,
  className,
  children,
}: {
  panelRef: RefObject<HTMLElement | null>;
  defaultWidth: number;
  ariaLabel: string;
  className?: string;
  children: ReactNode;
}): React.JSX.Element {
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(defaultWidth);
  const handleResizeStart = usePanelResize({
    containerRef: sidebarRef,
    property: TAB_SIDEBAR_WIDTH_PROPERTY,
    edge: 'left',
    size: width,
    getBounds: () => {
      const panelWidth = panelRef.current?.clientWidth ?? 0;
      return {
        minimum: TAB_SIDEBAR_MIN_WIDTH,
        maximum: Math.max(TAB_SIDEBAR_MIN_WIDTH, panelWidth - TAB_SIDEBAR_MIN_CONTENT_WIDTH),
      };
    },
    onCommit: setWidth,
  });
  const style: React.CSSProperties & { [TAB_SIDEBAR_WIDTH_PROPERTY]: string } = {
    [TAB_SIDEBAR_WIDTH_PROPERTY]: `${width}px`,
    width: `min(var(${TAB_SIDEBAR_WIDTH_PROPERTY}), calc(100% - ${TAB_SIDEBAR_MIN_CONTENT_WIDTH}px))`,
  };

  return (
    <div
      ref={sidebarRef}
      className={cn(
        'relative flex shrink-0 flex-col border-l-[0.5px] border-foreground/27 @max-[520px]:hidden',
        className,
      )}
      style={style}
    >
      <div
        aria-label={ariaLabel}
        role="separator"
        aria-orientation="vertical"
        className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize"
        onPointerDown={handleResizeStart}
      />
      {children}
    </div>
  );
}
