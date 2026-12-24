import { RIGHT_SIDEBAR_DEFAULT_WIDTH } from '../lib/layoutConstants';
import { pathKey } from '../lib/pathKey';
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
  return sessionPath === null ? DRAFT_SESSION_KEY : pathKey(sessionPath);
}

/**
 * Saved sidebars live for the renderer's lifetime: an inactive session's tabs
 * keep their terminal surfaces and side chat sessions alive, like tabs of a
 * hidden panel.
 */
const snapshots = new Map<string, RightSidebarSessionState>();

/** Set by `enterSessionCreatedFromDraft` so the handoff keeps the draft's tabs. */
let adoptedSessionKey: string | null = null;

function defaults(): RightSidebarSessionState {
  return { open: true, width: RIGHT_SIDEBAR_DEFAULT_WIDTH, tabs: [], activeTabId: null };
}

function live(): RightSidebarSessionState {
  const tabs = usePanelTabsStore.getState();
  const app = useAppStore.getState();
  return {
    open: app.rightSidebarOpen,
    width: app.rightSidebarWidth,
    tabs: tabs.tabsBySide.right,
    activeTabId: tabs.activeTabBySide.right,
  };
}

/** Whether `sessionPath`'s right sidebar is the live one on screen. */
export function isRightSidebarSessionLive(sessionPath: string | null): boolean {
  return (
    rightSidebarSessionKey(sessionPath) ===
    rightSidebarSessionKey(useAppStore.getState().activeSessionPath)
  );
}

/** Whether any session's sidebar, live or saved, still holds this side chat's tab. */
export function hasSideChatTab(sessionPath: string): boolean {
  const sides = usePanelTabsStore.getState().tabsBySide;
  const saved = [...snapshots.values()].map((state) => state.tabs);
  return [sides.left, sides.right, ...saved].some((tabs) =>
    tabs.some((tab) => tab.type === 'sideChat' && tab.sessionPath === sessionPath),
  );
}

/**
 * Enters the session the draft chat's first message just created: the draft's
 * right sidebar belongs to it, so it inherits the tabs instead of starting
 * empty. Adopting and activating are one step so the two cannot drift apart.
 */
export function enterSessionCreatedFromDraft(sessionPath: string): void {
  const key = rightSidebarSessionKey(sessionPath);
  if (useAppStore.getState().activeSessionPath === null) {
    adoptedSessionKey = key;
    snapshots.delete(DRAFT_SESSION_KEY);
  } else {
    const draftSidebar = snapshots.get(DRAFT_SESSION_KEY);
    snapshots.delete(DRAFT_SESSION_KEY);
    if (draftSidebar) snapshots.set(key, draftSidebar);
  }
  useAppStore.getState().setActiveSession(sessionPath);
}

/** Stores the live right sidebar under `key`. */
export function rememberRightSidebar(key: string): void {
  snapshots.set(key, live());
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
  const adopted = adoptedSessionKey === nextKey && previousKey === DRAFT_SESSION_KEY;
  adoptedSessionKey = null;
  if (adopted) return;
  rememberRightSidebar(previousKey);
  restoreRightSidebar(nextKey);
}

/** Test seam: forgets every session's right sidebar. */
export function forgetRightSidebarSessions(): void {
  snapshots.clear();
  adoptedSessionKey = null;
}
