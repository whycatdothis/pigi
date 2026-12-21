import { memo } from 'react';
import type { PanelTab } from '../../lib/panelTabs';
import { usePanelTabsStore } from '../../state/panelTabsStore';
import { usePanelWorkspace } from './PanelWorkspaceContext';
import TerminalSurface from '../terminal/TerminalSurface';
import FilesPanel from '../files/FilesPanel';
import GitPanel from '../git/GitPanel';
import SideChatPanel from '../sideChat/SideChatPanel';
import QuotePanel from '../quotes/QuotePanel';

/** One non-chat panel tab's content. */
export default memo(function PanelTabView({
  tab,
  active,
}: {
  tab: PanelTab;
  active: boolean;
}): React.JSX.Element {
  const workspace = usePanelWorkspace();
  const clearPendingInput = usePanelTabsStore((state) => state.clearPendingInput);

  switch (tab.type) {
    case 'terminal':
      return <TerminalSurface surfaceKey={tab.id} cwd={tab.cwd ?? workspace.activeCwd} />;
    case 'files':
      return <FilesPanel />;
    case 'git':
      return <GitPanel active={active} />;
    case 'sideChat':
      return (
        <SideChatPanel
          key={tab.sessionPath ?? tab.id}
          sessionPath={tab.sessionPath ?? ''}
          pendingInput={tab.pendingInput ?? null}
          active={active}
          onConsumePendingInput={() => clearPendingInput(tab.id)}
        />
      );
    case 'quote':
      if (!workspace.sessionPath) {
        return (
          <div className="flex h-full items-center justify-center px-4 text-center text-caption text-muted-foreground">
            Open a session to collect quotes.
          </div>
        );
      }
      return (
        <QuotePanel
          key={workspace.sessionPath}
          sessionPath={workspace.sessionPath}
          active={active}
          onSend={workspace.onSendQuotes}
          sendShortcut={workspace.shortcutBindings?.get('quotes.send')}
        />
      );
    default:
      return <></>;
  }
});
