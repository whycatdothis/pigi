import type { CodemodeToolDetails, EditToolDetails } from '@earendil-works/pi-coding-agent';
import type {
  CacheWarmEntry,
  PromptAttachment,
  PromptInput,
  StreamBatch,
} from '../../../shared/ipcContract';
import { sanitizeUserPromptForDisplay } from '../../../shared/chatAttachments';

/**
 * Transcript state for a single session: turns SDK lifecycle events, stream
 * batches, and hydrated session messages into TranscriptNode[] plus agent status.
 *
 * Stream batches are already throttled by the utility process. Notifying React per batch keeps
 * the rendered layout measurable without rendering on every token event.
 */

export interface UserNode {
  id: string;
  role: 'user';
  text: string;
  sentAt: number;
  /** User-typed text before attachment plumbing was stripped, for draft replay. */
  promptText?: string;
  /** Image preview sources (data: or local-file: URLs) shown above the bubble. */
  imageSources?: string[];
  /** Attached file paths shown as chips below the bubble. */
  filePaths?: string[];
  /** Clipboard files inlined without a path, shown as chips below the bubble. */
  inlineFileNames?: string[];
  /** Payload of an optimistic message that has not reached the session yet. */
  promptAttachments?: PromptAttachment[];
  /** `message.timestamp` from the SDK. The session tree dialog resolves a
   *  transcript row back to its entry id by matching this timestamp, because
   *  entry ids never reach the transcript. */
  sdkTimestamp?: number;
}

export interface AssistantNode {
  id: string;
  role: 'assistant';
  text: string;
  thinking: string;
  /** Incremented on every in-place mutation (streaming deltas, finalize,
   *  thinking timestamps). The node's object identity stays stable across
   *  streaming updates, so renderer-side identity caches must compare this
   *  field to detect content changes. */
  revision?: number;
  model?: string;
  provider?: string;
  stopReason?: string;
  errorMessage?: string;
  isStreaming: boolean;
  /** The message start time, once the message is known to think. */
  thinkingStartedAt?: number;
  /** Set when thinking ends (text starts, a tool call starts, or the message finalizes) */
  thinkingEndedAt?: number;
  /** Timestamp of the assistant message_start event (streaming sessions) */
  messageStartedAt?: number;
  /** Timestamp of the assistant message_end event (streaming sessions) or the
   *  message timestamp for hydrated messages */
  messageEndedAt?: number;
  /** `message.timestamp` from the SDK (see UserNode.sdkTimestamp). */
  sdkTimestamp?: number;
  /** The message requested tool calls, so it is not a safe stop for tree
   *  navigation and gets no tree/fork buttons. */
  hasToolCalls?: boolean;
}

/** What a tool result carries beyond its text: a diff for `edit`, the nested
 *  calls and truncation path for `codemode`. */
export type ToolResultDetails = EditToolDetails | CodemodeToolDetails;

export interface ToolNode {
  id: string;
  role: 'tool';
  toolCallId: string;
  name: string;
  args: unknown;
  status: 'running' | 'success' | 'error' | 'cancelled';
  output: string;
  isError: boolean;
  startedAt?: number;
  durationMs?: number;
  details?: ToolResultDetails;
}

export interface SystemNode {
  id: string;
  role: 'system';
  text: string;
  isLoading?: boolean;
  /** This visual marker occurred inside an active user turn and must not
   *  become a logical turn boundary (for example, automatic compaction). */
  continuesUserTurn?: boolean;
  /** Which marker this is; `compaction` and `compactionCount` render as the
   *  centred rule, `branch` as a collapsible card, `custom` as a message an
   *  extension injected, and `cacheWarm` as the default notice bubble plus its
   *  explanation. */
  kind?: 'branch' | 'custom' | 'cacheWarm' | 'compaction' | 'compactionCount';
  /** Long-form body (the branch summary or the injected message's text). */
  detail?: string;
  /** Images an injected message carried, as data URLs. */
  imageSources?: string[];
}

export type TranscriptNode = UserNode | AssistantNode | ToolNode | SystemNode;

interface UserMessageOptions {
  imageSources?: string[];
  filePaths?: string[];
  inlineFileNames?: string[];
  promptAttachments?: PromptAttachment[];
}

import type { AgentStatus } from './appStore';

export type { AgentStatus };

function isToolNode(node: TranscriptNode): node is ToolNode {
  return node.role === 'tool';
}

/**
 * The node a call id names. Scanned from the end: the streaming tool is the
 * newest node, and every batch used to walk the whole transcript from the top.
 */
function findToolNodeByCallId(
  nodes: TranscriptNode[],
  toolCallId: string,
): { node: ToolNode; index: number } | undefined {
  for (let index = nodes.length - 1; index >= 0; index--) {
    const node = nodes[index];
    if (isToolNode(node) && node.toolCallId === toolCallId) {
      return { node, index };
    }
  }
  return undefined;
}

/**
 * Details are whatever the tool returned, so only the tool that owns a shape may
 * read it: an extension's `{ calls }` is not a codemode result.
 */
function hasDetails(node: ToolNode): node is ToolNode & { details: ToolResultDetails } {
  return typeof node.details === 'object' && node.details !== null;
}

/** The `edit` diff, when this tool result carries one. */
export function getEditDiffDetails(node: ToolNode): EditToolDetails | undefined {
  if (node.name !== 'edit' || !hasDetails(node) || !('diff' in node.details)) return undefined;
  return node.details;
}

/** The `codemode` script's nested calls, when this tool result carries them. */
export function getCodemodeDetails(node: ToolNode): CodemodeToolDetails | undefined {
  if (node.name !== 'codemode' || !hasDetails(node) || !('calls' in node.details)) return undefined;
  return node.details;
}

export function getToolArgs(node: ToolNode): Record<string, unknown> | undefined {
  if (node.args && typeof node.args === 'object' && !Array.isArray(node.args)) {
    return node.args as Record<string, unknown>;
  }
  return undefined;
}

/**
 * A prompt-cache refresh the SDK ran in the background while a long tool run
 * kept the conversation idle. The node id is the session entry's id, so the
 * live marker and the hydrated one for the same refresh are one node.
 */
const CACHE_WARMED_TEXT = 'Cache warmed';

function createCacheWarmNode(id: string): SystemNode {
  return {
    id,
    role: 'system',
    kind: 'cacheWarm',
    text: CACHE_WARMED_TEXT,
    continuesUserTurn: true,
  };
}

export interface TranscriptState {
  nodes: TranscriptNode[];
  status: AgentStatus;
  activeAssistantId: string | null;
  activeToolCallId: string | null;
  queuedSteering: string[];
  queuedFollowUp: string[];
  isCompacting: boolean;
  compactionQueue: Array<{
    text: string;
    mode: 'steer' | 'followUp';
    attachments?: PromptAttachment[];
  }>;
}

