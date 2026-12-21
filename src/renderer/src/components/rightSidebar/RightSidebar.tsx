import { memo, type RefObject } from 'react';
import { useAppStore } from '../../state/appStore';
import { usePanelTabsStore } from '../../state/panelTabsStore';
import { cn } from '../../lib/utils';
import PanelTabBar from '../tabs/PanelTabBar';
import PanelTabView from '../tabs/PanelTabView';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';

/** The right panel: its own freely created tabs, each mounted while open. */
export default memo(function RightSidebar({
  contentRef,
}: {
  contentRef: RefObject<HTMLDivElement | null>;
}): React.JSX.Element {
  const workspace = usePanelWorkspace();
  const rightSidebarOpen = useAppStore((state) => state.rightSidebarOpen);
  const tabs = usePanelTabsStore((state) => state.tabsBySide.right);
  const activeId = usePanelTabsStore((state) => state.activeTabBySide.right);
  const quoteCount = useAppStore((state) =>
    workspace.sessionPath ? (state.quotesBySession.get(workspace.sessionPath)?.length ?? 0) : 0,
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background">
      <div className="flex h-9 shrink-0 items-center border-b-[0.5px] border-foreground/27 [-webkit-app-region:drag]">
        <PanelTabBar
          side="right"
          quoteCount={quoteCount}
          onNewTab={(type) => workspace.createTab('right', type)}
          className="min-w-0 shrink"
        />
      </div>
      <div ref={contentRef} className="relative min-h-0 flex-1">
        {tabs.length === 0 && (
          <div className="flex h-full items-center justify-center px-4 text-center text-caption text-muted-foreground">
            Use + to open a terminal, files, git, side chat or quotes.
          </div>
        )}
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={cn(
              'absolute inset-0 flex min-h-0 flex-col',
              activeId === tab.id ? 'visible' : 'pointer-events-none invisible',
            )}
          >
            <PanelTabView tab={tab} active={rightSidebarOpen && activeId === tab.id} />
          </div>
        ))}
      </div>
    </div>
  );
});

/** Full-height accent line shown while the right panel is snapped to an equal split. */
export const RightSidebarEqualGuide = memo(function RightSidebarEqualGuide({
  sidebarWidth,
}: {
  sidebarWidth: number;
}): React.JSX.Element {
  const sidebarExpanded = useAppStore((state) => state.sidebarExpanded);
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-y-0 z-50 w-0.5 -translate-x-1/2 bg-[var(--system-accent)]"
      style={{ left: `calc((100vw + ${sidebarExpanded ? sidebarWidth : 0}px) / 2)` }}
    />
  );
});
