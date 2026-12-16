import { type AssistantNode, type ToolNode } from '../state/transcriptController';
import { hasAssistantText } from './assistantText';
import type { MinimalTurn, MinimalTurnAnalysis, MinimalSystemItem } from './minimalTurns';

/** One row of the collapsed minimal view, ordered by its transcript index. */
export type CollapsedRow =
  | { kind: 'system'; key: string; index: number; item: MinimalSystemItem }
  | {
      kind: 'text';
      key: string;
      index: number;
      node: AssistantNode;
      variant: 'intro' | 'conclusion' | 'current' | 'fallback';
      /** Extra top margin: any text row after the first shown one. */
      spaced: boolean;
    }
  | { kind: 'tool'; key: string; index: number; node: ToolNode };

/** The newest text-bearing message after the intro — the live message slot. */
export function latestAssistantMessage(
  turn: MinimalTurn,
  intro: AssistantNode | null,
): AssistantNode | null {
  let last: AssistantNode | null = null;
  for (const node of turn.entries) {
    if (
      node.role === 'assistant' &&
      (hasAssistantText(node) || node.errorMessage !== undefined) &&
      node !== intro
    ) {
      last = node;
    }
  }
  return last;
}

/**
 * The collapsed view's rows in transcript order: system markers, the intro,
 * every run-closing text (`conclusions`), the newest message — and, for a
 * finished turn that would otherwise show no words at all, a fallback: its last
 * words, or when it never spoke (steered away, aborted mid-tool), its frozen
 * last activity.
 */
export function buildCollapsedRows(
  turn: MinimalTurn,
  analysis: MinimalTurnAnalysis,
  showIntro: boolean,
  currentMsg: AssistantNode | null,
): CollapsedRow[] {
  const indexById = new Map(turn.entries.map((node, index) => [node.id, index]));
  const rows: CollapsedRow[] = [];
  const shownTexts = new Set<string>();
  const addText = (
    node: AssistantNode,
    variant: 'intro' | 'conclusion' | 'current' | 'fallback',
  ): void => {
    if (shownTexts.has(node.id)) return;
    shownTexts.add(node.id);
    rows.push({
      kind: 'text',
      key: node.id,
      index: indexById.get(node.id) ?? 0,
      node,
      variant,
      spaced: false,
    });
  };

  if (showIntro && analysis.intro) addText(analysis.intro, 'intro');
  if (currentMsg) addText(currentMsg, 'current');
  for (const node of analysis.conclusions) addText(node, 'conclusion');

  // An abort leaves an error-only node in the live slot, and a model that pads
  // its tool calls with a blank spacer leaves an empty-text one — neither is
  // the turn's words, and both would otherwise suppress the fallback.
  const showsWords = rows.some((row) => row.kind === 'text' && hasAssistantText(row.node));
  if (!analysis.isActive && !showsWords) {
    let lastText: AssistantNode | null = null;
    let lastTool: ToolNode | null = null;
    for (const node of turn.entries) {
      if (node.role === 'assistant' && hasAssistantText(node)) {
        lastText = node;
      } else if (node.role === 'tool') {
        lastTool = node;
      }
    }
    if (lastText) {
      addText(lastText, 'fallback');
    } else if (lastTool) {
      rows.push({
        kind: 'tool',
        key: lastTool.id,
        index: indexById.get(lastTool.id) ?? 0,
        node: lastTool,
      });
    }
  }

  for (const item of analysis.items) {
    rows.push({ kind: 'system', key: item.node.id, index: item.index, item });
  }
  rows.sort((left, right) => left.index - right.index);
  let textSeen = false;
  for (const row of rows) {
    if (row.kind !== 'text') continue;
    row.spaced = textSeen;
    textSeen = true;
  }
  return rows;
}