// SDK events as they arrive over the port in PiPush { type: 'event', event }; only the fields used here.
interface SdkMessageStart {
  type: 'message_start';
  message: {
    id?: string;
    role?: string;
    content?: unknown;
    timestamp?: number | string;
    /** Custom messages only: the extension that injected it. */
    customType?: string;
    /** Custom messages only: false means hidden entirely. */
    display?: boolean;
  };
}
interface SdkMessageUpdate {
  type: 'message_update';
  message: {
    id?: string;
    role?: string;
    timestamp?: number | string;
    content?: Array<{ type: string; id?: string; name?: string; arguments?: unknown }>;
  };
  assistantMessageEvent: {
    type: string;
    delta?: string;
    contentIndex?: number;
    content?: string;
    toolCall?: { id?: string; name?: string; arguments?: unknown };
    partial?: unknown;
    reason?: string;
    message?: unknown;
    error?: unknown;
  };
}
interface SdkMessageEnd {
  type: 'message_end';
  message: {
    id?: string;
    role?: string;
    content?: unknown[];
    stopReason?: string;
    errorMessage?: string;
    timestamp?: number | string;
    model?: { name?: string; provider?: string };
  };
}
interface SdkToolExecStart {
  type: 'tool_execution_start';
  toolCallId: string;
  toolName: string;
  args: unknown;
}
interface SdkToolExecUpdate {
  type: 'tool_execution_update';
  toolCallId: string;
  toolName: string;
  args: unknown;
  partialResult: unknown;
}
interface SdkToolExecEnd {
  type: 'tool_execution_end';
  toolCallId: string;
  toolName: string;
  result: unknown;
  isError: boolean;
}

type Listener = () => void;

let nodeIdCounter = 0;
function nextNodeId(): string {
  return `node-${++nodeIdCounter}`;
}

type CompactionReplayCallback = (
  sessionId: string,
  queue: Array<{ text: string; mode: 'steer' | 'followUp'; attachments?: PromptAttachment[] }>,
) => void;

export class TranscriptController {
  private _state: TranscriptState = {
    nodes: [],
    status: 'idle',
    activeAssistantId: null,
    activeToolCallId: null,
    queuedSteering: [],
    queuedFollowUp: [],
    isCompacting: false,
    compactionQueue: [],
  };

  private listeners = new Set<Listener>();
  private renderScheduled = false;
  private renderTimer: ReturnType<typeof setTimeout> | null = null;
  private lastRenderAt = 0;
  private static readonly MIN_RENDER_INTERVAL_MS = 16;
  private _compactionReplayCallback: CompactionReplayCallback | null = null;
  private _sessionId: string | null = null;
  /** Whether the next message_start is the prompt that opened this agent run.
   *  The SDK emits agent_start before the prompt's message_start. A custom
   *  message arriving while this is true opened the run; one that arrives
   *  later was steered into it. (A continuation run can re-emit a queued steer
   *  as its first prompt, which reads as an opener; that only changes how the
   *  minimal view groups the card.) */
  private _runPromptPending = false;

  /** Register a callback that fires when compaction ends with queued messages to replay. */
  setCompactionReplayCallback(sessionId: string, callback: CompactionReplayCallback): void {
    this._sessionId = sessionId;
    this._compactionReplayCallback = callback;
  }

