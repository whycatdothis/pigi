import { expect, test } from 'vitest';
import { analyzeTurn, buildTurns } from './minimalTurns';
import { buildCollapsedRows, latestAssistantMessage, type CollapsedRow } from './minimalRows';
import type {
  AgentStatus,
  AssistantNode,
  ToolNode,
  TranscriptNode,
  UserNode,
} from '../state/transcriptController';

function user(text: string, sentAt = 1_000): UserNode {
  return { id: `user-${text}`, role: 'user', text, sentAt };
}

function assistant(overrides: Partial<AssistantNode> & { text: string }): AssistantNode {
  return {
    id: `assistant-${overrides.text.slice(0, 12)}`,
    role: 'assistant',
    thinking: '',
    isStreaming: false,
    ...overrides,
  };
}

function tool(id: string, startedAt: number, status: ToolNode['status'] = 'success'): ToolNode {
  return {
    id,
    role: 'tool',
    toolCallId: `call-${id}`,
    name: 'bash',
    args: { command: 'ls' },
    status,
    output: '',
    isError: false,
    startedAt,
  };
}

function rowsFor(nodes: TranscriptNode[], status: AgentStatus = 'idle'): CollapsedRow[] {
  const turns = buildTurns(nodes);
  const turn = turns[turns.length - 1];
  const analysis = analyzeTurn(turn, status, true);
  const currentMsg = latestAssistantMessage(turn);
  return buildCollapsedRows(turn, analysis, currentMsg);
}

function textRows(rows: CollapsedRow[]): Array<{ id: string; variant: string }> {
  return rows.flatMap((row) =>
    row.kind === 'text' ? [{ id: row.node.id, variant: row.variant }] : [],
  );
}

