import {
  type AgentStatus,
  type AssistantNode,
  type SystemNode,
  type ToolNode,
  type TranscriptNode,
  type UserNode,
} from '../state/transcriptController';
import { parseSlashCommand } from './slashCommands';
import { parseSkillBlock } from './skillBlock';
import { hasAssistantText } from './assistantText';

/**
 * Minimal view: transcript nodes are grouped into turns, one per user message.
 * Within a turn, the first text-bearing assistant message is the "intro" (rendered
 * above the working timer), the last one is the "summary" (rendered at the bottom).
 * Thinking-only assistant messages are skipped entirely.
 */

export interface MinimalTurn {
  id: string;
  /** Null only for a leading run of nodes without a preceding user message. */
  userNode: UserNode | null;
  /** Index of the user node in the displayNodes array (-1 when userNode is null).
   *  Used by the user-message minimap to locate this turn in the DOM. */
  userIndex: number;
  entries: TranscriptNode[];
}

export interface MinimalSystemItem {
  node: SystemNode;
  index: number;
}

export interface MinimalTurnAnalysis {
  intro: AssistantNode | null;
  summary: AssistantNode | null;
  /** Every text that closed a run inside the turn (`stop`/`length`), in order.
   *  A turn can hold several runs — a compaction continuation, a steered
   *  message, an extension re-prompt — and only the last one is `summary`;
   *  the earlier ones would otherwise vanish as middle narration. */
  conclusions: AssistantNode[];
  /** System markers pinned outside the activity feed; tools and narration
   *  flow through the feed instead. */
  items: MinimalSystemItem[];
  startAt: number | undefined;
  /** When the turn finished (last agent node end timestamp). */
  endAt: number | undefined;
  hasTools: boolean;
  isActive: boolean;
}

/** Split a flat node list into logical per-user-message turns. A system
 *  marker joins the current user turn only when its event explicitly says it
 *  occurred during that run; manual/idle compaction remains standalone. */
export function buildTurns(nodes: TranscriptNode[]): MinimalTurn[] {
  return buildTurnsInto(nodes).map(reuseTurn);
}

/**
 * A turn whose entries are unchanged keeps its object across rebuilds. Every
 * streaming batch rewrites the tail of the last turn and nothing else, so this
 * is what lets `TurnSection`'s memo and the analysis cache hit for history.
 */
const cachedTurns = new WeakMap<TranscriptNode, CachedTurn>();

interface CachedTurn {
  turn: MinimalTurn;
  entries: TranscriptNode[];
  userIndex: number;
  revisions: number;
}

function sameEntries(left: readonly TranscriptNode[], right: readonly TranscriptNode[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

/**
 * Assistant nodes are mutated in place — streaming text, message_end — and the
 * controller bumps `revision` for that (see readGrouping.ts, which caches on the
 * same contract). Reference equality alone would freeze a streaming turn.
 * Summed over the turn: the bump can land on an entry a later tool node left
 * behind, not only on the last one.
 */
function entryRevisions(entries: readonly TranscriptNode[]): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.role === 'assistant') total += entry.revision ?? 0;
  }
  return total;
}

function reuseTurn(turn: MinimalTurn): MinimalTurn {
  // A user node starts exactly one turn; so does the first entry of a
  // preamble turn. `userIndex` is in the key because prepending hydrated
  // history shifts every index without touching any entry.
  const start = turn.userNode ?? turn.entries[0];
  if (start) {
    const revisions = entryRevisions(turn.entries);
    const cached = cachedTurns.get(start);
    if (
      cached &&
      cached.userIndex === turn.userIndex &&
      cached.revisions === revisions &&
      sameEntries(cached.entries, turn.entries)
    ) {
      return cached.turn;
    }
    cachedTurns.set(start, {
      turn,
      entries: turn.entries,
      userIndex: turn.userIndex,
      revisions,
    });
  }
  return turn;
}

function buildTurnsInto(nodes: TranscriptNode[]): MinimalTurn[] {
  const turns: MinimalTurn[] = [];
  let currentUserTurn: MinimalTurn | null = null;
  let currentPreambleTurn: MinimalTurn | null = null;
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (node.role === 'user') {
      currentUserTurn = { id: node.id, userNode: node, userIndex: index, entries: [] };
      currentPreambleTurn = null;
      turns.push(currentUserTurn);
    } else if (node.role !== 'system' && currentUserTurn) {
      currentUserTurn.entries.push(node);
    } else if (node.role === 'system' && currentUserTurn && node.continuesUserTurn) {
      currentUserTurn.entries.push(node);
    } else if (node.role === 'system') {
      currentUserTurn = null;
      currentPreambleTurn = null;
      turns.push({ id: `pre-${node.id}`, userNode: null, userIndex: -1, entries: [node] });
    } else if (currentPreambleTurn) {
      currentPreambleTurn.entries.push(node);
    } else {
      currentPreambleTurn = {
        id: `pre-${node.id}`,
        userNode: null,
        userIndex: -1,
        entries: [node],
      };
      turns.push(currentPreambleTurn);
    }
  }
  return turns;
}