  get state(): TranscriptState {
    return this._state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private scheduleRender(): void {
    if (this.renderScheduled) return;
    this.renderScheduled = true;
    const elapsed = performance.now() - this.lastRenderAt;
    const delay = Math.max(0, TranscriptController.MIN_RENDER_INTERVAL_MS - elapsed);
    this.renderTimer = setTimeout(() => {
      this.renderTimer = null;
      this.renderScheduled = false;
      this.lastRenderAt = performance.now();
      this.notify();
    }, delay);
  }

  private setState(partial: Partial<TranscriptState>): void {
    this._state = { ...this._state, ...partial };
    this.scheduleRender();
  }

  setStatus(status: AgentStatus): void {
    if (this._state.status === status) {
      return;
    }
    if (status === 'idle') {
      this.finalizeCurrent();
      this.setState({
        status,
        activeAssistantId: null,
        activeToolCallId: null,
      });
    } else {
      this.setState({ status });
    }
  }

  private findNode<T extends TranscriptNode>(id: string): T | undefined {
    return this._state.nodes.find((n) => n.id === id) as T | undefined;
  }

  private getActiveAssistant(): AssistantNode | undefined {
    if (!this._state.activeAssistantId) return undefined;
    return this.findNode<AssistantNode>(this._state.activeAssistantId);
  }

  // From getMessages on session_ready or session switch.
  hydrate(
    messages: unknown[],
    compactionCount?: number,
    cacheWarmEntries: CacheWarmEntry[] = [],
  ): void {
    this._optimisticUserMessages.clear();
    this._runPromptPending = false;
    const nodes = this.createNodesFromMessages(messages, cacheWarmEntries);

    // A transcript that ends on a compaction rule shows the total there rather
    // than two lines about the same events.
    if (compactionCount && compactionCount > 0) {
      const tally = `Compacted ${compactionCount} time${compactionCount !== 1 ? 's' : ''}`;
      const lastNode = nodes[nodes.length - 1];
      if (lastNode?.role === 'system' && lastNode.kind === 'compaction') {
        nodes[nodes.length - 1] = { ...lastNode, kind: 'compactionCount', text: tally };
      } else {
        nodes.push({
          id: nextNodeId(),
          role: 'system',
          kind: 'compactionCount',
          text: tally,
          isLoading: false,
        });
      }
    }

    this._state = {
      nodes,
      status: 'idle',
      activeAssistantId: null,
      activeToolCallId: null,
      queuedSteering: [],
      queuedFollowUp: [],
      isCompacting: false,
      compactionQueue: [],
    };
    this.notify();
  }

  mergeHydratedMessages(messages: unknown[], cacheWarmEntries: CacheWarmEntry[] = []): void {
    const hydratedNodes = this.createNodesFromMessages(messages, cacheWarmEntries);
    const currentNodes = this._state.nodes;
    // Keyed instead of compared pairwise: a resumed 1,000-node session used to
    // run n×m comparisons, each joining the user node's file paths again.
    const seen = new Set(currentNodes.flatMap(duplicateKeys));
    const missingHistoricalNodes = hydratedNodes.filter(
      (node) => !duplicateKeys(node).some((key) => seen.has(key)),
    );

    if (missingHistoricalNodes.length === 0) {
      return;
    }

    this.setState({ nodes: [...missingHistoricalNodes, ...currentNodes] });
  }

  private createNodesFromMessages(
    messages: unknown[],
    cacheWarmEntries: CacheWarmEntry[] = [],
  ): TranscriptNode[] {
    const nodes: TranscriptNode[] = [];
    const toolCalls = new Map<string, { name: string; args: unknown; startedAt?: number }>();

    // Cache refreshes are placed by timestamp: the SDK appends them between
    // the messages they happened after, so a hydrated marker lands where the
    // money was spent instead of at the end of the transcript.
    const cacheWarmMarkers = cacheWarmEntries
      .flatMap((entry) => {
        const at = tryNormalizeTimestamp(entry.timestamp);
        return at === undefined ? [] : [{ id: entry.id, at }];
      })
      .sort((left, right) => left.at - right.at);
    let nextCacheWarmMarker = 0;
    const insertCacheWarmMarkers = (upTo: number): void => {
      while (
        nextCacheWarmMarker < cacheWarmMarkers.length &&
        cacheWarmMarkers[nextCacheWarmMarker].at <= upTo
      ) {
        nodes.push(createCacheWarmNode(cacheWarmMarkers[nextCacheWarmMarker].id));
        nextCacheWarmMarker += 1;
      }
    };

    // Pi SDK places compactionSummary at messages[0]. Extract its timestamp so we can
    // insert the visual marker between pre-compaction kept messages and post-compaction
    // messages instead of at the top (where it scrolls out of view).
    const firstMessage = messages[0] as { role?: string; timestamp?: number | string } | undefined;
    const compactionTimestamp =
      firstMessage?.role === 'compactionSummary'
        ? tryNormalizeTimestamp(firstMessage.timestamp)
        : undefined;
    let compactionInserted = false;

    for (const rawMessage of messages) {
      // SDK messages are untyped; runtime shape check
      const parsed = rawMessage as {
        id?: string;
        role?: string;
        content?: unknown;
        summary?: string;
        model?: { name?: string; provider?: string };
        timestamp?: number | string;
        /** Outer persistence timestamp (ISO string), attached by utility
         *  process from the session branch entry. */
        pigiPersistedAt?: string;
        stopReason?: string;
        errorMessage?: string;
        /** Custom messages only. */
        customType?: string;
        display?: boolean;
      };
      if (!parsed.role) continue;

      const messageTimestamp = tryNormalizeTimestamp(parsed.timestamp);

      // The marker goes at the first message newer than the compaction: the
      // boundary between kept pre-compaction messages and later ones.
      if (
        compactionTimestamp !== undefined &&
        !compactionInserted &&
        parsed.role !== 'compactionSummary'
      ) {
        if (messageTimestamp !== undefined && messageTimestamp > compactionTimestamp) {
          nodes.push({
            id: nextNodeId(),
            role: 'system',
            kind: 'compaction',
            text: 'Context compacted',
            isLoading: false,
            continuesUserTurn: parsed.role !== 'user',
          });
          compactionInserted = true;
        }
      }

      // After the compaction marker: a refresh is always newer than the
      // compaction whose kept messages it followed.
      if (messageTimestamp !== undefined) {
        insertCacheWarmMarkers(messageTimestamp);
      }

      switch (parsed.role) {
        case 'user': {
          const { text, imageSources, filePaths, inlineFileNames } = extractUserContent(
            parsed.content,
          );
          nodes.push({
            id: parsed.id || nextNodeId(),
            role: 'user',
            text,
            sentAt: normalizeTimestamp(parsed.timestamp),
            sdkTimestamp: tryNormalizeTimestamp(parsed.timestamp),
            imageSources: imageSources.length > 0 ? imageSources : undefined,
            filePaths: filePaths.length > 0 ? filePaths : undefined,
            inlineFileNames: inlineFileNames.length > 0 ? inlineFileNames : undefined,
          });
          break;
        }
        case 'assistant': {
          const {
            text,
            thinking,
            toolCalls: assistantToolCalls,
            errorMessage: contentError,
          } = extractAssistantContent(Array.isArray(parsed.content) ? parsed.content : undefined);
          const assistantError = parsed.errorMessage || contentError;
          const assistantTimestamp = tryNormalizeTimestamp(parsed.timestamp);
          const persistedAt = tryNormalizeTimestamp(parsed.pigiPersistedAt);
          for (const toolCall of assistantToolCalls) {
            toolCalls.set(toolCall.id, {
              name: toolCall.name,
              args: toolCall.args,
              startedAt: assistantTimestamp,
            });
          }
          if (text || thinking || assistantError) {
            const node: AssistantNode = {
              id: parsed.id || nextNodeId(),
              role: 'assistant',
              text,
              thinking,
              model: parsed.model?.name,
              provider: parsed.model?.provider,
              stopReason: parsed.stopReason,
              errorMessage: assistantError,
              isStreaming: false,
              thinkingStartedAt: thinking ? assistantTimestamp : undefined,
              thinkingEndedAt: thinking ? persistedAt : undefined,
              messageStartedAt: assistantTimestamp,
              messageEndedAt: persistedAt ?? assistantTimestamp,
              sdkTimestamp: assistantTimestamp,
              hasToolCalls: assistantToolCalls.length > 0,
            };
            nodes.push(node);
          }
          break;
        }
        case 'toolResult': {
          // SDK tool result messages have additional fields
          const toolMessage = rawMessage as {
            id?: string;
            toolCallId?: string;
            toolName?: string;
            content?: unknown[];
            isError?: boolean;
            timestamp?: number | string;
            details?: ToolResultDetails;
          };
          const call = toolMessage.toolCallId ? toolCalls.get(toolMessage.toolCallId) : undefined;
          const completedAt = tryNormalizeTimestamp(toolMessage.timestamp);
          const output = extractText(toolMessage.content);
          nodes.push({
            id: toolMessage.id || nextNodeId(),
            role: 'tool',
            toolCallId: toolMessage.toolCallId || '',
            name: toolMessage.toolName || call?.name || 'unknown',
            args: call?.args,
            status: toolMessage.isError ? 'error' : 'success',
            output,
            isError: toolMessage.isError || false,
            startedAt: call?.startedAt,
            durationMs: getElapsedMs(call?.startedAt, completedAt),
            details: toolMessage.details,
          });
          break;
        }
        case 'branchSummary': {
          const summary = parsed.summary ?? '';
          if (summary) {
            nodes.push({
              id: nextNodeId(),
              role: 'system',
              kind: 'branch',
              text: 'Branch summary',
              detail: summary,
              isLoading: false,
            });
          }
          break;
        }
        case 'custom': {
          if (parsed.display === false) break;
          // An extension sets its own customType and shapes its own content, and
          // the entry keeps no record of whether it was a steer or a new turn,
          // so a reloaded session treats every one of them as a turn boundary.
          // The live path knows (see message_start).
          const node = createCustomSystemNode(parsed.content, parsed.customType, false);
          if (node) nodes.push(node);
          break;
        }
        case 'compactionSummary':
          // Handled above via compactionTimestamp.
          break;
      }
    }

    // Fallback: compaction was the last thing that happened (no post-compaction messages).
    if (compactionTimestamp !== undefined && !compactionInserted) {
      nodes.push({
        id: nextNodeId(),
        role: 'system',
        kind: 'compaction',
        text: 'Context compacted',
        isLoading: false,
      });
    }

    // Refreshes newer than the last message still belong at the end.
    insertCacheWarmMarkers(Number.POSITIVE_INFINITY);

    return nodes;
  }

  reset(): void {
    this._optimisticUserMessages.clear();
    this._runPromptPending = false;
    if (this.renderTimer) {
      clearTimeout(this.renderTimer);
      this.renderTimer = null;
      this.renderScheduled = false;
    }
    this._state = {
      nodes: [],
      status: 'idle',
      activeAssistantId: null,
      activeToolCallId: null,
      queuedSteering: [],
      queuedFollowUp: [],
      isCompacting: false,
      compactionQueue: [],
    };
    this.notify();
  }

  /** Show a persistent error message in the transcript (e.g., session creation failed). */
  setError(message: string): void {
    const nodes = this._state.nodes;
    // Error pushes can arrive in bursts (quota/auth failures during one
    // prompt) — update the existing error node instead of stacking copies.
    const last = nodes[nodes.length - 1];
    if (last?.role === 'assistant' && last.errorMessage && !last.isStreaming) {
      this.setState({
        nodes: [...nodes.slice(0, -1), { ...last, errorMessage: message }],
        status: 'error',
      });
      return;
    }
    const node: AssistantNode = {
      id: nextNodeId(),
      role: 'assistant',
      text: '',
      thinking: '',
      errorMessage: message,
      isStreaming: false,
    };
    this.setState({ nodes: [...nodes, node], status: 'error' });
  }

  private _optimisticUserMessages = new Map<string, number>();

  /** Queue a message sent during compaction for replay after compaction ends. */
  addCompactionMessage(
    text: string,
    mode: 'steer' | 'followUp',
    attachments?: PromptAttachment[],
  ): void {
    const updated = [
      ...this._state.compactionQueue,
      { text, mode, attachments: attachments?.length ? attachments : undefined },
    ];
    const steering =
      mode === 'steer' ? [...this._state.queuedSteering, text] : this._state.queuedSteering;
    const followUp =
      mode === 'followUp' ? [...this._state.queuedFollowUp, text] : this._state.queuedFollowUp;
    this.setState({ compactionQueue: updated, queuedSteering: steering, queuedFollowUp: followUp });
  }

  /**
   * Remove a compaction-queued message by type and index, returning its input.
   * Used when the user clicks "Edit" on a queued message during compaction.
   */
  removeCompactionMessage(type: 'steer' | 'followUp', index: number): PromptInput | undefined {
    let seen = 0;
    let queueIndex = -1;
    for (let i = 0; i < this._state.compactionQueue.length; i++) {
      if (this._state.compactionQueue[i].mode === type) {
        if (seen === index) {
          queueIndex = i;
          break;
        }
        seen++;
      }
    }
    if (queueIndex === -1) return undefined;
    const removed = this._state.compactionQueue[queueIndex];
    const updatedQueue = [
      ...this._state.compactionQueue.slice(0, queueIndex),
      ...this._state.compactionQueue.slice(queueIndex + 1),
    ];
    const steering = updatedQueue.filter((m) => m.mode === 'steer').map((m) => m.text);
    const followUp = updatedQueue.filter((m) => m.mode === 'followUp').map((m) => m.text);
    this.setState({
      compactionQueue: updatedQueue,
      queuedSteering: steering,
      queuedFollowUp: followUp,
    });
    return { message: removed.text, attachments: removed.attachments ?? [] };
  }

  clearCompactionQueue(): void {
    this.setState({ compactionQueue: [], queuedSteering: [], queuedFollowUp: [] });
  }

  // Optimistic user message (shown immediately before SDK echo)
  addUserMessage(text: string, options?: UserMessageOptions): void {
    const key = this.appendUserNode(text, options);
    this._optimisticUserMessages.set(key, (this._optimisticUserMessages.get(key) ?? 0) + 1);
  }

  /** Append a user node and return its display text, the optimistic-echo key. */
  private appendUserNode(text: string, options?: UserMessageOptions): string {
    // Same sanitizing as message_start so the optimistic key matches the echo.
    const split = sanitizeUserPromptForDisplay(text);
    const filePaths = options?.filePaths ?? split.filePaths;
    // Path-less clipboard files are inlined into the prompt by the utility, so
    // the optimistic bubble derives their chips from the attachment payload.
    const inlineFileNames =
      options?.inlineFileNames ??
      (options?.promptAttachments ?? [])
        .filter((attachment) => attachment.kind === 'file' && !attachment.path)
        .map((attachment) => attachment.name);
    const node: UserNode = {
      id: nextNodeId(),
      role: 'user',
      text: split.text,
      sentAt: Date.now(),
      promptText: text === split.text ? undefined : text,
      imageSources: options?.imageSources?.length ? options.imageSources : undefined,
      filePaths: filePaths.length > 0 ? filePaths : undefined,
      inlineFileNames: inlineFileNames.length > 0 ? inlineFileNames : undefined,
      promptAttachments: options?.promptAttachments?.length ? options.promptAttachments : undefined,
    };
    this.setState({ nodes: [...this._state.nodes, node] });
    return split.text;
  }

  /** Remove the last user message node (used when aborting a buffered prompt). */
  removeLastUserMessage(): void {
    const nodes = this._state.nodes;
    for (let i = nodes.length - 1; i >= 0; i--) {
      if (nodes[i].role === 'user') {
        const text = (nodes[i] as UserNode).text;
        const count = this._optimisticUserMessages.get(text);
        if (count && count > 0) {
          if (count === 1) {
            this._optimisticUserMessages.delete(text);
          } else {
            this._optimisticUserMessages.set(text, count - 1);
          }
        }
        const updated = [...nodes];
        updated.splice(i, 1);
        this.setState({ nodes: updated });
        return;
      }
    }
  }

  private _hasOptimisticUserMessage(text: string): boolean {
    const count = this._optimisticUserMessages.get(text);
    if (count && count > 0) {
      if (count === 1) {
        this._optimisticUserMessages.delete(text);
      } else {
        this._optimisticUserMessages.set(text, count - 1);
      }
      return true;
    }
    return false;
  }

  /**
   * Record the SDK message timestamp on the newest user node. Optimistic user
   * nodes are created before the SDK echoes the message, so the timestamp is
   * only known from `message_start`.
   */
  private stampLastUserMessage(timestamp: number | string | undefined): void {
    const sdkTimestamp = tryNormalizeTimestamp(timestamp);
    if (sdkTimestamp === undefined) return;
    for (let index = this._state.nodes.length - 1; index >= 0; index--) {
      const node = this._state.nodes[index];
      if (node.role !== 'user') continue;
      if (node.sdkTimestamp === undefined) {
        const nodes = [...this._state.nodes];
        nodes[index] = { ...node, sdkTimestamp };
        this.setState({ nodes });
      }
      return;
    }
  }

  /** True while an agent run owns the transcript, so an event arriving now
   *  belongs to the current user turn instead of starting a new one. */
  private isRunActive(): boolean {
    return (
      this._state.status === 'streaming' ||
      this._state.status === 'tool_running' ||
      this._state.activeAssistantId !== null ||
      this._state.activeToolCallId !== null
    );
  }

  processEvent(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return;
    const event = raw as Record<string, unknown>;
    const type = String(event.type ?? '');
    switch (type) {
      case 'agent_start':
        this._runPromptPending = true;
        this.setState({ status: 'streaming' });
        break;

      case 'agent_end':
        // agent_end closes one core agent pass, but the SDK may immediately
        // compact and continue within the same prompt. Keep the logical turn
        // active until agent_settled marks the true post-processing boundary.
        this.finalizeCurrent();
        this.setState({
          activeAssistantId: null,
          activeToolCallId: null,
        });
        break;

      case 'agent_settled':
        this._runPromptPending = false;
        this.finalizeCurrent();
        // An extension can start a compaction from its agent_settled handler,
        // so compaction_start may arrive first. Keep the compaction busy state
        // and its queued messages until compaction_end.
        if (this._state.isCompacting) {
          this.setState({ activeAssistantId: null, activeToolCallId: null });
          break;
        }
        this.setState({
          status: 'idle',
          activeAssistantId: null,
          activeToolCallId: null,
          queuedSteering: [],
          queuedFollowUp: [],
        });
        break;

      case 'turn_start':
        this.setState({ status: 'streaming' });
        break;

      case 'message_start': {
        const startEvent = raw as SdkMessageStart;
        const startMessage = startEvent.message;
        // Only the first message of an agent run is its prompt; a custom
        // message that arrives later was steered into the running turn.
        const opensAgentRun = this._runPromptPending;
        this._runPromptPending = false;
        if (startMessage?.role === 'custom') {
          if (startMessage.display === false) break;
          // A delivery that opens the run starts a turn. One that arrives into
          // a running turn is a steer and stays inside it; one injected while
          // the agent is idle is its own turn, so `opensAgentRun` alone is not
          // the answer (sendCustomMessage without triggerTurn emits only
          // message_start/message_end).
          const node = createCustomSystemNode(
            startMessage.content,
            startMessage.customType,
            !opensAgentRun && this.isRunActive(),
          );
          if (node) this.setState({ nodes: [...this._state.nodes, node] });
          break;
        }
        if (startMessage?.role === 'user') {
          const { text, imageSources, filePaths, inlineFileNames } = extractUserContent(
            startMessage.content,
          );
          const hasContent =
            text || imageSources.length > 0 || filePaths.length > 0 || inlineFileNames.length > 0;
          if (hasContent && !this._hasOptimisticUserMessage(text)) {
            this.appendUserNode(text, { imageSources, filePaths, inlineFileNames });
          }
          this.stampLastUserMessage(startMessage.timestamp);
        } else if (startMessage?.role === 'assistant' && !this._state.activeAssistantId) {
          this.createAssistantNode(startMessage.id, startMessage.timestamp);
        }
        break;
      }

      case 'message_update':
        this.handleMessageUpdate(raw as SdkMessageUpdate);
        break;

      case 'message_end':
        this.handleMessageEnd(raw as SdkMessageEnd);
        break;

      case 'tool_execution_start':
        this.handleToolStart(raw as SdkToolExecStart);
        break;

      case 'tool_execution_update':
        this.handleToolUpdate(raw as SdkToolExecUpdate);
        break;

      case 'tool_execution_end':
        this.handleToolEnd(raw as SdkToolExecEnd);
        break;

      case 'entry_appended': {
        // The SDK appends a usage entry every time it refreshed the prompt
        // cache in the background; the transcript shows one marker per refresh.
        const entry = event.entry as { type?: string; kind?: string; id?: string } | undefined;
        if (entry?.type === 'usage' && entry.kind === 'cache_warm' && entry.id) {
          this.setState({ nodes: [...this._state.nodes, createCacheWarmNode(entry.id)] });
        }
        break;
      }

      case 'compaction_start': {
        const compactionEvent = event as { reason?: string };
        const latestNode = this._state.nodes[this._state.nodes.length - 1];
        // Utility marks every compaction busy before forwarding this event, so
        // status alone cannot distinguish idle `/compact` from automatic
        // post-agent compaction. The SDK reason is authoritative for manual.
        const continuesUserTurn =
          compactionEvent.reason !== 'manual' &&
          (latestNode?.role === 'user' || this.isRunActive());
        this.setState({
          status: 'streaming',
          isCompacting: true,
          compactionQueue: [],
          queuedSteering: [],
          queuedFollowUp: [],
        });
        this.addCompactionNode(continuesUserTurn);
        break;
      }

      case 'compaction_end': {
        const compactionEvent = event as { aborted?: boolean; errorMessage?: string };
        this.finalizeCompactionNode(compactionEvent.aborted, compactionEvent.errorMessage);
        this.setState({ isCompacting: false });

        // Uses the sessionId captured at callback registration, not the active
        // session, because the user may switch sessions during compaction.
        if (
          this._compactionReplayCallback &&
          this._sessionId &&
          this._state.compactionQueue.length > 0
        ) {
          const queue = [...this._state.compactionQueue];
          this.clearCompactionQueue();
          this._compactionReplayCallback(this._sessionId, queue);
        }
        break;
      }

      case 'queue_update': {
        if (typeof event !== 'object' || event === null) break;
        const newSteering: string[] = Array.isArray(event.steering) ? event.steering : [];
        const newFollowUp: string[] = Array.isArray(event.followUp) ? event.followUp : [];
        // Delivered messages leave the queue right before their message_start,
        // which adds the user bubble with its images.
        this.setState({
          queuedSteering: newSteering,
          queuedFollowUp: newFollowUp,
        });
        break;
      }

      default:
        break;
    }
  }

  /**
   * Apply a stream batch. The utility process flushes at animation-frame cadence, so
   * each batch can update React state and let the virtualizer measure real heights.
   */
  applyStreamBatch(
    batch: Pick<
      StreamBatch,
      | 'text'
      | 'thinking'
      | 'toolOutput'
      | 'toolOutputDelta'
      | 'toolDetails'
      | 'toolArgs'
      | 'toolArgsContentDelta'
    >,
  ): void {
    let changed = false;
    // A batch usually carries several updates for the same call (args, then
    // output); remember where each one is instead of rescanning per field.
    const toolIndexByCallId = new Map<string, number>();
    const locateTool = (toolCallId: string): { node: ToolNode; index: number } | undefined => {
      const known = toolIndexByCallId.get(toolCallId);
      if (known !== undefined) {
        const node = this._state.nodes[known];
        if (node && isToolNode(node) && node.toolCallId === toolCallId)
          return { node, index: known };
      }
      const found = findToolNodeByCallId(this._state.nodes, toolCallId);
      if (found) toolIndexByCallId.set(toolCallId, found.index);
      return found;
    };

    if (batch.text) {
      const assistant = this.getActiveAssistant();
      if (assistant && assistant.isStreaming) {
        this.markThinkingEnded(assistant);
        assistant.text += batch.text;
        this.bumpRevision(assistant);
        changed = true;
      }
    }

    if (batch.thinking) {
      const assistant = this.getActiveAssistant();
      if (assistant && assistant.isStreaming) {
        this.markThinkingStarted(assistant);
        assistant.thinking += batch.thinking;
        this.bumpRevision(assistant);
        changed = true;
      }
    }

    // Deltas first: a batch can carry a delta for one update and the whole
    // value for the next (an output that was truncated), and the whole value
    // is the newer one.
    if (batch.toolOutputDelta) {
      for (const [toolCallId, delta] of Object.entries(batch.toolOutputDelta)) {
        const found = locateTool(toolCallId);
        // A tail that arrives after the end event would grow the final result.
        if (found && delta && found.node.status === 'running') {
          this._state.nodes[found.index] = { ...found.node, output: found.node.output + delta };
          changed = true;
        }
      }
    }

    if (batch.toolOutput) {
      for (const [toolCallId, output] of Object.entries(batch.toolOutput)) {
        const found = locateTool(toolCallId);
        if (found) {
          this._state.nodes[found.index] = { ...found.node, output };
          changed = true;
        }
      }
    }

    if (batch.toolDetails) {
      for (const [toolCallId, raw] of Object.entries(batch.toolDetails)) {
        const details = extractToolResultDetails({ details: raw });
        const found = locateTool(toolCallId);
        if (found && details && found.node.status === 'running') {
          this._state.nodes[found.index] = { ...found.node, details };
          changed = true;
        }
      }
    }

    if (batch.toolArgsContentDelta) {
      for (const [toolCallId, delta] of Object.entries(batch.toolArgsContentDelta)) {
        const found = locateTool(toolCallId);
        if (!found || !delta || found.node.status !== 'running') continue;
        const existing = (found.node.args ?? {}) as Record<string, unknown>;
        const content = typeof existing.content === 'string' ? existing.content : '';
        this._state.nodes[found.index] = {
          ...found.node,
          args: { ...existing, content: content + delta },
        };
        changed = true;
      }
    }

    if (batch.toolArgs) {
      for (const [toolCallId, toolArgsEntry] of Object.entries(batch.toolArgs)) {
        const found = locateTool(toolCallId);
        if (found) {
          // Skip if tool already completed — final args came via toolcall_end push
          if (found.node.status !== 'running') continue;
          if (toolArgsEntry.name === 'edit') {
            // Edit: only merge path from streaming args, preserve existing args.
            // Utility sends { path } only (not full edits array) to reduce batch size.
            const { path } = toolArgsEntry.args;
            const existing = (found.node.args ?? {}) as Record<string, unknown>;
            this._state.nodes[found.index] = {
              ...found.node,
              args: { ...existing, path },
            };
            changed = true;
          } else {
            this._state.nodes[found.index] = { ...found.node, args: toolArgsEntry.args };
            changed = true;
          }
        }
      }
    }

    if (changed) {
      this.setState({ nodes: [...this._state.nodes] });
    }
  }

  private createAssistantNode(id?: string, timestamp?: number | string): void {
    const nodeId = id || nextNodeId();
    const node: AssistantNode = {
      id: nodeId,
      role: 'assistant',
      text: '',
      thinking: '',
      isStreaming: true,
      messageStartedAt: Date.now(),
      sdkTimestamp: tryNormalizeTimestamp(timestamp),
    };
    this.setState({
      nodes: [...this._state.nodes, node],
      activeAssistantId: nodeId,
      status: 'streaming',
    });
  }

  private bumpRevision(assistant: AssistantNode): void {
    assistant.revision = (assistant.revision ?? 0) + 1;
  }

  /** Stamp the moment thinking starts. Thinking is always the first content
   *  of an assistant message, and thinking deltas may be delivered in a burst
   *  (batched or provider-buffered), so anchor to the message_start time
   *  instead of the first delta's arrival. */
  private markThinkingStarted(assistant: AssistantNode): void {
    if (assistant.thinkingStartedAt === undefined) {
      assistant.thinkingStartedAt = assistant.messageStartedAt ?? Date.now();
      this.bumpRevision(assistant);
    }
  }

  /** Stamp the moment thinking ends (text starts, a tool call starts, or finalize).
   *  Non-batched events (toolcall_start, message_end) can arrive before the
   *  pending thinking batch is flushed, so backfill startedAt from the
   *  message_start time when that happens. */
  private markThinkingEnded(assistant: AssistantNode): void {
    let mutated = false;
    if (assistant.thinkingStartedAt === undefined) {
      assistant.thinkingStartedAt = assistant.messageStartedAt;
      mutated = true;
    }
    if (assistant.thinkingStartedAt !== undefined && assistant.thinkingEndedAt === undefined) {
      assistant.thinkingEndedAt = Date.now();
      mutated = true;
    }
    if (mutated) this.bumpRevision(assistant);
  }

  private getOrCreateAssistantForStream(messageId: string): AssistantNode | undefined {
    const byMessageId = this.findNode<AssistantNode>(messageId);
    if (byMessageId) {
      return byMessageId;
    }

    const activeAssistant = this.getActiveAssistant();
    if (activeAssistant) {
      return activeAssistant;
    }

    this.createAssistantNode(messageId);
    return this.getActiveAssistant();
  }

  private createToolNode(toolCallId: string, name: string, args?: unknown): ToolNode {
    return {
      id: nextNodeId(),
      role: 'tool',
      toolCallId,
      name,
      args,
      status: 'running',
      output: '',
      isError: false,
      startedAt: Date.now(),
    };
  }

  private handleMessageUpdate(event: SdkMessageUpdate): void {
    const ame = event.assistantMessageEvent;
    if (!ame) return;

    // Create tool node at toolcall_start for write/edit (early visual feedback while args stream)
    if (ame.type === 'toolcall_start') {
      const activeAssistant = this.getActiveAssistant();
      if (activeAssistant) {
        this.markThinkingEnded(activeAssistant);
        if (!activeAssistant.hasToolCalls) {
          activeAssistant.hasToolCalls = true;
          this.bumpRevision(activeAssistant);
        }
      }
      const contentIndex = ame.contentIndex;
      if (contentIndex == null) return;
      const content = event.message.content?.[contentIndex];
      if (
        content?.type === 'toolCall' &&
        content.id &&
        content.name &&
        (content.name === 'write' || content.name === 'edit')
      ) {
        const existing = findToolNodeByCallId(this._state.nodes, content.id);
        if (!existing) {
          const node = this.createToolNode(content.id, content.name);
          this.setState({
            nodes: [...this._state.nodes, node],
            activeToolCallId: content.id,
            status: 'tool_running',
          });
        }
      }
      return;
    }

    // Stream partial tool args for write/edit (shows content as it arrives)
    if (ame.type === 'toolcall_delta') {
      const contentIndex = ame.contentIndex;
      if (contentIndex == null) return;
      const content = event.message.content?.[contentIndex];
      if (
        content?.type === 'toolCall' &&
        content.id &&
        (content.name === 'write' || content.name === 'edit')
      ) {
        const found = findToolNodeByCallId(this._state.nodes, content.id);
        if (found) {
          this._state.nodes[found.index] = {
            ...found.node,
            args: content.arguments,
          };
          this.setState({ nodes: [...this._state.nodes] });
        }
      }
      return;
    }

    if (ame.type === 'toolcall_end' && ame.toolCall) {
      const tc = ame.toolCall as { id: string; name: string; arguments: unknown };
      const found = findToolNodeByCallId(this._state.nodes, tc.id);
      if (found) {
        this._state.nodes[found.index] = { ...found.node, args: tc.arguments };
        this.setState({ nodes: [...this._state.nodes] });
      } else {
        // Fallback: create node if toolcall_start was missed
        const node = this.createToolNode(tc.id, tc.name, tc.arguments);
        this.setState({
          nodes: [...this._state.nodes, node],
          activeToolCallId: tc.id,
          status: 'tool_running',
        });
      }
      return;
    }

    // text_delta and thinking_delta are handled via StreamBatcher (not here)
    // But if they arrive here (e.g., non-batched path), accumulate them
    if (ame.type === 'text_delta' && ame.delta) {
      const assistant = this.getOrCreateAssistantForStream(event.message.id ?? nextNodeId());
      if (assistant) {
        this.markThinkingEnded(assistant);
        assistant.text += ame.delta;
        this.bumpRevision(assistant);
        this.setState({ nodes: [...this._state.nodes] });
      }
      return;
    }

    if (ame.type === 'thinking_delta' && ame.delta) {
      const assistant = this.getOrCreateAssistantForStream(event.message.id ?? nextNodeId());
      if (assistant) {
        this.markThinkingStarted(assistant);
        assistant.thinking += ame.delta;
        this.bumpRevision(assistant);
        this.setState({ nodes: [...this._state.nodes] });
      }
      return;
    }
  }

  private handleMessageEnd(event: SdkMessageEnd): void {
    const endMessage = event.message;
    if (endMessage?.role !== 'assistant') return;

    const assistant = this.getActiveAssistant();
    if (!assistant) return;

    assistant.isStreaming = false;
    this.markThinkingEnded(assistant);
    assistant.messageEndedAt = Date.now();
    assistant.stopReason = endMessage.stopReason;
    assistant.model = endMessage.model?.name;
    assistant.provider = endMessage.model?.provider;
    assistant.sdkTimestamp = tryNormalizeTimestamp(endMessage.timestamp) ?? assistant.sdkTimestamp;
    this.bumpRevision(assistant);

    // Extract final text from message content if available (more accurate than accumulated deltas)
    if (endMessage.content) {
      const { text, thinking, toolCalls } = extractAssistantContent(endMessage.content);
      if (text) assistant.text = text;
      if (thinking) assistant.thinking = thinking;
      assistant.hasToolCalls = toolCalls.length > 0;
      this.bumpRevision(assistant);
    }

    // If there's an error message and tool nodes exist after the assistant node,
    // append a separate error assistant node at the end to preserve visual ordering.
    if (endMessage.errorMessage) {
      const assistantIndex = this._state.nodes.indexOf(assistant);
      const hasToolsAfter = this._state.nodes.slice(assistantIndex + 1).some((n) => isToolNode(n));
      if (hasToolsAfter) {
        const errorNode: AssistantNode = {
          id: nextNodeId(),
          role: 'assistant',
          text: '',
          thinking: '',
          errorMessage: endMessage.errorMessage,
          isStreaming: false,
        };
        this.setState({
          nodes: [...this._state.nodes, errorNode],
          activeAssistantId: null,
        });
        return;
      }
      assistant.errorMessage = endMessage.errorMessage;
    }

    this.setState({
      nodes: [...this._state.nodes],
      activeAssistantId: null,
    });
  }

  private handleToolStart(event: SdkToolExecStart): void {
    // Check if already created at toolcall_end time
    const found = findToolNodeByCallId(this._state.nodes, event.toolCallId);
    if (found) {
      this._state.nodes[found.index] = {
        ...found.node,
        args: event.args,
        status: 'running',
        startedAt: found.node.startedAt ?? Date.now(),
      };
      this.setState({
        nodes: [...this._state.nodes],
        activeToolCallId: event.toolCallId,
        status: 'tool_running',
      });
      return;
    }
    const node = this.createToolNode(event.toolCallId, event.toolName, event.args);
    node.startedAt = Date.now();
    this.setState({
      nodes: [...this._state.nodes, node],
      activeToolCallId: event.toolCallId,
      status: 'tool_running',
    });
  }

  private handleToolUpdate(event: SdkToolExecUpdate): void {
    // Output arrives through StreamBatcher while a tool runs; this covers the rest.
    if (!event.partialResult) return;
    const text = extractToolResultText(event.partialResult);
    // A codemode script publishes only details while it runs, so the calls it
    // has made so far arrive without any text.
    const details = extractToolResultDetails(event.partialResult);
    if (!text && !details) return;
    const nodes = this._state.nodes.map((n) => {
      if (!isToolNode(n) || n.toolCallId !== event.toolCallId) return n;
      return { ...n, output: text || n.output, details: details ?? n.details };
    });
    this.setState({ nodes });
  }

  private handleToolEnd(event: SdkToolExecEnd): void {
    const endedAt = Date.now();
    const nodes = this._state.nodes.map((n) => {
      if (!isToolNode(n) || n.toolCallId !== event.toolCallId) return n;
      const text = extractToolResultText(event.result);
      const status: ToolNode['status'] = event.isError ? 'error' : 'success';
      // A tool that threw finalizes with empty details (the agent loop wraps it
      // in an error result), which would drop the partial details — a codemode
      // script's calls — the node already carries.
      const details = extractToolResultDetails(event.result);
      return {
        ...n,
        status,
        isError: event.isError,
        output: text || n.output,
        durationMs: getElapsedMs(n.startedAt, endedAt),
        details: details && Object.keys(details).length > 0 ? details : n.details,
      };
    });

    this.setState({
      nodes,
      activeToolCallId: null,
      status: 'streaming',
    });
  }

  private addCompactionNode(continuesUserTurn: boolean): void {
    const id = `compaction-${Date.now()}`;
    const node: SystemNode = {
      id,
      role: 'system',
      kind: 'compaction',
      text: 'Compacting context...',
      isLoading: true,
      continuesUserTurn,
    };
    this.setState({ nodes: [...this._state.nodes, node] });
  }

  private finalizeCompactionNode(aborted?: boolean, errorMessage?: string): void {
    const nodes = this._state.nodes;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      if (n.role === 'system' && n.kind === 'compaction' && n.isLoading) {
        const text = aborted
          ? 'Compaction cancelled'
          : errorMessage
            ? 'Compaction failed'
            : 'Context compacted';
        const updated = { ...n, text, isLoading: false };
        const newNodes = [...nodes];
        newNodes[i] = updated;

        if (errorMessage && !aborted) {
          const errorNode: AssistantNode = {
            id: `compaction-error-${Date.now()}`,
            role: 'assistant',
            text: '',
            thinking: '',
            errorMessage,
            isStreaming: false,
          };
          newNodes.splice(i + 1, 0, errorNode);
        }

        this.setState({ nodes: newNodes });
        return;
      }
    }
  }

