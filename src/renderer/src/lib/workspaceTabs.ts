import { PANEL_TAB_TYPES, type PanelTabType } from './panelTabs';

/** Views the main window can show. Tabs are not fixed; each type has a shortcut. */
export const WORKSPACE_TABS = PANEL_TAB_TYPES;

export type WorkspaceTab = PanelTabType;

export function isWorkspaceTab(value: string): value is WorkspaceTab {
  return Object.hasOwn(WORKSPACE_TABS, value);
}
