// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../testing/jsdomSetup';
import type { PiSessionInfo } from '../../../../shared/ipcContract';
import { useAppStore } from '../../state/appStore';
import { defaultPanelTabsState } from '../../lib/panelTabs';
import { usePanelTabsStore } from '../../state/panelTabsStore';
import { openPreviousSideChats } from '../../services/sideChatSession';
import RightSidebar from './RightSidebar';

const parent = '/sessions/main.jsonl';

const createTab = vi.hoisted(() => vi.fn());

vi.mock('../tabs/PanelWorkspaceContext', () => ({
  usePanelWorkspace: () => ({
    sessionPath: parent,
    createTab,
  }),
}));

vi.mock('../tabs/PanelTabView', () => ({
  default: () => <div />,
}));

vi.mock('../../services/sideChatSession', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/sideChatSession')>();
  return { ...actual, openPreviousSideChats: vi.fn() };
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openPreviousSideChats).mockResolvedValue(undefined);
  usePanelTabsStore.setState(defaultPanelTabsState());
  useAppStore.setState({ projectSessions: {}, sessions: new Map(), rightSidebarOpen: true });
});

afterEach(cleanup);

function sideChatInfo(index: number): PiSessionInfo {
  return {
    path: `/sessions/side-${index}.jsonl`,
    id: `side-${index}`,
    cwd: '/repo',
    name: `Main-sidechat${index}`,
    parentSessionPath: parent,
    sideChat: {
      parentSessionPath: parent,
      index,
      startedAt: new Date(2000).toISOString(),
    },
    created: new Date(1000).toISOString(),
    modified: new Date(2000).toISOString(),
    messageCount: 0,
    firstMessage: 'hi',
  };
}

describe('RightSidebar side chat hint', () => {
  it('shows the open previous sidechats button when the active session has side chats', () => {
    useAppStore.setState({ projectSessions: { '/repo': [sideChatInfo(1)] } });
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'open previous sidechats' });
    fireEvent.click(button);
    expect(openPreviousSideChats).toHaveBeenCalledWith(parent);
  });

  it('hides the button once every attached side chat is already open and live', () => {
    useAppStore.setState({ projectSessions: { '/repo': [sideChatInfo(1), sideChatInfo(2)] } });
    useAppStore.getState().addSession('/sessions/side-1.jsonl', '/repo');
    useAppStore.getState().addSession('/sessions/side-2.jsonl', '/repo');
    usePanelTabsStore
      .getState()
      .addTab('sideChat', 'right', { sessionPath: '/sessions/side-1.jsonl' });
    usePanelTabsStore
      .getState()
      .addTab('sideChat', 'left', { sessionPath: '/sessions/side-2.jsonl' });
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'open previous sidechats' })).toBeNull();
  });

  it('shows the button again when an open side chat tab lost its live session', () => {
    useAppStore.setState({ projectSessions: { '/repo': [sideChatInfo(1)] } });
    usePanelTabsStore
      .getState()
      .addTab('sideChat', 'right', { sessionPath: '/sessions/side-1.jsonl' });
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'open previous sidechats' })).toBeInTheDocument();
  });

  it('hides the button when the active session has no side chats', () => {
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'open previous sidechats' })).toBeNull();
  });
});

describe('RightSidebar header controls', () => {
  it('toggles the sidebar from its own right edge', () => {
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Toggle right sidebar' }));
    expect(useAppStore.getState().rightSidebarOpen).toBe(false);
  });

  it('opens the four width presets on click and applies the one clicked', async () => {
    const onSelectSplit = vi.fn();
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={onSelectSplit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Split width' }));

    for (const label of [
      'Left 2/3, right 1/3',
      'Split evenly',
      'Left 1/3, right 2/3',
      'Right full width',
    ]) {
      expect(await screen.findByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/\S/);

    fireEvent.click(screen.getByRole('button', { name: 'Left 1/3, right 2/3' }));
    expect(onSelectSplit).toHaveBeenCalledWith(2 / 3);
  });
});

describe('RightSidebar empty state', () => {
  it('offers a button for every tab type and opens the one clicked', () => {
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={vi.fn()} />);
    for (const label of ['Terminal', 'Files', 'Git', 'Side chat', 'Quotes']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    expect(createTab).toHaveBeenCalledWith('right', 'files');
  });

  it('drops the buttons once a tab is open', () => {
    usePanelTabsStore.getState().addTab('files', 'right');
    render(<RightSidebar contentRef={{ current: null }} onSelectSplit={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Files' })).toBeNull();
  });
});
