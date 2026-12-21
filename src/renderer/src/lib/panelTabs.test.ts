import { describe, expect, it } from 'vitest';
import {
  CHAT_TAB_ID,
  DEFAULT_QUOTE_TAB_ID,
  defaultPanelTabsState,
  movePanelTab,
  normalizeInsertIndex,
  type PanelTabsState,
} from './panelTabs';

function stateWith(
  tabsBySide: PanelTabsState['tabsBySide'],
  activeTabBySide: PanelTabsState['activeTabBySide'],
): PanelTabsState {
  return { tabsBySide, activeTabBySide };
}

describe('panelTabs defaults', () => {
  it('starts with only Chat on the left and one Quotes tab on the right', () => {
    const state = defaultPanelTabsState();
    expect(state.tabsBySide.left).toEqual([{ id: CHAT_TAB_ID, type: 'chat' }]);
    expect(state.tabsBySide.right).toEqual([{ id: DEFAULT_QUOTE_TAB_ID, type: 'quote' }]);
    expect(state.activeTabBySide).toEqual({
      left: CHAT_TAB_ID,
      right: DEFAULT_QUOTE_TAB_ID,
    });
  });
});

describe('panel tab moves', () => {
  it('keeps Chat first when a tab is dropped on the left', () => {
    const state = stateWith(
      {
        left: [
          { id: 'chat', type: 'chat' },
          { id: 'a', type: 'files' },
        ],
        right: [{ id: 'b', type: 'git' }],
      },
      { left: 'a', right: 'b' },
    );
    const moved = movePanelTab(state, 'b', 'left', 0);
    expect(moved.tabsBySide.left.map((tab) => tab.id)).toEqual(['chat', 'b', 'a']);
    expect(moved.tabsBySide.right).toEqual([]);
    expect(moved.activeTabBySide).toEqual({ left: 'b', right: null });
  });

  it('reorders an inactive tab within a side without activating it', () => {
    const state = stateWith(
      {
        left: [{ id: 'chat', type: 'chat' }],
        right: [
          { id: 'a', type: 'files' },
          { id: 'b', type: 'git' },
          { id: 'c', type: 'quote' },
        ],
      },
      { left: 'chat', right: 'a' },
    );
    const moved = movePanelTab(state, 'b', 'right', 3);
    expect(moved.tabsBySide.right.map((tab) => tab.id)).toEqual(['a', 'c', 'b']);
    expect(moved.activeTabBySide.right).toBe('a');
  });

  it('reorders within a side after removing the dragged tab', () => {
    const state = stateWith(
      {
        left: [{ id: 'chat', type: 'chat' }],
        right: [
          { id: 'a', type: 'files' },
          { id: 'b', type: 'git' },
          { id: 'c', type: 'quote' },
        ],
      },
      { left: 'chat', right: 'a' },
    );
    const moved = movePanelTab(state, 'a', 'right', 2);
    expect(moved.tabsBySide.right.map((tab) => tab.id)).toEqual(['b', 'a', 'c']);
    expect(moved.activeTabBySide.right).toBe('a');
  });

  it('activates the neighbour when the active tab leaves a side', () => {
    const state = stateWith(
      {
        left: [
          { id: 'chat', type: 'chat' },
          { id: 'left-files', type: 'files' },
        ],
        right: [{ id: 'quote', type: 'quote' }],
      },
      { left: 'left-files', right: 'quote' },
    );
    const moved = movePanelTab(state, 'left-files', 'right', 0);
    expect(moved.activeTabBySide.left).toBe('chat');
    expect(moved.activeTabBySide.right).toBe('left-files');
  });

  it('never moves or closes Chat', () => {
    const state = defaultPanelTabsState();
    expect(movePanelTab(state, 'chat', 'right', 0)).toBe(state);
    expect(normalizeInsertIndex('left', 0, 2)).toBe(1);
    expect(normalizeInsertIndex('right', 9, 2)).toBe(2);
  });
});
