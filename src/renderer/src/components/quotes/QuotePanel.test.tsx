// @vitest-environment jsdom
import '../../testing/jsdomSetup';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useAppStore } from '../../state/appStore';
import QuotePanel from './QuotePanel';

const SESSION_PATH = '/tmp/sessions/quotes.jsonl';
const SEND_SHORTCUT = { key: 'Enter', meta: true };

function renderPanel(
  active = true,
): ReturnType<typeof vi.fn<(message: string, targetSessionPath?: string) => Promise<void>>> {
  const onSend = vi
    .fn<(message: string, targetSessionPath?: string) => Promise<void>>()
    .mockResolvedValue(undefined);
  render(
    <QuotePanel
      sessionPath={SESSION_PATH}
      active={active}
      onSend={onSend}
      sendShortcut={SEND_SHORTCUT}
    />,
  );
  return onSend;
}

describe('QuotePanel send shortcut', () => {
  beforeEach(() => {
    useAppStore.setState({
      quotesBySession: new Map([[SESSION_PATH, [{ id: 'a', text: 'quoted', comment: '' }]]]),
      rightSidebarOpen: true,
      globalCommentBySession: new Map(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the shortcut on Send and sends the quotes while the sidebar is open', () => {
    useAppStore.setState({ platform: 'mac' });
    const onSend = renderPanel();
    const sendButton = screen.getByRole('button', { name: /^Send/ });
    expect(within(sendButton).getByLabelText('Enter')).toBeInTheDocument();
    expect(sendButton).toHaveTextContent('Send');
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(onSend).toHaveBeenCalledWith('Comments on quotes:\n1. > quoted', SESSION_PATH);
  });

  it('adds a global comment from the plus and sends it after the quotes', () => {
    const onSend = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Add global comment' }));
    const editor = screen.getByRole('textbox', { name: 'Quote comment' });
    fireEvent.change(editor, { target: { value: 'Overall fine.' } });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(screen.getByText('Overall fine.')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(onSend).toHaveBeenCalledWith(
      'Comments on quotes:\n1. > quoted\nGlobal comment:\nOverall fine.',
      SESSION_PATH,
    );
    expect(useAppStore.getState().globalCommentBySession.has(SESSION_PATH)).toBe(false);
  });

  it('keeps the global comment sendable after the last quote is deleted', () => {
    useAppStore.setState({ globalCommentBySession: new Map([[SESSION_PATH, 'Overall fine.']]) });
    const onSend = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Delete quote' }));
    expect(screen.getByText('Overall fine.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Send/ }));
    expect(onSend).toHaveBeenCalledWith('Global comment:\nOverall fine.', SESSION_PATH);
  });

  it('takes a global comment with no quotes and stays open after sending', async () => {
    useAppStore.setState({ quotesBySession: new Map() });
    const onSend = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Add global comment' }));
    const editor = screen.getByRole('textbox', { name: 'Quote comment' });
    fireEvent.change(editor, { target: { value: 'Look at the tests.' } });
    fireEvent.keyDown(editor, { key: 'Enter' });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Send/ }));
    });
    expect(onSend).toHaveBeenCalledWith('Global comment:\nLook at the tests.', SESSION_PATH);
    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
  });

  it('sends quotes added after the panel mounted', () => {
    // The shortcut handler is registered once, so it must read the current
    // quotes rather than the empty list the panel mounted with.
    useAppStore.setState({ quotesBySession: new Map() });
    const onSend = renderPanel();
    act(() => {
      useAppStore.setState({
        quotesBySession: new Map([[SESSION_PATH, [{ id: 'a', text: 'quoted', comment: '' }]]]),
      });
    });
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(onSend).toHaveBeenCalledWith('Comments on quotes:\n1. > quoted', SESSION_PATH);
  });

  it('sends a comment still open in an editor', () => {
    const onSend = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Add a comment...' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Quote comment' }), {
      target: { value: 'Typed, not saved.' },
    });
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(onSend).toHaveBeenCalledWith(
      'Comments on quotes:\n1. > quoted\nTyped, not saved.',
      SESSION_PATH,
    );
  });

  it('ignores the shortcut while inactive or on a plain Enter', () => {
    const onSend = renderPanel();
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    cleanup();
    const inactiveSend = renderPanel(false);
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(inactiveSend).not.toHaveBeenCalled();
  });

  it('sends once when two visible quote panels share a session', () => {
    const first = vi
      .fn<(message: string, targetSessionPath?: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    const second = vi
      .fn<(message: string, targetSessionPath?: string) => Promise<void>>()
      .mockResolvedValue(undefined);
    render(
      <>
        <QuotePanel sessionPath={SESSION_PATH} active onSend={first} sendShortcut={SEND_SHORTCUT} />
        <QuotePanel
          sessionPath={SESSION_PATH}
          active
          onSend={second}
          sendShortcut={SEND_SHORTCUT}
        />
      </>,
    );
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });
});

describe('QuotePanel side chat target', () => {
  const mainTitle = 'Fixing the tests';
  const sideChat = {
    path: '/tmp/sessions/side-1.jsonl',
    id: 'side-1',
    cwd: '/repo',
    name: 'Fixing the tests-sidechat1',
    parentSessionPath: SESSION_PATH,
    sideChat: {
      parentSessionPath: SESSION_PATH,
      index: 1,
      startedAt: new Date(2000).toISOString(),
    },
    created: new Date(1000).toISOString(),
    modified: new Date(2000).toISOString(),
    messageCount: 0,
    firstMessage: 'hi',
  };

  beforeEach(() => {
    useAppStore.setState({
      quotesBySession: new Map([[SESSION_PATH, [{ id: 'a', text: 'quoted', comment: '' }]]]),
      globalCommentBySession: new Map(),
      rightSidebarOpen: true,
      sessions: new Map(),
      projectSessions: { '/repo': [] },
    });
  });

  afterEach(cleanup);

  it('asks for the session before sending when the chat has side chats', async () => {
    useAppStore.setState({
      sessions: new Map([
        [
          SESSION_PATH,
          {
            sessionPath: SESSION_PATH,
            persistedSessionId: 'main',
            status: 'idle',
            title: mainTitle,
            cwd: '/repo',
            createdAt: new Date(1000).toISOString(),
            model: null,
            thinkingLevel: null,
            contextUsage: null,
            autoCompactionEnabled: false,
            messageCount: 0,
            error: null,
          },
        ],
      ]),
      projectSessions: { '/repo': [sideChat] },
    });
    const onSend = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /^Send/ }));
    expect(onSend).not.toHaveBeenCalled();

    expect(await screen.findByText('Main session')).toBeInTheDocument();
    expect(screen.getByText(mainTitle)).toBeInTheDocument();
    expect(screen.getByText('Side chat 1')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Side chat 1/ }));
    });
    expect(onSend).toHaveBeenCalledWith(
      'Comments on quotes:\n1. > quoted',
      '/tmp/sessions/side-1.jsonl',
    );
    expect(useAppStore.getState().quotesBySession.get(SESSION_PATH) ?? []).toEqual([]);
  });

  it('keeps the quotes while the target dialog waits', () => {
    useAppStore.setState({ projectSessions: { '/repo': [sideChat] } });
    renderPanel();
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(screen.getByText('Send quotes to')).toBeInTheDocument();
    expect(useAppStore.getState().quotesBySession.get(SESSION_PATH)).toHaveLength(1);
  });
});
