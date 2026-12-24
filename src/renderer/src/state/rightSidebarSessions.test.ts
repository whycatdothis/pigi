// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { RIGHT_SIDEBAR_DEFAULT_WIDTH } from '../lib/layoutConstants';
import { defaultPanelTabsState } from '../lib/panelTabs';
import { useAppStore } from './appStore';
import { usePanelTabsStore } from './panelTabsStore';
import {
  enterSessionCreatedFromDraft,
  forgetRightSidebarSessions,
  hasSideChatTab,
  isRightSidebarSessionLive,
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

describe('right sidebar draft handoff', () => {
  const draft = rightSidebarSessionKey(null);
  const created = rightSidebarSessionKey('/sessions/new.jsonl');

  it('hands the draft chat right sidebar to the session its first message creates', () => {
    useAppStore.setState({ rightSidebarOpen: false, rightSidebarWidth: 480 });
    usePanelTabsStore.getState().addTab('files', 'right');
    enterSessionCreatedFromDraft('/sessions/new.jsonl');
    expect(useAppStore.getState().activeSessionPath).toBe('/sessions/new.jsonl');

    switchRightSidebarSession(draft, created);

    expect(useAppStore.getState().rightSidebarOpen).toBe(false);
    expect(useAppStore.getState().rightSidebarWidth).toBe(480);
    expect(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.type)).toEqual(['files']);

    switchRightSidebarSession(created, draft);
    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
    expect(usePanelTabsStore.getState().tabsBySide.right).toEqual([]);
  });

  it('keeps the draft sidebar when the user leaves the draft while it spawns', () => {
    usePanelTabsStore.getState().addTab('files', 'right');
    useAppStore.setState({ activeSessionPath: sessionB });
    switchRightSidebarSession(draft, sessionB);
    expect(usePanelTabsStore.getState().tabsBySide.right).toEqual([]);

    enterSessionCreatedFromDraft('/sessions/new.jsonl');
    expect(useAppStore.getState().activeSessionPath).toBe('/sessions/new.jsonl');

    switchRightSidebarSession(sessionB, created);
    expect(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.type)).toEqual(['files']);
  });

  it('swaps the draft chat normally into a session that already had a sidebar', () => {
    usePanelTabsStore.getState().addTab('git', 'right');
    switchRightSidebarSession(sessionB, draft);
    usePanelTabsStore.getState().addTab('files', 'right');

    switchRightSidebarSession(draft, sessionB);
    expect(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.type)).toEqual(['git']);

    switchRightSidebarSession(sessionB, draft);
    expect(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.type)).toEqual(['files']);
  });
});

describe('isRightSidebarSessionLive', () => {
  it('is true only for the session on screen, the draft included', () => {
    useAppStore.setState({ activeSessionPath: '/sessions/a.jsonl' });
    expect(isRightSidebarSessionLive('/sessions/a.jsonl')).toBe(true);
    expect(isRightSidebarSessionLive('/sessions/b.jsonl')).toBe(false);
    expect(isRightSidebarSessionLive(null)).toBe(false);

    useAppStore.setState({ activeSessionPath: null });
    expect(isRightSidebarSessionLive(null)).toBe(true);
    expect(isRightSidebarSessionLive('/sessions/a.jsonl')).toBe(false);
  });

  it('treats Windows path case variants as the same session', () => {
    useAppStore.setState({ activeSessionPath: 'C:\\Users\\me\\a.jsonl' });
    expect(isRightSidebarSessionLive('c:\\users\\me\\A.jsonl')).toBe(true);
    expect(isRightSidebarSessionLive('/sessions/a.jsonl')).toBe(false);
  });
});

describe('hasSideChatTab', () => {
  const sideChatPath = '/sessions/side-1.jsonl';

  it('finds the tab in the live sidebar and in saved ones, but not when gone', () => {
    expect(hasSideChatTab(sideChatPath)).toBe(false);

    usePanelTabsStore.getState().addTab('sideChat', 'right', { sessionPath: sideChatPath });
    expect(hasSideChatTab(sideChatPath)).toBe(true);

    switchRightSidebarSession(rightSidebarSessionKey(null), sessionB);
    expect(hasSideChatTab(sideChatPath)).toBe(true);

    usePanelTabsStore.setState({ tabsBySide: { left: [], right: [] } });
    expect(hasSideChatTab(sideChatPath)).toBe(true);
  });
});

describe('rightSidebarSessionKey', () => {
  it('canonicalizes Windows paths so one session keeps one sidebar', () => {
    expect(rightSidebarSessionKey('C:\\Users\\me\\a.jsonl')).toBe(
      rightSidebarSessionKey('c:\\users\\me\\A.jsonl'),
    );
    expect(rightSidebarSessionKey(null)).toBe('');
  });
});
