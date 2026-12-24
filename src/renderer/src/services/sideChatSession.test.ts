// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PiSessionInfo } from '../../../shared/ipcContract';
import {
  disposeTranscriptSession,
  getTranscriptController,
  peekTranscriptController,
} from '../hooks/useTranscript';
import { useAppStore } from '../state/appStore';
import { usePanelTabsStore } from '../state/panelTabsStore';
import {
  createSession,
  forkSession,
  getMessages,
  getSessionTree,
  getState,
  prompt,
  readSessionMessages,
  renameSession,
  resumeSession,
  steer,
} from './piAgentClient';
import {
  createSideChatSession,
  openPreviousSideChats,
  openSideChatSession,
  sendToSideChat,
} from './sideChatSession';

vi.mock('./piAgentClient', () => ({
  createSession: vi.fn(),
  destroySession: vi.fn().mockResolvedValue(undefined),
  forkSession: vi.fn(),
  getMessages: vi.fn(),
  getSessionTree: vi.fn(),
  getState: vi.fn(),
  listProjectSessions: vi.fn().mockResolvedValue({ success: true }),
  onPush: vi.fn(() => () => {}),
  prompt: vi.fn().mockResolvedValue(undefined),
  steer: vi.fn().mockResolvedValue(undefined),
  onStreamBatch: vi.fn(() => () => {}),
  readSessionMessages: vi.fn(),
  renameSession: vi.fn().mockResolvedValue(undefined),
  resumeSession: vi.fn(),
  setModel: vi.fn().mockResolvedValue(undefined),
  setThinkingLevel: vi.fn().mockResolvedValue(undefined),
  touchSession: vi.fn().mockResolvedValue(undefined),
}));

const parentSessionPath = '/sessions/parent.jsonl';
const forkSessionPath = '/sessions/fork.jsonl';

beforeEach(() => {
  vi.clearAllMocks();
  disposeTranscriptSession(forkSessionPath);
  usePanelTabsStore.setState({
    tabsBySide: { left: [{ id: 'chat', type: 'chat' }], right: [] },
    activeTabBySide: { left: 'chat', right: null },
  });
  useAppStore.setState({
    sessions: new Map(),
    activeSessionPath: parentSessionPath,
    projectSessions: {},
    rightSidebarOpen: false,
  });
  useAppStore.getState().addSession(parentSessionPath, '/repo');
  useAppStore.getState().updateSession(parentSessionPath, { title: 'Main chat' });
  vi.mocked(getSessionTree).mockResolvedValue({
    leafId: 'assistant-1',
    visibleLeafId: 'assistant-1',
    entries: [
      { id: 'user-1', parentId: null, timestamp: 1, kind: 'user', preview: 'hi' },
      { id: 'assistant-1', parentId: 'user-1', timestamp: 2, kind: 'assistant', preview: 'hello' },
    ],
  });
  vi.mocked(forkSession).mockResolvedValue({ success: true, sessionPath: forkSessionPath });
  vi.mocked(resumeSession).mockResolvedValue(forkSessionPath);
  vi.mocked(readSessionMessages).mockResolvedValue({
    messages: [],
    compactionCount: 0,
    thinkingLevel: 'off',
    model: null,
    cacheWarmEntries: [],
  });
  vi.mocked(getState).mockResolvedValue({
    model: null,
    thinkingLevel: null,
    isStreaming: false,
    sessionFile: forkSessionPath,
    sessionId: 'fork',
    cwd: '/repo',
    parentSessionPath,
    isSubagent: false,
    messageCount: 2,
    contextUsage: null,
    autoCompactionEnabled: false,
    compactionCount: 0,
  });
});