function getAssistantStart(node: AssistantNode): number | undefined {
  return node.messageStartedAt ?? node.thinkingStartedAt ?? node.messageEndedAt;
}

/** A prompt the SDK handles as a command/skill, not as ordinary agent input. */
function isCommandMessage(text: string): boolean {
  return parseSlashCommand(text) !== null || parseSkillBlock(text) !== null;
}

function getAssistantEnd(node: AssistantNode): number | undefined {
  // No fallback to the start timestamp: a live message that has not ended yet
  // (no message_end, no thinking end) must yield undefined so the timer keeps
  // ticking instead of freezing at zero.
  return node.messageEndedAt ?? node.thinkingEndedAt;
}

function getToolStart(node: ToolNode): number | undefined {
  return node.startedAt;
}

function getToolEnd(node: ToolNode): number | undefined {
  if (node.startedAt === undefined || node.durationMs === undefined) return undefined;
  return node.startedAt + node.durationMs;
}

/** Analyze a single turn for rendering. isLastTurn gates the live "active" flag. */
export function analyzeTurn(
  turn: MinimalTurn,
  sessionStatus: AgentStatus,
  isLastTurn: boolean,
): MinimalTurnAnalysis {
  const textEntries: Array<{ node: AssistantNode; index: number }> = [];
  const conclusions: AssistantNode[] = [];
  const items: MinimalSystemItem[] = [];
  let startAt: number | undefined;
  let endAt: number | undefined;
  let hasTools = false;
  let firstToolIndex = -1;
  let lastAgentNodeActive = false;

  for (let index = 0; index < turn.entries.length; index++) {
    const node = turn.entries[index];
    if (node.role === 'assistant') {
      if (hasAssistantText(node)) {
        textEntries.push({ node, index });
        // A message that ended by stopping is a run's closing words, not
        // middle narration — keep it even when a later run follows.
        if (node.stopReason === 'stop' || node.stopReason === 'length') {
          conclusions.push(node);
        }
      }
      startAt ??= getAssistantStart(node);
      // Keep the last defined end: a live final message has no end timestamp
      // yet, and overwriting with undefined would make the frozen timer jump
      // forward when message_end lands.
      endAt = getAssistantEnd(node) ?? endAt;
      if (node.isStreaming) {
        lastAgentNodeActive = true;
      }
    } else if (node.role === 'tool') {
      hasTools = true;
      if (firstToolIndex === -1) firstToolIndex = index;
      startAt ??= getToolStart(node);
      endAt = getToolEnd(node) ?? endAt;
      if (node.status === 'running') {
        lastAgentNodeActive = true;
      }
    }
  }

  // The intro is the turn's first text message, shown above the activity
  // area. When tools exist it must be their preamble (text before the first
  // tool); without tools the first text still occupies the intro slot (it
  // doubles as the summary when it is the turn's only text).
  const intro =
    firstToolIndex === -1 || (textEntries.length > 0 && textEntries[0].index < firstToolIndex)
      ? (textEntries[0]?.node ?? null)
      : null;
  // A user-less system-marker turn has no work to time — it must never count
  // as active (the streaming session would otherwise show it a working timer).
  const isPureSystemTurn =
    turn.entries.length > 0 && turn.entries.every((node) => node.role === 'system');

  // A turn with no agent nodes yet (user message just sent, agent_start pending)
  // counts as active while the session is streaming so the timer appears early.
  // 'error' is a sticky terminal status — it must not keep a dead turn active
  // (the timer would tick forever on a failed session).
  //
  // A slash command or a skill invocation is a prompt that may start no agent
  // work at all: an extension command can run for minutes on its own and never
  // produce a message. Until the agent produces a timestamp there is nothing to
  // time, so the working timer must not start from the prompt's own send time.
  const isCommandTurn = turn.userNode !== null && isCommandMessage(turn.userNode.text);
  const waitsForAgent = isCommandTurn && startAt === undefined;
  const isActive =
    !isPureSystemTurn &&
    isLastTurn &&
    !waitsForAgent &&
    (lastAgentNodeActive ||
      turn.entries.length === 0 ||
      sessionStatus === 'streaming' ||
      sessionStatus === 'tool_running');

  const lastTextEntry = textEntries[textEntries.length - 1];
  // Only the turn's FINAL text may occupy the summary slot, and it is only
  // known once the turn has ended (a streaming message may still turn out to
  // be middle narration — there is no earlier signal). A message whose
  // stopReason is 'toolUse' ended because a tool call followed — middle
  // narration by definition, never the summary.
  const summary =
    !isActive && lastTextEntry !== undefined && lastTextEntry.node.stopReason !== 'toolUse'
      ? lastTextEntry.node
      : null;

  // Error messages are not pinned: they take the currentMsg slot, where the
  // latest replaces the previous like normal assistant text.
  for (let index = 0; index < turn.entries.length; index++) {
    const node = turn.entries[index];
    if (node.role === 'system') {
      items.push({ node, index });
    }
  }

  return {
    intro,
    summary,
    conclusions,
    items,
    // Anchor the timer to when the user sent the message, not to when the
    // agent first started: agent_start may arrive seconds later (queueing,
    // session creation) and would otherwise reset the timer to 0s — most
    // visible when the run errors out immediately after starting. The agent
    // timestamps only serve as fallback for user-less turns, and a command
    // turn ignores the prompt's own send time entirely (see above).
    startAt: isCommandTurn ? startAt : (turn.userNode?.sentAt ?? startAt),
    endAt,
    hasTools,
    isActive,
  };
}

