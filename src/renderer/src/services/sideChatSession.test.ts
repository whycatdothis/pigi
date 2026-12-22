// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { disposeTranscriptSession, peekTranscriptController } from '../hooks/useTranscript';
import { useAppStore } from '../state/appStore';
import { forkSession, getMessages, getSessionTree, getState, resumeSession } from './piAgentClient';
import { createSideChatSession } from './sideChatSession';

vi.mock('./piAgentClient', () => ({
  createSession: vi.fn(),
  destroySession: vi.fn().mockResolvedValue(undefined),
  forkSession: vi.fn(),
  getMessages: vi.fn(),
  getSessionTree: vi.fn(),
  getState: vi.fn(),
  listProjectSessions: vi.fn().mockResolvedValue({ success: true }),
  onPush: vi.fn(() => () => {}),
  onStreamBatch: vi.fn(() => () => {}),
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
  useAppStore.setState({
    sessions: new Map(),
    activeSessionPath: null,
  });
  useAppStore.getState().addSession(parentSessionPath, '/repo');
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
  });
});