  private finalizeCurrent(): void {
    const assistant = this.getActiveAssistant();
    if (assistant && assistant.isStreaming) {
      assistant.isStreaming = false;
      this.markThinkingEnded(assistant);
      this.bumpRevision(assistant);
    }

    // Finalize any tool nodes still in 'running' state (e.g. abort during tool execution)
    let toolsFinalized = false;
    const nodes = this._state.nodes.map((n) => {
      if (isToolNode(n) && n.status === 'running') {
        toolsFinalized = true;
        return {
          ...n,
          status: 'cancelled' as const,
          durationMs: getElapsedMs(n.startedAt, Date.now()),
        };
      }
      return n;
    });
    if (toolsFinalized) {
      this._state.nodes = nodes;
    }
  }
}

/**
 * The keys a node can be matched by: its id, and the shape that says two nodes
 * carry the same message (the SDK re-derives user text, tool calls and system
 * markers, so neither side keeps the other's id).
 */
function duplicateKeys(node: TranscriptNode): string[] {
  const keys = [`id\u0000${node.id}`];
  switch (node.role) {
    case 'user':
      keys.push(
        JSON.stringify([
          'user',
          node.text,
          node.imageSources?.length ?? 0,
          node.filePaths ?? [],
          node.inlineFileNames?.length ?? 0,
        ]),
      );
      break;
    case 'assistant':
      // An empty live assistant node is never a duplicate of anything: the
      // hydrated history has no node of the same shape to merge into.
      if (node.text || node.thinking) {
        keys.push(JSON.stringify(['assistant', node.text, node.thinking]));
      }
      break;
    case 'tool':
      keys.push(JSON.stringify(['tool', node.toolCallId]));
      break;
    case 'system':
      keys.push(
        JSON.stringify(['system', node.text, node.detail ?? '', node.imageSources?.length ?? 0]),
      );
      break;
  }
  return keys;
}

