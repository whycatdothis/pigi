// @vitest-environment jsdom
import { installSystemAppearance } from '../../testing/jsdomSetup';
import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import MinimalView from './minimalView';
import { analyzeTurns, buildTurns } from '../../lib/minimalTurns';
import type {
  AgentStatus,
  AssistantNode,
  ToolNode,
  TranscriptNode,
} from '../../state/transcriptController';

function view(nodes: TranscriptNode[], status: AgentStatus): React.JSX.Element {
  const turns = buildTurns(nodes);
  const analyses = analyzeTurns(turns, status);
  return <MinimalView turns={turns} analyses={analyses} onExpandDetails={vi.fn()} />;
}

function thinkingAssistant(): AssistantNode {
  return {
    id: 'assistant-1',
    role: 'assistant',
    text: '',
    thinking: 'weighing the options',
    isStreaming: true,
    messageStartedAt: 1_000,
  };
}

function runningBash(id: string, command: string): ToolNode {
  return {
    id,
    role: 'tool',
    toolCallId: `call-${id}`,
    name: 'bash',
    args: { command },
    status: 'running',
    output: '',
    isError: false,
    startedAt: 2_000,
  };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('a running tool shows as soon as thinking turns into text', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const thinking = thinkingAssistant();
  const rendered = render(view([thinking], 'streaming'));
  expect(screen.getByTestId('minimal-thinking')).toBeInTheDocument();

  const withText: AssistantNode = { ...thinking, text: 'Let me check the file.', revision: 1 };
  rendered.rerender(view([withText, runningBash('tool-1', 'ls -la')], 'tool_running'));

  expect(screen.queryByTestId('minimal-thinking')).not.toBeInTheDocument();
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('ls -la');
});

test('a new running tool is not paced behind an older row hidden by text', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const firstTool = runningBash('tool-1', 'first');
  const rendered = render(view([firstTool], 'tool_running'));
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('first');

  const explanation: AssistantNode = {
    id: 'assistant-1',
    role: 'assistant',
    text: 'The first check found the stale reader in the fallback path; the second check now verifies that the replacement row appears without waiting for a pacing timer.',
    thinking: '',
    isStreaming: false,
    messageStartedAt: 1_000,
  };
  rendered.rerender(view([{ ...firstTool, status: 'success' }, explanation], 'streaming'));
  expect(screen.queryByTestId('minimal-running-tool')).not.toBeInTheDocument();

  const secondTool = runningBash('tool-2', 'second');
  rendered.rerender(
    view([{ ...firstTool, status: 'success' }, explanation, secondTool], 'tool_running'),
  );

  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('second');
});

test('a visible activity row holds a new arrival for the minimum interval', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const first = runningBash('tool-1', 'first');
  const rendered = render(view([first], 'tool_running'));
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('first');

  const second = runningBash('tool-2', 'second');
  rendered.rerender(view([first, second], 'tool_running'));
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('first');

  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('second');
});

test('a parked activity is flushed when its visible row gets hidden', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const first = runningBash('tool-1', 'first');
  const rendered = render(view([first], 'tool_running'));

  const second = runningBash('tool-2', 'second');
  rendered.rerender(view([first, second], 'tool_running'));
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('first');

  const explanation: AssistantNode = {
    id: 'assistant-1',
    role: 'assistant',
    text: 'The first check found the stale reader in the fallback path; the second check now verifies that the replacement row appears without waiting for a pacing timer.',
    thinking: '',
    isStreaming: false,
    messageStartedAt: 1_000,
  };
  rendered.rerender(view([first, explanation, second], 'tool_running'));

  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('second');
});

test('expanded details do not park new activity behind the hidden feed row', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const first = runningBash('tool-1', 'first');
  const rendered = render(view([first], 'tool_running'));
  fireEvent.click(screen.getByTestId('minimal-timer-row'));
  expect(screen.getByTestId('minimal-details')).toBeInTheDocument();

  const second = runningBash('tool-2', 'second');
  rendered.rerender(view([first, second], 'tool_running'));
  fireEvent.click(screen.getByTestId('minimal-timer-row'));

  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('second');
});

test('a parked activity that stopped running is not promoted when its timer fires', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const first = runningBash('tool-1', 'first');
  const rendered = render(view([first], 'tool_running'));

  const second = runningBash('tool-2', 'second');
  rendered.rerender(view([first, second], 'tool_running'));
  rendered.rerender(view([first, { ...second, status: 'success' }], 'tool_running'));

  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('first');
});

test('a stopped pending activity is dropped when the visible row gets hidden', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const first = runningBash('tool-1', 'first');
  const rendered = render(view([first], 'tool_running'));

  const second = runningBash('tool-2', 'second');
  rendered.rerender(view([first, second], 'tool_running'));

  const explanation: AssistantNode = {
    id: 'assistant-1',
    role: 'assistant',
    text: 'The first check found the stale reader in the fallback path; the second check now verifies that the replacement row appears without waiting for a pacing timer.',
    thinking: '',
    isStreaming: false,
    messageStartedAt: 1_000,
  };
  rendered.rerender(view([first, explanation, { ...second, status: 'success' }], 'tool_running'));

  expect(screen.queryByTestId('minimal-running-tool')).not.toBeInTheDocument();
});

test('pacing starts when details collapse makes the feed visible', () => {
  installSystemAppearance({ dark: false });
  vi.useFakeTimers();

  const first = runningBash('tool-1', 'first');
  const rendered = render(view([first], 'tool_running'));
  fireEvent.click(screen.getByTestId('minimal-timer-row'));
  const second = runningBash('tool-2', 'second');
  rendered.rerender(view([first, second], 'tool_running'));
  fireEvent.click(screen.getByTestId('minimal-timer-row'));
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('second');

  const third = runningBash('tool-3', 'third');
  rendered.rerender(view([first, second, third], 'tool_running'));
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('second');

  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(screen.getByTestId('minimal-running-tool')).toHaveTextContent('third');
});