describe('createSideChatSession', () => {
  it('resumes the fork with its history while opening an empty transcript', async () => {
    const creation = await createSideChatSession(parentSessionPath);

    expect(forkSession).toHaveBeenCalledWith(parentSessionPath, 'assistant-1', 'at');
    expect(resumeSession).toHaveBeenCalledWith(forkSessionPath);
    expect(getMessages).not.toHaveBeenCalled();
    expect(peekTranscriptController(forkSessionPath)?.state.nodes).toEqual([]);
    expect(creation.sessionPath).toBe(forkSessionPath);
    expect(creation).not.toHaveProperty('pendingInput');
  });

  it('names side chats per parent and persists the marker with the name', async () => {
    const chatParent = '/sessions/chat-parent.jsonl';
    useAppStore.getState().addSession(chatParent, '/repo');
    useAppStore.getState().updateSession(chatParent, { title: 'Main chat' });
    await createSideChatSession(chatParent);
    expect(renameSession).toHaveBeenCalledWith(forkSessionPath, 'Main chat-sidechat1', {
      parentSessionPath: chatParent,
      index: 1,
    });

    vi.mocked(forkSession).mockResolvedValue({
      success: true,
      sessionPath: '/sessions/fork2.jsonl',
    });
    vi.mocked(resumeSession).mockResolvedValue('/sessions/fork2.jsonl');
    await createSideChatSession(chatParent);
    expect(renameSession).toHaveBeenLastCalledWith('/sessions/fork2.jsonl', 'Main chat-sidechat2', {
      parentSessionPath: chatParent,
      index: 2,
    });
  });
  it('releases a reserved index when creating a fresh session fails', async () => {
    const chatParent = '/sessions/fail-parent.jsonl';
    useAppStore.getState().addSession(chatParent, '/repo');
    useAppStore.getState().updateSession(chatParent, { title: 'Main chat' });
    vi.mocked(forkSession).mockResolvedValueOnce({ success: true, sessionPath: undefined });
    vi.mocked(createSession).mockRejectedValueOnce(new Error('boom'));
    await expect(createSideChatSession(chatParent)).rejects.toThrow('boom');

    await createSideChatSession(chatParent);
    expect(renameSession).toHaveBeenLastCalledWith(forkSessionPath, 'Main chat-sidechat1', {
      parentSessionPath: chatParent,
      index: 1,
    });
  });
});

