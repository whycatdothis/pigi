import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import SideChatPanel from './SideChatPanel';
import '../../assets/main.css';

const transcript = vi.hoisted(() => ({ nodes: [] as unknown[] }));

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
      status: 'idle',
      activeAssistantId: null,
      activeToolCallId: null,
      queuedSteering: [],
      queuedFollowUp: [],
      isCompacting: false,
      compactionQueue: [],
    },
  }),
  ensureTranscriptSession: () => ({
    addCompactionMessage: vi.fn(),
    addUserMessage: vi.fn(),
  }),
}));

vi.mock('../../services/piAgentClient', () => ({
  abort: vi.fn().mockResolvedValue(undefined),
  followUp: vi.fn().mockResolvedValue(undefined),
  getModelCatalog: vi.fn().mockResolvedValue({ models: [] }),
  getSessionOptions: vi.fn().mockResolvedValue({ models: [], thinkingLevels: [], skills: [] }),
  getState: vi.fn().mockResolvedValue({ model: null, thinkingLevel: null }),
  onModelCatalogUpdated: vi.fn(() => () => {}),
  prompt: vi.fn().mockResolvedValue(undefined),
  refreshModelCatalog: vi.fn().mockResolvedValue({ models: [] }),
  setModel: vi.fn().mockResolvedValue(undefined),
  setThinkingLevel: vi.fn().mockResolvedValue(undefined),
  steer: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../tabs/PanelWorkspaceContext', () => ({
  usePanelWorkspace: () => ({
    sessionPath: '/sessions/main.jsonl',
    activeCwd: '/repo',
    onOpenFile: vi.fn(),
  }),
}));

vi.mock('../chatInput', () => ({
  default: () => <div className="h-24 shrink-0" />,
}));

function sideChat(): React.JSX.Element {
  return (
    <div className="flex h-[480px] flex-col">
      <SideChatPanel
        sessionPath="/sessions/side.jsonl"
        pendingInput={null}
        active
        onConsumePendingInput={vi.fn()}
      />
    </div>
  );
}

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
