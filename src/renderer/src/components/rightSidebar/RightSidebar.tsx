import { memo, type RefObject } from 'react';
import { IconMessageCirclePlus } from '@tabler/icons-react';
import { toast } from 'sonner';
import { useAppStore } from '../../state/appStore';
import { usePanelTabsStore } from '../../state/panelTabsStore';
import { cn } from '../../lib/utils';
import { PanelIcon } from '../panelIcon';
import PanelTabBar from '../tabs/PanelTabBar';
import { PANEL_TAB_ITEMS, panelTabIcon } from '../tabs/panelTabItems';
import PanelTabView from '../tabs/PanelTabView';
import { RightSidebarSplitMenu } from './RightSidebarSplitMenu';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';
import {
  hasUnopenedSideChatsForParent,
  openPreviousSideChats,
} from '../../services/sideChatSession';

/** The right panel: its own freely created tabs, each mounted while open. */
export default memo(function RightSidebar({
  contentRef,
  onSelectSplit,
}: {
  contentRef: RefObject<HTMLDivElement | null>;
  /** Applies a preset share of the width beside the app sidebar. */
  onSelectSplit: (rightFraction: number) => void;
}): React.JSX.Element {
  const workspace = usePanelWorkspace();
  const rightSidebarOpen = useAppStore((state) => state.rightSidebarOpen);
  const toggleRightSidebar = useAppStore((state) => state.toggleRightSidebar);
  const tabs = usePanelTabsStore((state) => state.tabsBySide.right);
  const leftTabs = usePanelTabsStore((state) => state.tabsBySide.left);
  const activeId = usePanelTabsStore((state) => state.activeTabBySide.right);
  const quoteCount = useAppStore((state) =>
    workspace.sessionPath ? (state.quotesBySession.get(workspace.sessionPath)?.length ?? 0) : 0,
  );
  const parentSessionPath = workspace.sessionPath;
  const hasUnopenedSideChats = useAppStore((state) => {
    if (!parentSessionPath) return false;
    const liveOpenPaths = new Set(
      [...leftTabs, ...tabs].flatMap((tab) =>
        tab.type === 'sideChat' && tab.sessionPath && state.sessions.has(tab.sessionPath)
          ? [tab.sessionPath]
          : [],
      ),
    );
    return hasUnopenedSideChatsForParent(state, parentSessionPath, liveOpenPaths);
  });

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background">
      <div className="flex h-9 shrink-0 items-center border-b-[0.5px] border-foreground/27 [-webkit-app-region:drag]">
        <PanelTabBar
          side="right"
          quoteCount={quoteCount}
          onNewTab={(type) => workspace.createTab('right', type)}
          className="min-w-0 shrink"
        />
        {parentSessionPath && hasUnopenedSideChats && (
          <button
            type="button"
            title="Open previous sidechats"
            onClick={() => {
              void openPreviousSideChats(parentSessionPath).catch((error) => {
                toast.error(
                  error instanceof Error ? error.message : 'Failed to open previous side chats',
                );
              });
            }}
            className="mr-1 flex shrink-0 items-center gap-1 rounded-control px-2 py-1 text-caption text-muted-foreground transition-colors [-webkit-app-region:no-drag] hover:bg-muted hover:text-foreground"
          >
            <IconMessageCirclePlus className="size-3.5 shrink-0" />
            <span className="whitespace-nowrap">open previous sidechats</span>
          </button>
        )}
        {/* An open right sidebar carries the toggle and the width presets on
            its own right edge, where they are out of the chat's reach. */}
        {rightSidebarOpen && (
          <div className="ml-auto flex shrink-0 items-center gap-0.5 pr-1 [-webkit-app-region:no-drag]">
            <RightSidebarSplitMenu onSelect={onSelectSplit} />
            <button
              type="button"
              aria-label="Toggle right sidebar"
              title="Toggle right sidebar"
              onClick={toggleRightSidebar}
              className="flex size-7 shrink-0 items-center justify-center rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <PanelIcon side="right" />
            </button>
          </div>
        )}
      </div>
      <div ref={contentRef} className="relative min-h-0 flex-1">
        {tabs.length === 0 && (
          <div className="grid h-full place-content-center gap-1 px-4">
            {PANEL_TAB_ITEMS.map(({ type, label }) => (
              <button
                key={type}
                type="button"
                onClick={() => workspace.createTab('right', type)}
                className="flex items-center gap-2 rounded-control px-3 py-1.5 text-ui text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {panelTabIcon({ type })}
                <span>{label}</span>
              </button>
            ))}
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
