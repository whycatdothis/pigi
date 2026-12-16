import { expect, test } from 'vitest';
import { analyzeTurn, buildTurns, shouldShowIntro } from './minimalTurns';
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
  const currentMsg = latestAssistantMessage(turn, analysis.intro);
  return buildCollapsedRows(turn, analysis, shouldShowIntro(analysis), currentMsg);
}

function textRows(rows: CollapsedRow[]): Array<{ id: string; variant: string }> {
  return rows.flatMap((row) =>
    row.kind === 'text' ? [{ id: row.node.id, variant: row.variant }] : [],
  );
}

test('an intro stays hidden behind tools and the newest message stays the live slot', () => {
  const intro = assistant({ text: 'Let me look.', stopReason: 'toolUse' });
  const call = tool('t1', 2_000);
  const answer = assistant({ text: 'Fixed it.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), intro, call, answer]);

  expect(textRows(rows)).toEqual([{ id: answer.id, variant: 'current' }]);
});

test('an earlier run that ended by stopping keeps its text as a conclusion', () => {
  const first = assistant({ text: 'Implemented the fix.', stopReason: 'stop' });
  const call = tool('t1', 2_000);
  const followUp = assistant({ text: 'Now verifying.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), first, call, followUp]);

  expect(textRows(rows)).toEqual([
    { id: first.id, variant: 'conclusion' },
    { id: followUp.id, variant: 'current' },
  ]);
});

test('toolUse narration is never promoted to a conclusion', () => {
  const narration = assistant({ text: 'Let me check the file.', stopReason: 'toolUse' });
  const call = tool('t1', 2_000);
  const answer = assistant({ text: 'Done.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), narration, call, answer]);

  expect(textRows(rows)).toEqual([{ id: answer.id, variant: 'current' }]);
});

test('a finished turn with no visible text falls back to its last words', () => {
  const only = assistant({ text: '明白，逐个运行。', stopReason: 'toolUse' });
  const rows = rowsFor([user('go'), only, tool('t1', 2_000)]);

  expect(textRows(rows)).toEqual([{ id: only.id, variant: 'fallback' }]);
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

test('an active turn keeps an earlier conclusion while the newest text streams', () => {
  const first = assistant({ text: 'Round one done.', stopReason: 'stop' });
  const streamed = assistant({ text: 'Round two…', isStreaming: true });
  const rows = rowsFor(
    [user('go'), tool('t0', 1_500), first, tool('t1', 2_000), streamed],
    'streaming',
  );

  expect(textRows(rows)).toEqual([
    { id: first.id, variant: 'conclusion' },
    { id: streamed.id, variant: 'current' },
  ]);
});

test('a length-truncated message closes its run like a stop', () => {
  const first = assistant({ text: 'Cut off here', stopReason: 'length' });
  const next = assistant({ text: 'Continuing.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), first, tool('t1', 2_000), next]);

  expect(textRows(rows)).toEqual([
    { id: first.id, variant: 'conclusion' },
    { id: next.id, variant: 'current' },
  ]);
});

test('later text rows carry the spacing flag; the first one does not', () => {
  const first = assistant({ text: 'Round one.', stopReason: 'stop' });
  const followUp = assistant({ text: 'Round two.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), tool('t0', 1_500), first, tool('t1', 2_000), followUp]);

  expect(rows.map((row) => (row.kind === 'text' ? row.spaced : null))).toEqual([false, true]);
});

test('an error-only message occupies the live slot and the turn still falls back', () => {
  const failed = assistant({ text: '', stopReason: 'error', errorMessage: 'Provider failed' });
  const rows = rowsFor([user('go'), tool('t1', 2_000), failed]);

  expect(textRows(rows)).toEqual([{ id: failed.id, variant: 'current' }]);
  expect(rows.map((row) => row.kind)).toEqual(['tool', 'text']);
});

test('an abort mid-tool still shows the words the turn never got to finish with', () => {
  const narration = assistant({ text: 'Let me look.', stopReason: 'toolUse' });
  const call = tool('t1', 2_000, 'cancelled');
  const aborted = assistant({ text: '', stopReason: 'aborted', errorMessage: 'Request aborted' });
  const rows = rowsFor([user('go'), narration, call, aborted]);

  expect(textRows(rows)).toEqual([
    { id: narration.id, variant: 'fallback' },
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
  const first = assistant({ text: 'Round one.', stopReason: 'stop' });
  const marker: TranscriptNode = {
    id: 'sys-1',
    role: 'system',
    kind: 'compaction',
    text: 'Context compacted',
    isLoading: false,
    continuesUserTurn: true,
  };
  const second = assistant({ text: 'Round two.', stopReason: 'stop' });
  const rows = rowsFor([user('go'), first, marker, tool('t1', 2_000), second]);

  expect(rows.map((row) => (row.kind === 'text' ? row.variant : row.kind))).toEqual([
    'conclusion',
    'system',
    'current',
  ]);
});
