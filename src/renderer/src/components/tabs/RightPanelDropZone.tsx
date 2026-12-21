import { useEffect, useState } from 'react';
import { PANEL_TAB_DRAG_MIME } from '../../lib/panelTabs';
import { useAppStore } from '../../state/appStore';
import { usePanelTabsStore } from '../../state/panelTabsStore';
import { cn } from '../../lib/utils';

/** While a tab is dragged and the right panel is closed, the window edge opens it. */
export default function RightPanelDropZone({
  rightSidebarOpen,
}: {
  rightSidebarOpen: boolean;
}): React.JSX.Element | null {
  const [dragActive, setDragActive] = useState(false);
  const [hover, setHover] = useState(false);

  useEffect(() => {
    const handleDragStart = (event: DragEvent): void => {
      if (event.dataTransfer?.types.includes(PANEL_TAB_DRAG_MIME)) setDragActive(true);
    };
    const handleDragEnd = (): void => {
      setDragActive(false);
      setHover(false);
    };
    window.addEventListener('dragstart', handleDragStart);
    window.addEventListener('dragend', handleDragEnd);
    window.addEventListener('drop', handleDragEnd);
    return () => {
      window.removeEventListener('dragstart', handleDragStart);
      window.removeEventListener('dragend', handleDragEnd);
      window.removeEventListener('drop', handleDragEnd);
    };
  }, []);

  if (!dragActive || rightSidebarOpen) return null;

  return (
    <div
      aria-label="Drop tab in right panel"
      className="fixed inset-y-0 right-0 z-40 w-14"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(PANEL_TAB_DRAG_MIME)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setHover(true);
      }}
      onDragLeave={() => setHover(false)}
      onDrop={(event) => {
        const id = event.dataTransfer.getData(PANEL_TAB_DRAG_MIME);
        if (!id) return;
        event.preventDefault();
        const panel = usePanelTabsStore.getState();
        panel.moveTab(id, 'right', panel.tabsBySide.right.length);
        useAppStore.getState().setRightSidebarOpen(true);
        setDragActive(false);
        setHover(false);
      }}
    >
      <div
        className={cn(
          'h-full w-full border-l-2 border-dashed transition-colors',
          hover
            ? 'border-[var(--system-accent)] bg-[var(--system-accent)]/10'
            : 'border-foreground/20 bg-background/30',
        )}
      />
    </div>
  );
}