function extractText(content: unknown[] | undefined): string {
  if (!content || !Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const block of content) {
    // SDK content blocks are untyped; runtime shape check
    const b = block as { type?: string; text?: string };
    if (b.type === 'text' && b.text) {
      parts.push(b.text);
    }
  }
  return parts.join('\n');
}

/** An extension-injected message's text: a string, or its text blocks. */
function customMessageText(content: unknown): string {
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? extractText(content) : '';
}

/** An extension-injected message as a system card, or null when it carries
 *  nothing to show. The text is kept as written — extensions shape their own
 *  messages, and guessing at an envelope would drop or reword what one of them
 *  wrote — and the header is the injected type, the one field every custom
 *  message has. Images come along the way they do on a user message. */
function createCustomSystemNode(
  content: unknown,
  customType: string | undefined,
  continuesUserTurn: boolean,
): SystemNode | null {
  const detail = customMessageText(content).trim();
  const imageSources = imageSourcesOf(content);
  if (!detail && imageSources.length === 0) return null;
  return {
    id: nextNodeId(),
    role: 'system',
    kind: 'custom',
    text: customType || 'custom',
    detail: detail || undefined,
    imageSources: imageSources.length > 0 ? imageSources : undefined,
    continuesUserTurn,
    isLoading: false,
  };
}

