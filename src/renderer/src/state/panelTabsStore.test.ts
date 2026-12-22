// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultPanelTabsState, type PanelTab } from '../lib/panelTabs';
import { ensureQuoteTab, usePanelTabsStore } from './panelTabsStore';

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
    expect(tabIds('right')).toEqual([files, git]);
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
    expect(tabIds('right')).toEqual([]);
    expect(state.activeTabBySide.right).toBeNull();
  });

  it('creates a Quotes tab on an empty right side without changing the left tab', () => {
    ensureQuoteTab();
    const state = usePanelTabsStore.getState();
    expect(tabIds('right')).toEqual([expect.stringMatching(/^quote-/)]);
    expect(state.activeTabBySide.right).toBe(tabIds('right')[0]);
    expect(state.activeTabBySide.left).toBe('chat');
  });

  it('creates a Quotes tab without activating it when the right side has another tab', () => {
    const store = usePanelTabsStore.getState();
    const files = store.addTab('files', 'right');
    ensureQuoteTab();
    const state = usePanelTabsStore.getState();
    expect(tabIds('right')).toEqual([files, expect.stringMatching(/^quote-/)]);
    expect(state.activeTabBySide.right).toBe(files);
  });

  it('reuses an existing Quotes tab on either side without changing the active tab', () => {
    const store = usePanelTabsStore.getState();
    const quote = store.addTab('quote', 'left');
    store.activateTab('chat');
    const files = store.addTab('files', 'right');
    ensureQuoteTab();
    const state = usePanelTabsStore.getState();
    expect(tabIds('left')).toEqual(['chat', quote]);
    expect(tabIds('right')).toEqual([files]);
    expect(state.activeTabBySide).toEqual({ left: 'chat', right: files });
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
