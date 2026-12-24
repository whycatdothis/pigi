import { RIGHT_SIDEBAR_DEFAULT_WIDTH } from '../lib/layoutConstants';
import type { PanelTab } from '../lib/panelTabs';
import { useAppStore } from './appStore';
import { usePanelTabsStore } from './panelTabsStore';

/** What the right sidebar looked like in one session. */
export interface RightSidebarSessionState {
  open: boolean;
  width: number;
  tabs: PanelTab[];
  activeTabId: string | null;
}

const DRAFT_SESSION_KEY = '';

export function rightSidebarSessionKey(sessionPath: string | null): string {
  return sessionPath ?? DRAFT_SESSION_KEY;
}

const snapshots = new Map<string, RightSidebarSessionState>();

function defaults(): RightSidebarSessionState {
  return { open: true, width: RIGHT_SIDEBAR_DEFAULT_WIDTH, tabs: [], activeTabId: null };
}

/** Stores the live right sidebar under `key`. */
export function rememberRightSidebar(key: string): void {
  const tabs = usePanelTabsStore.getState();
  const app = useAppStore.getState();
  snapshots.set(key, {
    open: app.rightSidebarOpen,
    width: app.rightSidebarWidth,
    tabs: tabs.tabsBySide.right,
    activeTabId: tabs.activeTabBySide.right,
  });
}

/** Loads the right sidebar saved under `key`, or the first-run one. */
export function restoreRightSidebar(key: string): void {
  const state = snapshots.get(key) ?? defaults();
  useAppStore.setState({ rightSidebarOpen: state.open, rightSidebarWidth: state.width });
  usePanelTabsStore.setState((current) => ({
    tabsBySide: { ...current.tabsBySide, right: state.tabs },
    activeTabBySide: { ...current.activeTabBySide, right: state.activeTabId },
  }));
}

/** Swaps the right sidebar from the one session to another. */
export function switchRightSidebarSession(previousKey: string, nextKey: string): void {
  if (previousKey === nextKey) return;
  rememberRightSidebar(previousKey);
  restoreRightSidebar(nextKey);
}

/** Test seam: forgets every session's right sidebar. */
export function forgetRightSidebarSessions(): void {
  snapshots.clear();
}