/** Image blocks as data URLs, the form <img> can show. */
function imageSourcesOf(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  const sources: string[] = [];
  for (const block of content) {
    const parsed = block as { type?: string; data?: string; mimeType?: string };
    if (parsed.type === 'image' && parsed.data && parsed.mimeType) {
      sources.push(`data:${parsed.mimeType};base64,${parsed.data}`);
    }
  }
  return sources;
}

/**
 * Extract display data from a user message: visible text, image previews, and
 * attached file paths (the prompt carries them in a trailing block).
 */
function extractUserContent(content: unknown): {
  text: string;
  imageSources: string[];
  filePaths: string[];
  inlineFileNames: string[];
} {
  if (!Array.isArray(content)) {
    const text = typeof content === 'string' ? content : '';
    const split = sanitizeUserPromptForDisplay(text);
    return {
      text: split.text,
      imageSources: [],
      filePaths: split.filePaths,
      inlineFileNames: split.inlineFileNames,
    };
  }

  const textParts: string[] = [];
  for (const block of content) {
    // SDK content blocks are untyped; runtime shape check
    const parsed = block as { type?: string; text?: string };
    if (parsed.type === 'text' && parsed.text) {
      textParts.push(parsed.text);
    }
  }

  const split = sanitizeUserPromptForDisplay(textParts.join('\n'));
  return {
    text: split.text,
    imageSources: imageSourcesOf(content),
    filePaths: split.filePaths,
    inlineFileNames: split.inlineFileNames,
  };
}

