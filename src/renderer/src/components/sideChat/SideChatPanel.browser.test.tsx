import { beforeEach, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import SideChatPanel from './SideChatPanel';
import { MessageActionsContext } from '../message/messageActions';
import {
  abort,
  clearQueue,
  getGitBranch,
  getHomeDir,
  listGitBranches,
  pickDirectory,
} from '../../services/piAgentClient';
import '../../assets/main.css';

const transcript = vi.hoisted(() => ({
  nodes: [] as unknown[],
  status: 'idle' as 'idle' | 'streaming',
  queuedSteering: [] as string[],
  queuedFollowUp: [] as string[],
}));

function filledNodes(): unknown[] {
  return Array.from({ length: 30 }, (_, index) => [
    {
      id: `user-${index}`,
      role: 'user',
      text: `Question ${index}: ${'x'.repeat(160)}`,
      sentAt: 1000 + index * 2,
    },
    {
      id: `assistant-${index}`,
      role: 'assistant',
      text: `Answer ${index}: ${'y'.repeat(240)}`,
      thinking: '',
      isStreaming: false,
    },
  ]).flat();
}

vi.mock('../../hooks/useTranscript', () => ({
  useTranscript: () => ({
    state: {
      nodes: transcript.nodes,
      status: transcript.status,
      activeAssistantId: null,
      activeToolCallId: null,
      queuedSteering: transcript.queuedSteering,
      queuedFollowUp: transcript.queuedFollowUp,
      isCompacting: false,
      compactionQueue: [],
    },
    controller: { current: null },
  }),
  ensureTranscriptSession: () => ({
    addCompactionMessage: vi.fn(),
    addUserMessage: vi.fn(),
  }),
  getTranscriptController: () => ({
    state: {
      queuedSteering: [],
      queuedFollowUp: [],
    },
  }),
}));

vi.mock('../../services/piAgentClient', () => ({
  abort: vi.fn().mockResolvedValue(undefined),
  clearQueue: vi.fn().mockResolvedValue({ steering: [], followUp: [] }),
  followUp: vi.fn().mockResolvedValue(undefined),
  getGitBranch: vi.fn().mockResolvedValue({ success: true, branch: 'main', detached: false }),
  getHomeDir: vi.fn(() => '/home/tester'),
  getModelCatalog: vi.fn().mockResolvedValue({ models: [] }),
  getSessionOptions: vi.fn().mockResolvedValue({ models: [], thinkingLevels: [], skills: [] }),
  getState: vi.fn().mockResolvedValue({ model: null, thinkingLevel: null }),
  listGitBranches: vi.fn().mockResolvedValue({ success: true, branches: [] }),
  onModelCatalogUpdated: vi.fn(() => () => {}),
  pickDirectory: vi.fn().mockResolvedValue({ success: true, path: null }),
  prompt: vi.fn().mockResolvedValue(undefined),
  refreshModelCatalog: vi.fn().mockResolvedValue({ models: [] }),
  setModel: vi.fn().mockResolvedValue(undefined),
  setThinkingLevel: vi.fn().mockResolvedValue(undefined),
  steer: vi.fn().mockResolvedValue(undefined),
  switchGitBranch: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('../tabs/PanelWorkspaceContext', () => ({
  usePanelWorkspace: () => ({
    sessionPath: '/sessions/main.jsonl',
    activeCwd: '/repo',
    projects: [{ path: '/repo', name: 'repo' }],
    onOpenFile: vi.fn(),
  }),
}));

function sideChat(active = true): React.JSX.Element {
  return (
    <div className="flex h-[480px] flex-col">
      <SideChatPanel sessionPath="/sessions/side.jsonl" active={active} />
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getGitBranch).mockResolvedValue({ success: true, branch: 'main', detached: false });
  vi.mocked(getHomeDir).mockReturnValue('/home/tester');
  vi.mocked(listGitBranches).mockResolvedValue({ success: true, branches: [] });
  vi.mocked(pickDirectory).mockResolvedValue({ success: true, path: null });
  vi.mocked(clearQueue).mockResolvedValue({ steering: [], followUp: [] });
  transcript.nodes = [];
  transcript.status = 'idle';
  transcript.queuedSteering = [];
  transcript.queuedFollowUp = [];
});

test('shows a forked-context placeholder until the first new message', async () => {
  transcript.nodes = [];
  const screen = await render(sideChat());
  expect(screen.container.textContent).toContain('Full context, fresh start.');
  expect(screen.container.textContent).toContain(
    'Ask a follow-up — it already knows the conversation.',
  );

  transcript.nodes = filledNodes();
  await screen.rerender(sideChat());
  expect(screen.container.textContent).not.toContain('Full context, fresh start.');
});

test('scrolls a populated side chat transcript inside its panel', async () => {
  transcript.nodes = filledNodes();
  await render(sideChat());
  const list = document.querySelector<HTMLElement>(
    '[data-testid="side-chat-panel"] [data-testid="message-list"]',
  );
  expect(list).not.toBeNull();
  if (!list) throw new Error('side chat message list missing');

  await expect.poll(() => list.scrollHeight > list.clientHeight).toBe(true);
  list.scrollTop = 120;
  expect(list.scrollTop).toBe(120);
});

test('shows the Working bar and queued bars while streaming, and Edit restores the message', async () => {
  transcript.status = 'streaming';
  transcript.queuedSteering = ['steer me'];
  transcript.queuedFollowUp = ['follow me'];
  vi.mocked(clearQueue).mockResolvedValue({
    steering: [{ message: 'steer me', attachments: [] }],
    followUp: [{ message: 'follow me', attachments: [] }],
  });
  const screen = await render(sideChat());
  expect(screen.container.textContent).toContain('Working...');
  expect(screen.container.textContent).toContain('steer me');
  expect(screen.container.textContent).toContain('follow me');

  const editButtons = [...screen.container.querySelectorAll('button')].filter(
    (button) => button.textContent === 'Edit',
  );
  expect(editButtons).toHaveLength(2);
  await userEvent.click(editButtons[0]);
  await expect
    .poll(() => document.querySelector('[data-testid=chat-composer]')?.textContent)
    .toContain('steer me');
});

test('the directory button lists workspace projects in a side chat', async () => {
  const screen = await render(sideChat());
  const button = screen.container.querySelector<HTMLButtonElement>(
    'button[aria-label="directory"]',
  );
  if (!button) throw new Error('no directory button');
  await userEvent.click(button);
  await expect
    .poll(() =>
      [...document.querySelectorAll('[data-testid="directory-picker"] [role="option"]')].map(
        (row) => row.textContent,
      ),
    )
    .toEqual(['repo']);
});

test('shows the real git branch for the side chat cwd', async () => {
  const screen = await render(sideChat());
  await expect.poll(() => screen.container.textContent).toContain('main');
  expect(screen.container.textContent).not.toContain('Not git repo');
});

test('Escape in an active side chat aborts only its own session', async () => {
  transcript.status = 'streaming';
  await render(sideChat(true));
  const composer = document.querySelector<HTMLElement>('[data-testid=chat-composer]');
  if (!composer) throw new Error('no composer');
  await userEvent.click(composer);
  await userEvent.keyboard('{Escape}');
  await expect.poll(() => vi.mocked(abort).mock.calls).toEqual([['/sessions/side.jsonl']]);
});

test('Escape in an inactive side chat does nothing', async () => {
  transcript.status = 'streaming';
  await render(sideChat(false));
  const composer = document.querySelector<HTMLElement>('[data-testid=chat-composer]');
  if (!composer) throw new Error('no composer');
  await userEvent.click(composer);
  await userEvent.keyboard('{Escape}');
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(abort).not.toHaveBeenCalled();
});

test('side chat message actions do not target the main session', async () => {
  transcript.nodes = [
    {
      id: 'user-1',
      role: 'user',
      text: 'hello',
      sentAt: 1000,
      sdkTimestamp: 1000,
    },
  ];
  const actions = {
    onTree: vi.fn(),
    onFork: vi.fn(),
    onEdit: vi.fn(),
    disabledReason: null,
  };
  const screen = await render(
    <MessageActionsContext.Provider value={actions}>{sideChat()}</MessageActionsContext.Provider>,
  );
  expect(screen.container.querySelector('button[aria-label="Edit message"]')).toBeNull();
  expect(
    screen.container.querySelector('button[aria-label="Fork this msg in new session"]'),
  ).toBeNull();
});
