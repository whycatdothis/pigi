import { IconMessageCircle, IconQuote, IconTerminal2 } from '@tabler/icons-react';
import { FolderOpen, GitBranch } from 'lucide-react';
import { type CreatablePanelTabType, type PanelTab } from '../../lib/panelTabs';

export const PANEL_TAB_ITEMS: { type: CreatablePanelTabType; label: string }[] = [
  { type: 'terminal', label: 'Terminal' },
  { type: 'files', label: 'Files' },
  { type: 'git', label: 'Git' },
  { type: 'sideChat', label: 'Side chat' },
  { type: 'quote', label: 'Quotes' },
];

export function panelTabIcon(tab: Pick<PanelTab, 'type'>): React.JSX.Element {
  switch (tab.type) {
    case 'terminal':
      return <IconTerminal2 size={16} className="shrink-0" />;
    case 'files':
      return <FolderOpen size={16} className="shrink-0" />;
    case 'git':
      return <GitBranch size={16} className="shrink-0" />;
    case 'sideChat':
      return <IconMessageCircle size={16} className="shrink-0" />;
    case 'quote':
      return <IconQuote size={16} className="shrink-0" />;
    default:
      return <IconMessageCircle size={16} className="shrink-0" />;
  }
}