const cachedAnalyses = new WeakMap<
  MinimalTurn,
  { isLastTurn: boolean; statusKey: AgentStatus | null; analysis: MinimalTurnAnalysis }
>();

/**
 * Analyses for every turn, recomputing only the turns `buildTurns` had to
 * recreate. `sessionStatus` only reaches the analysis of the last turn (it
 * gates `isActive`), so history is cached without it — a status flip would
 * otherwise invalidate the whole transcript.
 */
export function analyzeTurns(
  turns: MinimalTurn[],
  sessionStatus: AgentStatus,
): MinimalTurnAnalysis[] {
  const lastIndex = turns.length - 1;
  return turns.map((turn, index) => {
    const isLastTurn = index === lastIndex;
    const cached = cachedAnalyses.get(turn);
    const statusKey = isLastTurn ? sessionStatus : null;
    if (cached && cached.isLastTurn === isLastTurn && cached.statusKey === statusKey) {
      return cached.analysis;
    }
    const analysis = analyzeTurn(turn, sessionStatus, isLastTurn);
    cachedAnalyses.set(turn, { isLastTurn, statusKey, analysis });
    return analysis;
  });
}

/** Whether a turn's intro slot renders: while it runs, or when its only text
 *  is also the summary and no tool flowed after it. */
export function shouldShowIntro(analysis: MinimalTurnAnalysis): boolean {
  return (
    analysis.intro !== null &&
    (analysis.isActive || (!analysis.hasTools && analysis.intro === analysis.summary))
  );
}

/** Whether the working timer + divider should be shown for a turn. */
export function shouldShowTimer(analysis: MinimalTurnAnalysis): boolean {
  if (analysis.isActive) return true;
  if (analysis.hasTools) return true;
  return (
    analysis.startAt !== undefined &&
    analysis.endAt !== undefined &&
    analysis.endAt > analysis.startAt
  );
}

/** When a finished run ended (its last message, before any compaction after it) and how long it took. */
export interface RunEnd {
  endedAt: number;
  durationMs: number;
}

/** The finished run a turn holds, and the node it ends on; null while it runs. */
export function turnRunEnd(
  turn: MinimalTurn,
  analysis: MinimalTurnAnalysis,
): (RunEnd & { node: TranscriptNode }) | null {
  const { startAt, endAt } = analysis;
  if (analysis.isActive || !turn.userNode || startAt === undefined || endAt === undefined) {
    return null;
  }
  const node = turn.entries.findLast((entry) => entry.role !== 'system');
  if (!node) return null;
  return { node, endedAt: endAt, durationMs: Math.max(0, endAt - startAt) };
}

/** Format elapsed milliseconds as "1m 20s" / "2h 5m" (whole seconds, floor). */
export function formatWorkingDuration(elapsedMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const hours = Math.floor(minutes / 60);
  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}
