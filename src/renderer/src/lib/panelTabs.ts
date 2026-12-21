import type { PromptInput } from '../../../shared/ipcContract';

export const PANEL_TAB_TYPES = {
  chat: 'chat',
  terminal: 'terminal',
  files: 'files',
  git: 'git',
  sideChat: 'sideChat',
  quote: 'quote',
} as const;

export type PanelTabType = (typeof PANEL_TAB_TYPES)[keyof typeof PANEL_TAB_TYPES];
export type PanelSide = 'left' | 'right';
export type CreatablePanelTabType = Exclude<PanelTabType, 'chat'>;

export interface PanelTab {
  id: string;
  type: PanelTabType;
  /** Terminal shell working directory. */
  cwd?: string;
  /** Side chat's forked session. */
  sessionPath?: string;
  /** Input restored into a freshly forked side chat. */
  pendingInput?: PromptInput;
}

export interface PanelTabsState {
  tabsBySide: Record<PanelSide, PanelTab[]>;
  activeTabBySide: Record<PanelSide, string | null>;
}

export const PANEL_TAB_DRAG_MIME = 'application/x-pigi-panel-tab';
export const CHAT_TAB_ID = 'chat';
export const DEFAULT_QUOTE_TAB_ID = 'quote-default';

export function defaultPanelTabsState(): PanelTabsState {
  return {
    tabsBySide: {
      left: [{ id: CHAT_TAB_ID, type: 'chat' }],
      right: [{ id: DEFAULT_QUOTE_TAB_ID, type: 'quote' }],
    },
    activeTabBySide: { left: CHAT_TAB_ID, right: DEFAULT_QUOTE_TAB_ID },
  };
}

export function findPanelTab(state: PanelTabsState, id: string): PanelTab | null {
  for (const side of ['left', 'right'] as const) {
    const tab = state.tabsBySide[side].find((candidate) => candidate.id === id);
    if (tab) return tab;
  }
  return null;
}

export function sideOfPanelTab(state: PanelTabsState, id: string): PanelSide | null {
  if (state.tabsBySide.left.some((tab) => tab.id === id)) return 'left';
  if (state.tabsBySide.right.some((tab) => tab.id === id)) return 'right';
  return null;
}

/** The neighbour that inherits activation when the tab at `index` closes. */
export function neighborTabId(tabs: readonly PanelTab[], index: number): string | null {
  return tabs[index + 1]?.id ?? tabs[index - 1]?.id ?? null;
}

/** Left always keeps Chat first; other tabs are inserted after it. */
export function normalizeInsertIndex(side: PanelSide, index: number, length: number): number {
  const minimum = side === 'left' ? 1 : 0;
  return Math.min(Math.max(index, minimum), length);
}

export function movePanelTab(
  state: PanelTabsState,
  id: string,
  toSide: PanelSide,
  requestedIndex: number,
): PanelTabsState {
  if (id === CHAT_TAB_ID) return state;
  const fromSide = sideOfPanelTab(state, id);
  if (!fromSide) return state;
  const fromTabs = state.tabsBySide[fromSide];
  const fromIndex = fromTabs.findIndex((tab) => tab.id === id);
  if (fromIndex === -1) return state;
  const tab = fromTabs[fromIndex];
  const removed = fromTabs.toSpliced(fromIndex, 1);

  let index = requestedIndex;
  if (fromSide === toSide && fromIndex < requestedIndex) index -= 1;
  const targetBase = fromSide === toSide ? removed : state.tabsBySide[toSide];
  const insertAt = normalizeInsertIndex(toSide, index, targetBase.length);
  const moved = targetBase.toSpliced(insertAt, 0, tab);

  const tabsBySide =
    fromSide === toSide
      ? { ...state.tabsBySide, [toSide]: moved }
      : { ...state.tabsBySide, [fromSide]: removed, [toSide]: moved };

  if (fromSide === toSide) return { tabsBySide, activeTabBySide: state.activeTabBySide };
  const activeTabBySide = { ...state.activeTabBySide };
  if (activeTabBySide[fromSide] === id) {
    activeTabBySide[fromSide] = neighborTabId(fromTabs, fromIndex);
  }
  activeTabBySide[toSide] = id;
  return { tabsBySide, activeTabBySide };
}