function extractAssistantContent(content: unknown[] | undefined): {
  text: string;
  thinking: string;
  toolCalls: Array<{ id: string; name: string; args: unknown }>;
  errorMessage: string | undefined;
} {
  if (!content || !Array.isArray(content))
    return { text: '', thinking: '', toolCalls: [], errorMessage: undefined };
  const textParts: string[] = [];
  const thinkingParts: string[] = [];
  const toolCalls: Array<{ id: string; name: string; args: unknown }> = [];
  let errorMessage: string | undefined;
  for (const block of content) {
    // SDK content blocks are untyped; runtime shape check
    const b = block as {
      type?: string;
      text?: string;
      thinking?: string;
      id?: string;
      name?: string;
      arguments?: unknown;
      error?: string;
    };
    if (b.type === 'text' && b.text) {
      textParts.push(b.text);
    } else if (b.type === 'thinking' && b.thinking) {
      thinkingParts.push(b.thinking);
    } else if (b.type === 'toolCall' && b.id && b.name) {
      toolCalls.push({ id: b.id, name: b.name, args: b.arguments });
    } else if (b.type === 'error' && b.error) {
      errorMessage = b.error;
    }
  }
  return {
    text: textParts.join('\n'),
    thinking: thinkingParts.join('\n'),
    toolCalls,
    errorMessage,
  };
}

function extractToolResultText(result: unknown): string {
  if (!result) return '';
  // SDK tool results have { content: Array<{type, text}> } shape
  const r = result as { content?: Array<{ type?: string; text?: string }> };
  if (r.content && Array.isArray(r.content)) {
    return r.content
      .filter((c) => c.type === 'text' && c.text)
      .map((c) => c.text)
      .join('\n');
  }
  return '';
}

function extractToolResultDetails(result: unknown): ToolResultDetails | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const r = result as { details?: ToolResultDetails };
  return r.details;
}

function getElapsedMs(
  startedAt: number | undefined,
  endedAt: number | undefined,
): number | undefined {
  if (startedAt === undefined || endedAt === undefined || endedAt < startedAt) {
    return undefined;
  }

  return endedAt - startedAt;
}

function normalizeTimestamp(timestamp: number | string | undefined): number {
  return tryNormalizeTimestamp(timestamp) ?? Date.now();
}

function tryNormalizeTimestamp(timestamp: number | string | undefined): number | undefined {
  if (typeof timestamp === 'number' && Number.isFinite(timestamp)) {
    return timestamp;
  }

  if (typeof timestamp === 'string') {
    const parsed = Date.parse(timestamp);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return undefined;
}