describe('openSideChatSession', () => {
  it('opens an existing side chat in the right sidebar as a tab', async () => {
    const startedAt = new Date(2000).toISOString();
    vi.mocked(readSessionMessages).mockResolvedValue({
      messages: [
        { role: 'user', content: 'copied', pigiPersistedAt: new Date(1000).toISOString() },
        { role: 'user', content: 'own', pigiPersistedAt: new Date(3000).toISOString() },
      ],
      compactionCount: 0,
      thinkingLevel: 'off',
      model: null,
      cacheWarmEntries: [],
    });

    await openSideChatSession({
      path: '/sessions/existing.jsonl',
      id: 'existing',
      cwd: '/repo',
      name: 'Main chat-sidechat3',
      parentSessionPath,
      sideChat: { parentSessionPath, index: 3, startedAt },
      created: new Date(1000).toISOString(),
      modified: new Date(3000).toISOString(),
      messageCount: 2,
      firstMessage: 'copied',
    });

    const tabs = usePanelTabsStore.getState().tabsBySide.right;
    expect(
      tabs.some((tab) => tab.type === 'sideChat' && tab.sessionPath === '/sessions/existing.jsonl'),
    ).toBe(true);
    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
    const visible = peekTranscriptController('/sessions/existing.jsonl')
      ?.state.nodes.filter((node) => node.role === 'user')
      .map((node) => node.text);
    expect(visible).toEqual(['own']);
    disposeTranscriptSession('/sessions/existing.jsonl');
  });

  it('opens every attached side chat in the right panel', async () => {
    const parent = '/sessions/main.jsonl';
    const startedAt = new Date(2000).toISOString();
    const make = (index: number): PiSessionInfo => ({
      path: `/sessions/side-${index}.jsonl`,
      id: `side-${index}`,
      cwd: '/repo',
      name: `Main-sidechat${index}`,
      parentSessionPath: parent,
      sideChat: { parentSessionPath: parent, index, startedAt },
      created: startedAt,
      modified: startedAt,
      messageCount: 0,
      firstMessage: 'hi',
    });
    useAppStore.setState({
      projectSessions: { '/repo': [make(2), make(1)] },
      activeSessionPath: parent,
    });

    await openPreviousSideChats(parent);

    const tabs = usePanelTabsStore
      .getState()
      .tabsBySide.right.filter((tab) => tab.type === 'sideChat')
      .map((tab) => tab.sessionPath);
    expect(tabs).toEqual(['/sessions/side-1.jsonl', '/sessions/side-2.jsonl']);
    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
    expect(useAppStore.getState().sessions.get('/sessions/side-1.jsonl')?.title).toBe(
      'Main-sidechat1',
    );
    disposeTranscriptSession('/sessions/side-1.jsonl');
    disposeTranscriptSession('/sessions/side-2.jsonl');
  });

  it('shares one open operation for concurrent clicks on the same side chat', async () => {
    const startedAt = new Date(2000).toISOString();
    const session: PiSessionInfo = {
      path: '/sessions/concurrent.jsonl',
      id: 'concurrent',
      cwd: '/repo',
      name: 'Main chat-sidechat1',
      parentSessionPath,
      sideChat: { parentSessionPath, index: 1, startedAt },
      created: startedAt,
      modified: startedAt,
      messageCount: 0,
      firstMessage: 'hi',
    };
    await Promise.all([openSideChatSession(session), openSideChatSession(session)]);
    expect(resumeSession).toHaveBeenCalledTimes(1);
    const tabs = usePanelTabsStore
      .getState()
      .tabsBySide.right.filter(
        (tab) => tab.type === 'sideChat' && tab.sessionPath === session.path,
      );
    expect(tabs).toHaveLength(1);
    disposeTranscriptSession(session.path);
  });

  it('hides copied synthetic messages that only carry an SDK timestamp', async () => {
    const startedAt = new Date(2000).toISOString();
    vi.mocked(readSessionMessages).mockResolvedValue({
      messages: [
        {
          role: 'compactionSummary',
          summary: 'copied summary',
          timestamp: new Date(1000).getTime(),
        },
        {
          role: 'custom',
          customType: 'extension',
          content: 'copied custom',
          timestamp: new Date(1000).getTime(),
        },
        { role: 'user', content: 'own', timestamp: new Date(3000).getTime() },
      ],
      compactionCount: 0,
      thinkingLevel: 'off',
      model: null,
      cacheWarmEntries: [],
    });
    await openSideChatSession({
      path: '/sessions/synthetic.jsonl',
      id: 'synthetic',
      cwd: '/repo',
      name: 'Main chat-sidechat2',
      parentSessionPath,
      sideChat: { parentSessionPath, index: 2, startedAt },
      created: startedAt,
      modified: startedAt,
      messageCount: 3,
      firstMessage: 'copied',
    });
    const nodes = peekTranscriptController('/sessions/synthetic.jsonl')?.state.nodes ?? [];
    expect(nodes.some((node) => 'text' in node && node.text.includes('copied summary'))).toBe(
      false,
    );
    expect(nodes.some((node) => 'text' in node && node.text.includes('copied custom'))).toBe(false);
    expect(nodes.some((node) => node.role === 'system' && node.kind === 'compactionCount')).toBe(
      false,
    );
    disposeTranscriptSession('/sessions/synthetic.jsonl');
  });

  it('revives an existing side chat tab whose process was pruned', async () => {
    const startedAt = new Date(2000).toISOString();
    const session: PiSessionInfo = {
      path: '/sessions/pruned.jsonl',
      id: 'pruned',
      cwd: '/repo',
      name: 'Main chat-sidechat2',
      parentSessionPath,
      sideChat: { parentSessionPath, index: 2, startedAt },
      created: startedAt,
      modified: startedAt,
      messageCount: 0,
      firstMessage: 'hi',
    };
    await openSideChatSession(session);
    expect(resumeSession).toHaveBeenCalledTimes(1);
    useAppStore.getState().removeSession(session.path);

    await openSideChatSession(session);
    expect(resumeSession).toHaveBeenCalledTimes(2);
    expect(useAppStore.getState().sessions.has(session.path)).toBe(true);
    const tabs = usePanelTabsStore
      .getState()
      .tabsBySide.right.filter(
        (tab) => tab.type === 'sideChat' && tab.sessionPath === session.path,
      );
    expect(tabs).toHaveLength(1);
    disposeTranscriptSession(session.path);
  });
  it('drops the tab when the user leaves the parent session while it opens', async () => {
    const startedAt = new Date(2000).toISOString();
    const session: PiSessionInfo = {
      path: '/sessions/left-mid-open.jsonl',
      id: 'left-mid-open',
      cwd: '/repo',
      name: 'Main chat-sidechat1',
      parentSessionPath,
      sideChat: { parentSessionPath, index: 1, startedAt },
      created: startedAt,
      modified: startedAt,
      messageCount: 0,
      firstMessage: 'hi',
    };
    useAppStore.getState().addSession('/sessions/other.jsonl', '/repo');
    vi.mocked(resumeSession).mockImplementation(async () => {
      useAppStore.setState({ activeSessionPath: '/sessions/other.jsonl' });
      return session.path;
    });

    await openSideChatSession(session);

    expect(usePanelTabsStore.getState().tabsBySide.right).toEqual([]);
    expect(useAppStore.getState().rightSidebarOpen).toBe(false);
    disposeTranscriptSession(session.path);
  });
});

