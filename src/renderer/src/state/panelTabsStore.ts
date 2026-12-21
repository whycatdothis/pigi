import { create } from 'zustand';
import type { PromptInput } from '../../../shared/ipcContract';
import {
  CHAT_TAB_ID,
  defaultPanelTabsState,
  findPanelTab,
  movePanelTab,
  neighborTabId,
  normalizeInsertIndex,
  sideOfPanelTab,
  type CreatablePanelTabType,
  type PanelSide,
  type PanelTab,
  type PanelTabType,
  type PanelTabsState,
} from '../lib/panelTabs';

interface PanelTabOptions {
  cwd?: string;
  sessionPath?: string;
  pendingInput?: PromptInput;
}

interface PanelTabsStore extends PanelTabsState {
  addTab: (type: CreatablePanelTabType, side: PanelSide, options?: PanelTabOptions) => string;
  closeTab: (id: string) => void;
  activateTab: (id: string) => void;
  moveTab: (id: string, side: PanelSide, index: number) => void;
  clearPendingInput: (id: string) => void;
}

function nextTabId(type: PanelTabType): string {
  return `${type}-${crypto.randomUUID()}`;
}

export const usePanelTabsStore = create<PanelTabsStore>()((set) => ({
  ...defaultPanelTabsState(),

  addTab: (type, side, options = {}) => {
    const id = nextTabId(type);
    const tab: PanelTab = { id, type, ...options };
    set((state) => {
      const tabs = state.tabsBySide[side].slice();
      const insertAt = normalizeInsertIndex(side, tabs.length, tabs.length);
      tabs.splice(insertAt, 0, tab);
      return {
        tabsBySide: { ...state.tabsBySide, [side]: tabs },
        activeTabBySide: { ...state.activeTabBySide, [side]: id },
      };
    });
    return id;
  },

  closeTab: (id) => {
    if (id === CHAT_TAB_ID) return;
    set((state) => {
      const side = sideOfPanelTab(state, id);
      if (!side) return state;
      const tabs = state.tabsBySide[side];
      const index = tabs.findIndex((tab) => tab.id === id);
      if (index === -1) return state;
      const remaining = tabs.toSpliced(index, 1);
      const active =
        state.activeTabBySide[side] === id
          ? neighborTabId(tabs, index)
          : state.activeTabBySide[side];
      return {
        tabsBySide: { ...state.tabsBySide, [side]: remaining },
        activeTabBySide: { ...state.activeTabBySide, [side]: active },
      };
    });
  },

  activateTab: (id) => {
    set((state) => {
      const side = sideOfPanelTab(state, id);
      if (!side || state.activeTabBySide[side] === id) return state;
      return { activeTabBySide: { ...state.activeTabBySide, [side]: id } };
    });
  },

  moveTab: (id, side, index) => {
    set((state) => movePanelTab(state, id, side, index));
  },

  clearPendingInput: (id) => {
    set((state) => {
      const tab = findPanelTab(state, id);
      if (!tab?.pendingInput) return state;
      const side = sideOfPanelTab(state, id);
      if (!side) return state;
      return {
        tabsBySide: {
          ...state.tabsBySide,
          [side]: state.tabsBySide[side].map((candidate) =>
            candidate.id === id ? { ...candidate, pendingInput: undefined } : candidate,
          ),
        },
      };
    });
  },
}));

/** Adding a quote focuses an existing Quotes tab on either side, else creates one on the right. */
export function focusQuoteTab(): PanelSide {
  const store = usePanelTabsStore.getState();
  const existing = store.tabsBySide.right.find((tab) => tab.type === 'quote');
  if (existing) {
    store.activateTab(existing.id);
    return 'right';
  }
  const leftQuote = store.tabsBySide.left.find((tab) => tab.type === 'quote');
  if (leftQuote) {
    store.activateTab(leftQuote.id);
    return 'left';
  }
  store.addTab('quote', 'right');
  return 'right';
}

/** Which side's Files tab should own the file search palette, if any. */
export function filesPanelSide(
  focusedSide: PanelSide | null,
  rightOpen: boolean,
): PanelSide | null {
  const state = usePanelTabsStore.getState();
  const activeType = (side: PanelSide): PanelTabType | undefined =>
    state.tabsBySide[side].find((tab) => tab.id === state.activeTabBySide[side])?.type;
  const leftIsFiles = activeType('left') === 'files';
  const rightIsFiles = rightOpen && activeType('right') === 'files';
  if (focusedSide === 'right' && rightIsFiles) return 'right';
  if (focusedSide === 'left' && leftIsFiles) return 'left';
  if (leftIsFiles) return 'left';
  return rightIsFiles ? 'right' : null;
}

/** The Files side that owns focus, else the first visible Files tab. */
export function filesPanelSideForWindow(rightOpen: boolean): PanelSide | null {
  const element = document.activeElement;
  const side =
    element instanceof Element
      ? element.closest('[data-panel-side]')?.getAttribute('data-panel-side')
      : null;
  return filesPanelSide(side === 'right' ? 'right' : side === 'left' ? 'left' : null, rightOpen);
}

/** Whether the panel that owns focus is showing a Files tab. */
export function focusedPanelIsFiles(): boolean {
  const element = document.activeElement;
  const panel = element instanceof Element ? element.closest('[data-panel-side]') : null;
  const side: PanelSide = panel?.getAttribute('data-panel-side') === 'right' ? 'right' : 'left';
  const state = usePanelTabsStore.getState();
  const activeId = state.activeTabBySide[side];
  return state.tabsBySide[side].some((tab) => tab.id === activeId && tab.type === 'files');
}
