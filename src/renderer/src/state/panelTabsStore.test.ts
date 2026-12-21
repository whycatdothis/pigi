// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultPanelTabsState, type PanelTab } from '../lib/panelTabs';
import { focusQuoteTab, usePanelTabsStore } from './panelTabsStore';

function tabIds(side: 'left' | 'right'): string[] {
  return usePanelTabsStore.getState().tabsBySide[side].map((tab: PanelTab) => tab.id);
}

beforeEach(() => {
  usePanelTabsStore.setState(defaultPanelTabsState());
});

describe('panelTabsStore', () => {
  it('adds many tabs on either side and activates the newest', () => {
    const store = usePanelTabsStore.getState();
    const files = store.addTab('files', 'right');
    const git = store.addTab('git', 'right');
    const terminal = store.addTab('terminal', 'left', { cwd: '/repo' });
    const state = usePanelTabsStore.getState();
    expect(tabIds('right')).toEqual(['quote-default', files, git]);
    expect(tabIds('left')).toEqual(['chat', terminal]);
    expect(state.activeTabBySide.right).toBe(git);
    expect(state.activeTabBySide.left).toBe(terminal);
  });

  it('closes a tab and activates its neighbour, keeping Chat', () => {
    const store = usePanelTabsStore.getState();
    const a = store.addTab('files', 'left');
    const b = store.addTab('git', 'left');
    usePanelTabsStore.getState().closeTab(b);
    expect(tabIds('left')).toEqual(['chat', a]);
    expect(usePanelTabsStore.getState().activeTabBySide.left).toBe(a);
    usePanelTabsStore.getState().closeTab(a);
    expect(tabIds('left')).toEqual(['chat']);
    expect(usePanelTabsStore.getState().activeTabBySide.left).toBe('chat');
    usePanelTabsStore.getState().closeTab('chat');
    expect(tabIds('left')).toEqual(['chat']);
  });

  it('moves a tab between sides and moves activation with it', () => {
    const store = usePanelTabsStore.getState();
    const files = store.addTab('files', 'right');
    usePanelTabsStore.getState().moveTab(files, 'left', 0);
    const state = usePanelTabsStore.getState();
    expect(tabIds('left')).toEqual(['chat', files]);
    expect(state.activeTabBySide.left).toBe(files);
    expect(tabIds('right')).toEqual(['quote-default']);
    expect(state.activeTabBySide.right).toBe('quote-default');
  });

  it('reuses the existing right Quotes tab when focusing quotes', () => {
    usePanelTabsStore.getState().closeTab('quote-default');
    focusQuoteTab();
    const first = tabIds('right');
    expect(first).toHaveLength(1);
    usePanelTabsStore.getState().addTab('files', 'right');
    focusQuoteTab();
    expect(tabIds('right')[0]).toBe(first[0]);
    expect(usePanelTabsStore.getState().activeTabBySide.right).toBe(first[0]);
  });

  it('focuses an existing left Quotes tab instead of creating a second one', () => {
    const store = usePanelTabsStore.getState();
    store.moveTab('quote-default', 'left', 1);
    const side = focusQuoteTab();
    const state = usePanelTabsStore.getState();
    expect(side).toBe('left');
    expect(state.activeTabBySide.left).toBe('quote-default');
    expect(state.tabsBySide.right).toEqual([]);
  });

  it('clears a consumed pending input without touching other tabs', () => {
    const store = usePanelTabsStore.getState();
    const sideChat = store.addTab('sideChat', 'right', {
      sessionPath: '/tmp/side.jsonl',
      pendingInput: { message: 'hello', attachments: [] },
    });
    usePanelTabsStore.getState().clearPendingInput(sideChat);
    const tabs = usePanelTabsStore.getState().tabsBySide.right;
    expect(tabs.find((tab) => tab.id === sideChat)?.pendingInput).toBeUndefined();
    expect(tabs.find((tab) => tab.id === sideChat)?.sessionPath).toBe('/tmp/side.jsonl');
  });
});