test('every substantive text is kept in transcript order', () => {
  const plan = assistant({
    text: 'The bug is in the fallback logic: it keys on row count instead of words. I will fix it by checking for actual text content.',
    stopReason: 'toolUse',
  });
  const call = tool('t1', 2_000);
  const answer = assistant({ text: 'Fixed it.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), plan, call, answer]);

  expect(textRows(rows)).toEqual([
    { id: plan.id, variant: 'text' },
    { id: answer.id, variant: 'current' },
  ]);
});

test('short narration before a tool call is not kept', () => {
  const narration = assistant({ text: 'Let me check the file.', stopReason: 'toolUse' });
  const call = tool('t1', 2_000);
  const answer = assistant({ text: 'Done.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), narration, call, answer]);

  expect(textRows(rows)).toEqual([{ id: answer.id, variant: 'current' }]);
});

test('a 100-char text before a tool is dropped; 101 chars is kept', () => {
  const atBoundary = assistant({ text: 'x'.repeat(100), stopReason: 'toolUse' });
  const overBoundary = assistant({ text: 'y'.repeat(101), stopReason: 'toolUse' });
  const rows = rowsFor([
    user('go'),
    atBoundary,
    tool('t1', 2_000),
    overBoundary,
    tool('t2', 3_000),
  ]);

  expect(textRows(rows)).toEqual([{ id: overBoundary.id, variant: 'current' }]);
});

test('an abort mid-tool falls back to short narration when nothing else spoke', () => {
  const narration = assistant({ text: 'Let me look.', stopReason: 'toolUse' });
  const call = tool('t1', 2_000, 'cancelled');
  const aborted = assistant({ text: '', stopReason: 'aborted', errorMessage: 'Request aborted' });
  const rows = rowsFor([user('go'), narration, call, aborted]);

  expect(textRows(rows)).toEqual([
    { id: narration.id, variant: 'fallback' },
    { id: aborted.id, variant: 'current' },
  ]);
});

test('a short text with no tool after it still occupies the live slot', () => {
  const short = assistant({ text: 'OK, done.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), short]);

  expect(textRows(rows)).toEqual([{ id: short.id, variant: 'current' }]);
});

test('a long text before a tool call is kept — it is analysis, not narration', () => {
  const analysis = assistant({
    text: 'The root cause is the useMemo capturing a stale closure over the header JSX. Removing it fixes the collapse button.',
    stopReason: 'toolUse',
  });
  const call = tool('t1', 2_000);
  const answer = assistant({ text: 'Done.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), analysis, call, answer]);

  expect(textRows(rows)).toEqual([
    { id: analysis.id, variant: 'text' },
    { id: answer.id, variant: 'current' },
  ]);
});

test('a finished turn with no visible text falls back to its last activity', () => {
  const spacer = assistant({ text: '\n\n', stopReason: 'toolUse' });
  const rows = rowsFor([user('go'), spacer, tool('t1', 2_000)]);

  expect(textRows(rows)).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: 'tool', key: 't1' });
});

test('a steered or aborted turn with no text at all shows its last activity', () => {
  const first = tool('t1', 2_000);
  const last = tool('t2', 3_000);
  const rows = rowsFor([user('go'), first, last]);

  expect(textRows(rows)).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: 'tool', key: last.id });
});

test('an active turn does not freeze an activity row as a fallback', () => {
  const rows = rowsFor([user('go'), tool('t1', 2_000, 'running')], 'tool_running');

  expect(rows).toEqual([]);
});

test('an active turn keeps earlier texts while the newest streams', () => {
  const first = assistant({
    text: 'Round one done. The first approach failed because the ref was stale — it captured the initial DOM node and never updated. Switching to a callback ref that re-attaches on every render.',
    stopReason: 'stop',
  });
  const streamed = assistant({ text: 'Round two…', isStreaming: true });
  const rows = rowsFor(
    [user('go'), tool('t0', 1_500), first, tool('t1', 2_000), streamed],
    'streaming',
  );

  expect(textRows(rows)).toEqual([
    { id: first.id, variant: 'text' },
    { id: streamed.id, variant: 'current' },
  ]);
});

test('later text rows carry the spacing flag; the first one does not', () => {
  const first = assistant({
    text: 'Round one done. Found the issue in the collapse logic — the useMemo was capturing a stale closure. Fixed it.',
    stopReason: 'stop',
  });
  const followUp = assistant({
    text: 'Round two done. All checks pass now — typecheck, lint, and format are clean.',
    stopReason: 'stop',
  });
  const rows = rowsFor([user('go'), tool('t0', 1_500), first, tool('t1', 2_000), followUp]);

  expect(rows.map((row) => (row.kind === 'text' ? row.spaced : null))).toEqual([false, true]);
});

test('an error-only message occupies the live slot and the turn still falls back', () => {
  const failed = assistant({ text: '', stopReason: 'error', errorMessage: 'Provider failed' });
  const rows = rowsFor([user('go'), tool('t1', 2_000), failed]);

  expect(textRows(rows)).toEqual([{ id: failed.id, variant: 'current' }]);
  expect(rows.map((row) => row.kind)).toEqual(['tool', 'text']);
});

test('an abort mid-tool still shows the analysis the turn produced', () => {
  const analysis = assistant({
    text: 'The problem is the fallback keying on row count instead of actual words. Fixing it by checking for real text content instead.',
    stopReason: 'toolUse',
  });
  const call = tool('t1', 2_000, 'cancelled');
  const aborted = assistant({ text: '', stopReason: 'aborted', errorMessage: 'Request aborted' });
  const rows = rowsFor([user('go'), analysis, call, aborted]);

  expect(textRows(rows)).toEqual([
    { id: analysis.id, variant: 'text' },
    { id: aborted.id, variant: 'current' },
  ]);
});

test('an abort mid-tool with no words at all keeps its last activity', () => {
  const call = tool('t1', 2_000, 'cancelled');
  const aborted = assistant({ text: '', stopReason: 'aborted', errorMessage: 'Request aborted' });
  const rows = rowsFor([user('go'), call, aborted]);

  expect(rows.map((row) => (row.kind === 'text' ? row.variant : row.kind))).toEqual([
    'tool',
    'current',
  ]);
  expect(rows[0]).toMatchObject({ kind: 'tool', key: call.id });
});

test('blank spacer text is not words: the turn still falls back to its last activity', () => {
  const spacer = assistant({ text: '\n\n', stopReason: 'toolUse' });
  const call = tool('t1', 2_000, 'cancelled');
  const aborted = assistant({
    text: '',
    stopReason: 'error',
    errorMessage: 'This operation was aborted',
  });
  const rows = rowsFor([user('go'), spacer, call, aborted]);

  expect(textRows(rows)).toEqual([{ id: aborted.id, variant: 'current' }]);
  expect(rows[0]).toMatchObject({ kind: 'tool', key: call.id });
});

test('a pure system turn renders no fallback row', () => {
  const marker: TranscriptNode = {
    id: 'sys-1',
    role: 'system',
    kind: 'compaction',
    text: 'Context compacted',
    isLoading: false,
  };
  const rows = rowsFor([marker]);

  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: 'system', key: 'sys-1' });
});

test('an invented system marker keeps its transcript position between texts', () => {
  const first = assistant({
    text: 'Round one done. The compaction preserved the key context — the file list, the current branch, and the pending edits all survived intact. The summarization kept the essential decisions and dropped only the verbose tool output that no longer matters for the next step.',
    stopReason: 'stop',
  });
  const marker: TranscriptNode = {
    id: 'sys-1',
    role: 'system',
    kind: 'compaction',
    text: 'Context compacted',
    isLoading: false,
    continuesUserTurn: true,
  };
  const second = assistant({
    text: 'Round two done. Continuing from the compacted state — the conversation history was summarized but the working set of files and the current task context are fully preserved. No information was lost in the compaction process and the agent can continue exactly where it left off.',
    stopReason: 'stop',
  });
  const rows = rowsFor([user('go'), first, marker, tool('t1', 2_000), second]);

  expect(rows.map((row) => (row.kind === 'text' ? row.variant : row.kind))).toEqual([
    'text',
    'system',
    'current',
  ]);
});
