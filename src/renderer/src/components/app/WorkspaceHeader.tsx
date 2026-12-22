import { memo } from 'react';
import { PanelIcon } from '../panelIcon';
import PanelTabBar from '../tabs/PanelTabBar';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';
import { useAppStore } from '../../state/appStore';
import { SIDEBAR_TRANSITION_CLASS_NAME } from '../../lib/layoutConstants';
import { cn } from '../../lib/utils';

/** Header for a no-session left view: the tab strip plus the right-sidebar toggle. */
export default memo(function WorkspaceHeader({
  title,
  titleInset,
}: {
  title: string;
  titleInset?: number;
}): React.JSX.Element {
  const workspace = usePanelWorkspace();
  const rightSidebarOpen = useAppStore((state) => state.rightSidebarOpen);
  const toggleRightSidebar = useAppStore((state) => state.toggleRightSidebar);
  const quoteCount = useAppStore((state) =>
    workspace.sessionPath ? (state.quotesBySession.get(workspace.sessionPath)?.length ?? 0) : 0,
  );

  return (
    <div
      className={cn(
        'flex h-9 shrink-0 items-center gap-2 border-b-[0.5px] border-foreground/27 pr-3 transition-[padding] @container @max-[320px]:pr-2 @max-[220px]:pr-1 [-webkit-app-region:drag]',
        SIDEBAR_TRANSITION_CLASS_NAME,
      )}
      style={{ paddingLeft: titleInset }}
    >
      <PanelTabBar
        side="left"
        quoteCount={quoteCount}
        chat={{
          title,
          shortcutBinding: workspace.shortcutBindings?.get('workspace.chat'),
        }}
        onNewTab={(type) => workspace.createTab('left', type)}
        className="min-w-0 max-w-full shrink"
      />
      <div className="flex-1" />
      <button
        type="button"
        aria-label="Toggle right sidebar"
        aria-pressed={rightSidebarOpen}
        onClick={toggleRightSidebar}
        className={`relative flex size-7 items-center justify-center rounded p-1 transition-colors hover:bg-muted [-webkit-app-region:no-drag] ${
          rightSidebarOpen ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
        }`}
      >
        <PanelIcon side="right" />
      </button>
    </div>
  );
});
