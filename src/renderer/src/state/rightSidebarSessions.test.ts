// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { RIGHT_SIDEBAR_DEFAULT_WIDTH } from '../lib/layoutConstants';
import { defaultPanelTabsState } from '../lib/panelTabs';
import { useAppStore } from './appStore';
import { usePanelTabsStore } from './panelTabsStore';
import {
  forgetRightSidebarSessions,
  rightSidebarSessionKey,
  switchRightSidebarSession,
} from './rightSidebarSessions';

const sessionA = rightSidebarSessionKey('/sessions/a.jsonl');
const sessionB = rightSidebarSessionKey('/sessions/b.jsonl');

beforeEach(() => {
  forgetRightSidebarSessions();
  useAppStore.setState({
    rightSidebarOpen: true,
    rightSidebarWidth: RIGHT_SIDEBAR_DEFAULT_WIDTH,
  });
  usePanelTabsStore.setState(defaultPanelTabsState());
});

describe('right sidebar per session', () => {
  it('gives a session that has not opened one the defaults', () => {
    useAppStore.setState({ rightSidebarOpen: false, rightSidebarWidth: 520 });
    usePanelTabsStore.getState().addTab('files', 'right');

    switchRightSidebarSession(sessionA, sessionB);

    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
    expect(useAppStore.getState().rightSidebarWidth).toBe(RIGHT_SIDEBAR_DEFAULT_WIDTH);
    expect(usePanelTabsStore.getState().tabsBySide.right).toEqual([]);
    expect(usePanelTabsStore.getState().activeTabBySide.right).toBeNull();
  });

  it('keeps open state, width, tabs and active tab apart per session', () => {
    const filesTab = usePanelTabsStore.getState().addTab('files', 'right');
    usePanelTabsStore.getState().addTab('git', 'right', { activate: false });
    useAppStore.setState({ rightSidebarOpen: false, rightSidebarWidth: 480 });

    switchRightSidebarSession(sessionA, sessionB);
    const terminalTab = usePanelTabsStore.getState().addTab('terminal', 'right');
    useAppStore.setState({ rightSidebarOpen: true, rightSidebarWidth: 360 });

    switchRightSidebarSession(sessionB, sessionA);
    expect(useAppStore.getState().rightSidebarOpen).toBe(false);
    expect(useAppStore.getState().rightSidebarWidth).toBe(480);
    expect(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.type)).toEqual([
      'files',
      'git',
    ]);
    expect(usePanelTabsStore.getState().activeTabBySide.right).toBe(filesTab);

    switchRightSidebarSession(sessionA, sessionB);
    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
    expect(useAppStore.getState().rightSidebarWidth).toBe(360);
    expect(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.id)).toEqual([
      terminalTab,
    ]);
    expect(usePanelTabsStore.getState().activeTabBySide.right).toBe(terminalTab);
  });

  it('leaves the left panel alone when the right sidebar swaps', () => {
    const leftFilesTab = usePanelTabsStore.getState().addTab('files', 'left');
    usePanelTabsStore.getState().addTab('quote', 'right');

    switchRightSidebarSession(sessionA, sessionB);

    expect(usePanelTabsStore.getState().tabsBySide.left.map((tab) => tab.id)).toEqual([
      'chat',
      leftFilesTab,
    ]);
    expect(usePanelTabsStore.getState().activeTabBySide.left).toBe(leftFilesTab);
  });

  it('keeps the draft chat apart from real sessions', () => {
    const draft = rightSidebarSessionKey(null);
    expect(draft).not.toBe(sessionA);
    usePanelTabsStore.getState().addTab('files', 'right');

    switchRightSidebarSession(sessionA, draft);

    expect(usePanelTabsStore.getState().tabsBySide.right).toEqual([]);
  });

  it('does nothing when the session did not change', () => {
    usePanelTabsStore.getState().addTab('files', 'right');
    useAppStore.setState({ rightSidebarWidth: 420 });

    switchRightSidebarSession(sessionA, sessionA);

    expect(useAppStore.getState().rightSidebarWidth).toBe(420);
    expect(usePanelTabsStore.getState().tabsBySide.right).toHaveLength(1);
  });
});