describe('sendToSideChat', () => {
  const sideChatPath = '/sessions/side-1.jsonl';

  function markSideChatOnDisk(): void {
    const startedAt = new Date(2000).toISOString();
    useAppStore.setState({
      projectSessions: {
        '/repo': [
          {
            path: sideChatPath,
            id: 'side-1',
            cwd: '/repo',
            name: 'Main chat-sidechat1',
            parentSessionPath,
            sideChat: { parentSessionPath, index: 1, startedAt },
            created: startedAt,
            modified: startedAt,
            messageCount: 0,
            firstMessage: 'hi',
          },
        ],
      },
    });
  }

  it('opens the side chat tab and sends the message into it, not the main chat', async () => {
    markSideChatOnDisk();
    await sendToSideChat(parentSessionPath, sideChatPath, 'look at this');

    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
    expect(
      usePanelTabsStore
        .getState()
        .tabsBySide.right.some(
          (tab) => tab.type === 'sideChat' && tab.sessionPath === sideChatPath,
        ),
    ).toBe(true);
    expect(prompt).toHaveBeenCalledWith(sideChatPath, 'look at this', []);
    expect(
      peekTranscriptController(sideChatPath)
        ?.state.nodes.filter((node) => node.role === 'user')
        .map((node) => node.text),
    ).toEqual(['look at this']);
    disposeTranscriptSession(sideChatPath);
  });

  it('steers a side chat that is still working instead of prompting again', async () => {
    markSideChatOnDisk();
    await sendToSideChat(parentSessionPath, sideChatPath, 'first');
    getTranscriptController(sideChatPath).setStatus('streaming');

    await sendToSideChat(parentSessionPath, sideChatPath, 'also this');

    expect(steer).toHaveBeenCalledWith(sideChatPath, 'also this', []);
    expect(prompt).toHaveBeenCalledTimes(1);
    disposeTranscriptSession(sideChatPath);
  });

  it('refuses a session that is no side chat of the parent', async () => {
    await expect(sendToSideChat(parentSessionPath, sideChatPath, 'hi')).rejects.toThrow(
      'That side chat is no longer available',
    );
    expect(prompt).not.toHaveBeenCalled();
  });
});
