// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '../../testing/jsdomSetup';
import { defaultPanelTabsState } from '../../lib/panelTabs';
import { usePanelTabsStore } from '../../state/panelTabsStore';
import { useAppStore } from '../../state/appStore';
import PanelTabBar from './PanelTabBar';

beforeEach(() => {
  usePanelTabsStore.setState(defaultPanelTabsState());
  useAppStore.setState({ sessions: new Map() });
});

afterEach(cleanup);

function renderBar(
  side: 'left' | 'right',
  chat?: React.ComponentProps<typeof PanelTabBar>['chat'],
): { onNewTab: ReturnType<typeof vi.fn>; rerender: () => void } {
  const onNewTab = vi.fn();
  const { rerender } = render(<PanelTabBar side={side} chat={chat} onNewTab={onNewTab} />);
  return {
    onNewTab,
    rerender: () => rerender(<PanelTabBar side={side} chat={chat} onNewTab={onNewTab} />),
  };
}

describe('PanelTabBar', () => {
  it('labels a side chat tab with its session title', () => {
    useAppStore.getState().addSessionEntry({
      sessionPath: '/sessions/side.jsonl',
      persistedSessionId: '',
      status: 'idle',
      title: 'Main-sidechat1',
      cwd: '/repo',
      createdAt: '',
      model: null,
      thinkingLevel: null,
      contextUsage: null,
      autoCompactionEnabled: false,
      messageCount: 0,
      error: null,
    });
    usePanelTabsStore
      .getState()
      .addTab('sideChat', 'right', { sessionPath: '/sessions/side.jsonl' });
    render(<PanelTabBar side="right" onNewTab={vi.fn()} />);
    const tab = screen.getByRole('tab', { name: 'Main-sidechat1 tab' });
    expect(tab).toHaveAttribute('title', 'Main-sidechat1');
    expect(tab).toHaveTextContent('Main-sidechat1');
  });
  it('shows the chat activity only while another tab is open', () => {
    usePanelTabsStore.getState().addTab('files', 'left');
    usePanelTabsStore.getState().activateTab('chat');
    const chat = { title: 'Chat', activity: 'running' as const };
    const { rerender } = render(<PanelTabBar side="left" chat={chat} onNewTab={vi.fn()} />);
    expect(screen.queryByLabelText('Running')).toBeNull();

    rerender(<PanelTabBar side="left" chat={{ ...chat, activity: 'unread' }} onNewTab={vi.fn()} />);
    const files = screen.getByRole('tab', { name: 'Files tab' });
    fireEvent.click(files);
    expect(usePanelTabsStore.getState().activeTabBySide.left).not.toBe('chat');
    expect(screen.getByRole('status', { name: 'Finished' })).toBeInTheDocument();
  });

  it('keeps the chat tab wide without showing a keyboard shortcut', () => {
    renderBar('left', { title: 'Chat' });
    const chat = screen.getByRole('tab', { name: 'Chat tab' });
    expect(chat).toHaveClass('max-w-80');
    expect(chat.querySelector('kbd')).toBeNull();
  });

  it('renames the chat from a double-click on the Chat tab', () => {
    const onRename = vi.fn();
    renderBar('left', { title: 'Old title', renameTitle: 'Old title', onRename });
    const tab = screen.getByRole('tab', { name: 'Old title tab' });
    expect(tab).toHaveAttribute('title', 'Old title');
    fireEvent.doubleClick(tab);
    const input = screen.getByRole('textbox', { name: 'Rename chat' });
    expect(input).toHaveValue('Old title');
    fireEvent.change(input, { target: { value: 'New title' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledWith('New title');
    expect(screen.queryByRole('textbox', { name: 'Rename chat' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Old title tab' })).toHaveFocus();
  });

  it('keeps the draft while the typewriter title changes', () => {
    const { rerender } = render(
      <PanelTabBar
        side="left"
        chat={{ title: 'Old title', renameTitle: 'Old title', onRename: vi.fn() }}
        onNewTab={vi.fn()}
      />,
    );
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Old title tab' }));
    rerender(
      <PanelTabBar
        side="left"
        chat={{ title: 'Old title is typing', renameTitle: 'Old title', onRename: vi.fn() }}
        onNewTab={vi.fn()}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Rename chat' })).toHaveValue('Old title');
  });

  it('does not pull focus back after a blur commit', () => {
    render(
      <>
        <PanelTabBar
          side="left"
          chat={{ title: 'Old title', onRename: vi.fn() }}
          onNewTab={vi.fn()}
        />
        <button type="button">Other</button>
      </>,
    );
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Old title tab' }));
    const other = screen.getByRole('button', { name: 'Other' });
    act(() => other.focus());
    expect(other).toHaveFocus();
    expect(screen.queryByRole('textbox', { name: 'Rename chat' })).toBeNull();
  });

  it('leaves the title unchanged on Escape', () => {
    const onRename = vi.fn();
    renderBar('left', { title: 'Old title', renameTitle: 'Old title', onRename });
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Old title tab' }));
    const input = screen.getByRole('textbox', { name: 'Rename chat' });
    fireEvent.change(input, { target: { value: 'New title' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByRole('tab', { name: 'Old title tab' })).toHaveFocus();
  });

  it('moves tab activation with arrow keys and keeps close buttons out of the tab order', () => {
    usePanelTabsStore.getState().addTab('quote', 'right');
    usePanelTabsStore.getState().addTab('files', 'right');
    usePanelTabsStore.getState().addTab('git', 'right');
    render(<PanelTabBar side="right" onNewTab={vi.fn()} />);
    const quote = screen.getByRole('tab', { name: 'Quotes tab' });
    const files = screen.getByRole('tab', { name: 'Files tab' });
    expect(within(files).getByLabelText('Close Files tab')).toHaveAttribute('tabindex', '-1');
    quote.focus();
    fireEvent.keyDown(quote, { key: 'ArrowRight' });
    expect(usePanelTabsStore.getState().activeTabBySide.right).toBe(
      files.getAttribute('data-tab-id'),
    );
    expect(files).toHaveFocus();
    fireEvent.keyDown(files, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Git tab' })).toHaveFocus();
  });
});
