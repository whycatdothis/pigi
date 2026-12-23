import { describe, expect, it } from 'vitest';
import type { PiSessionInfo } from '../../../shared/ipcContract';
import type { SessionEntry } from '../state/appStore';
import { getProjectSessions } from './projectSessions';

const PROJECT = '/repo';

function listed(overrides: Partial<PiSessionInfo> & { path: string }): PiSessionInfo {
  return {
    id: overrides.path,
    cwd: PROJECT,
    created: new Date(1000).toISOString(),
    modified: new Date(2000).toISOString(),
    messageCount: 1,
    firstMessage: 'hi',
    ...overrides,
  };
}

function entry(overrides: Partial<SessionEntry> & { sessionPath: string }): SessionEntry {
  return {
    persistedSessionId: '',
    status: 'idle',
    title: 'New chat',
    cwd: PROJECT,
    createdAt: new Date(1000).toISOString(),
    model: null,
    thinkingLevel: null,
    contextUsage: null,
    autoCompactionEnabled: false,
    messageCount: 0,
    error: null,
    ...overrides,
  };
}

describe('getProjectSessions', () => {
  it('leaves side chats out of the sidebar list, listed or live', () => {
    const sideChatMarker = { parentSessionPath: '/repo/main.jsonl', index: 1, startedAt: '' };
    const sessions = getProjectSessions(
      PROJECT,
      {
        [PROJECT]: [
          listed({ path: '/repo/main.jsonl' }),
          listed({ path: '/repo/main-sidechat1.jsonl', sideChat: sideChatMarker }),
        ],
      },
      new Map([
        [
          '/repo/main-sidechat1.jsonl',
          entry({ sessionPath: '/repo/main-sidechat1.jsonl', sideChat: sideChatMarker }),
        ],
        ['/repo/new.jsonl', entry({ sessionPath: '/repo/new.jsonl' })],
      ]),
    );
    expect(sessions.map((session) => session.path)).toEqual([
      '/repo/new.jsonl',
      '/repo/main.jsonl',
    ]);
  });
});
