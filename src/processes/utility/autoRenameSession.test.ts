import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentSessionEvent, AgentSessionRuntime } from '@earendil-works/pi-coding-agent';
import { generateSessionTitle } from './autoRename';
import { autoRenameOnce, resetAutoRename, suppressAutoRename } from './autoRenameSession';

vi.mock('./autoRename', () => ({ generateSessionTitle: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  resetAutoRename();
  vi.mocked(generateSessionTitle).mockResolvedValue('Generated title');
});

function runAutoRename(): {
  appendSessionInfo: ReturnType<typeof vi.fn>;
  push: ReturnType<typeof vi.fn>;
} {
  const appendSessionInfo = vi.fn();
  const push = vi.fn();
  const session = {
    model: { provider: 'openai' },
    sessionManager: { appendSessionInfo },
  } as unknown as AgentSessionRuntime['session'];
  const rt = { services: { modelRuntime: {} } } as unknown as AgentSessionRuntime;
  const event = {
    type: 'message_end',
    message: { role: 'user', content: 'hello' },
  } as unknown as AgentSessionEvent & { type: 'message_end' };
  autoRenameOnce(event, session, rt, push, () => true);
  return { appendSessionInfo, push };
}

describe('autoRenameOnce', () => {
  it('names a fresh session after its first user message', async () => {
    const { appendSessionInfo, push } = runAutoRename();
    await Promise.resolve();
    await Promise.resolve();
    expect(generateSessionTitle).toHaveBeenCalledOnce();
    expect(appendSessionInfo).toHaveBeenCalledWith('Generated title');
    expect(push).toHaveBeenCalledWith({
      type: 'auto_title',
      title: 'Generated title',
      cwd: process.cwd(),
    });
  });

  it('never renames after an explicit rename or a side chat title', async () => {
    suppressAutoRename();
    const { appendSessionInfo, push } = runAutoRename();
    await Promise.resolve();
    await Promise.resolve();
    expect(generateSessionTitle).not.toHaveBeenCalled();
    expect(appendSessionInfo).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
