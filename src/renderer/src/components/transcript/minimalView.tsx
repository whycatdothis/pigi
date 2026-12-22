import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { IconChevronRight } from '@tabler/icons-react';
import {
  type AssistantNode,
  type ToolNode,
  type TranscriptNode,
} from '../../state/transcriptController';
import { MESSAGE_CONTENT_MAX_WIDTH } from '../../lib/layoutConstants';
import {
  formatWorkingDuration,
  shouldShowTimer,
  turnRunEnd,
  type MinimalTurn,
  type MinimalSystemItem,
  type MinimalTurnAnalysis,
  type RunEnd,
} from '../../lib/minimalTurns';
import { hasAssistantText } from '../../lib/assistantText';
import {
  buildCollapsedRows,
  latestAssistantMessage,
  type CollapsedRow,
} from '../../lib/minimalRows';
import { buildRenderItems } from '../../lib/readGrouping';
import MarkdownMessage from '../message/markdownMessage';
import ToolBlock from '../message/ToolBlock';
import CollapsedReadGroup from '../message/CollapsedReadGroup';
import ThinkingBlock from '../message/thinkingBlock';
import {
  AssistantError,
  MessageToolbar,
  RunEndStamp,
  SystemBubble,
  UserBubble,
} from '../message/messageBubbles';
import { getToolCommandParts } from '../../lib/toolDisplay';
import ShimmerText from '../message/shimmerText';
import { cn } from '../../lib/utils';
import { useSettingsStore } from '../../state/settingsStore';

/**
 * Minimal (codex-style) activity view.
 *
 * Each user message starts a turn: every text-bearing assistant message is
 * kept as a static row in transcript order. The newest text doubles as the
 * live slot while the turn runs, newest replacing the previous one. Below
 * the timer sits the activity feed: the turn's current activity (a running
 * tool, or a thinking placeholder). The feed is event-driven and never
 * queues — during a burst faster than the eye can follow, only the latest
 * pending arrival survives (middle ones drop).
 */

interface MinimalViewProps {
  turns: MinimalTurn[];
  analyses: MinimalTurnAnalysis[];
  /** Called when the user expands a turn's details — MessageList keeps a
   *  running turn following (resuming the follow if the reader scrolled away)
   *  or releases a finished turn's pin. */
  onExpandDetails: (isActive: boolean, turnId: string) => void;
  /** Called when a turn finishes — MessageList releases the top pin. */
  onTurnEnd?: (turnId: string) => void;
  /** Called when expanded details collapse — MessageList re-pins the
   *  working area (the pin was only dropped so the details could be read). */
  onCollapseDetails?: (isActive: boolean) => void;
  /** Called with true when a collapse starts and false when it ends —
   *  MessageList stands the auto-scroll ResizeObserver down for the
   *  duration. */
  onCollapseChange?: (isCollapsing: boolean) => void;
  /** Reports each working turn's section height for output-follow. */
  onOutputGrowth?: (height: number) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
}

export default function MinimalView({
  turns,
  analyses,
  onExpandDetails,
  onTurnEnd,
  onCollapseDetails,
  onCollapseChange,
  onOutputGrowth,
  scrollContainerRef,
}: MinimalViewProps): React.JSX.Element {
  return (
    <div data-testid="minimal-view">
      {turns.map((turn, index) => (
        <TurnSection
          key={turn.id}
          turn={turn}
          analysis={analyses[index]}
          onExpandDetails={onExpandDetails}
          onTurnEnd={onTurnEnd}
          onCollapseDetails={onCollapseDetails}
          onCollapseChange={onCollapseChange}
          onOutputGrowth={onOutputGrowth}
          scrollContainerRef={scrollContainerRef}
        />
      ))}
    </div>
  );
}

/** Each feed row stays visible at least this long before being replaced. */
const MIN_ACTIVITY_VISIBLE_MS = 1000;

/** Scroll a DOM element to a position. Extracted so the react-compiler does
 *  not flag prop-derived element mutation inside layout effects. */
function scrollTo(element: HTMLElement, position: number): void {
  element.scrollTop = position;
}

/** Geometry captured at collapse-click time, consumed by useLayoutEffect. */
interface CollapseSnapshot {
  startScrollTop: number;
  sectionTop: number;
  containerTop: number;
  headerWasPinned: boolean;
  isActive: boolean;
}

const TurnSection = React.memo(function TurnSection({
  turn,
  analysis,
  onExpandDetails,
  onTurnEnd,
  onCollapseDetails,
  onCollapseChange,
  onOutputGrowth,
  scrollContainerRef,
}: {
  turn: MinimalTurn;
  analysis: MinimalTurnAnalysis;
  onExpandDetails: (isActive: boolean, turnId: string) => void;
  onTurnEnd?: (turnId: string) => void;
  onCollapseDetails?: (isActive: boolean) => void;
  onCollapseChange?: (isCollapsing: boolean) => void;
  onOutputGrowth?: (height: number) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
}): React.JSX.Element {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [expandedGroupIds, setExpandedGroupIds] = useState<ReadonlySet<string>>(() => new Set());
  const toggleGroupExpand = useCallback((groupId: string): void => {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }, []);
  // Unpinned, the sent message sits at the bottom: hold room under it for the
  // reply to start in.
  const pinSentMessage = useSettingsStore((state) => state.chat.pinSentMessage);
  const reservesReply = !pinSentMessage && analysis.isActive;
  const previousIsActiveRef = useRef(analysis.isActive);

  useEffect(() => {
    const wasActive = previousIsActiveRef.current;
    previousIsActiveRef.current = analysis.isActive;
    if (wasActive && !analysis.isActive) {
      onTurnEnd?.(turn.id);
    }
  }, [analysis.isActive, onTurnEnd, turn.id]);

  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!analysis.isActive) return;
    const sectionElement = sectionRef.current;
    if (!sectionElement) return;
    const observer = new ResizeObserver(() => {
      onOutputGrowth?.(sectionElement.getBoundingClientRect().height);
    });
    observer.observe(sectionElement);
    return () => observer.disconnect();
  }, [analysis.isActive, onOutputGrowth]);

  const collapseSnapshotRef = useRef<CollapseSnapshot | null>(null);

  const handleToggleDetails = useCallback(() => {
    if (!detailsOpen) {
      // Expanding: follow a running turn again, or release a finished pin.
      onExpandDetails(analysis.isActive, turn.id);
      setDetailsOpen(true);
      return;
    }
    // Collapsing: capture geometry before the DOM changes.
    const container = scrollContainerRef?.current;
    const section = sectionRef.current;
    if (container && section) {
      const containerTop = container.getBoundingClientRect().top;
      const sectionTop = section.getBoundingClientRect().top;
      collapseSnapshotRef.current = {
        startScrollTop: container.scrollTop,
        sectionTop,
        containerTop,
        headerWasPinned: sectionTop < containerTop,
        isActive: analysis.isActive,
      };
    }
    // Suppress ResizeObserver during the transition.
    onCollapseChange?.(true);
    setDetailsOpen(false);
  }, [
    detailsOpen,
    analysis.isActive,
    onExpandDetails,
    onCollapseChange,
    scrollContainerRef,
    turn.id,
  ]);

  // Scroll correction: runs after React commits the collapsed layout,
  // before the browser paints — no visual glitch, no compensation spacer.
  useLayoutEffect(() => {
    const snapshot = collapseSnapshotRef.current;
    if (!snapshot) return;
    collapseSnapshotRef.current = null;

    const scrollElement = scrollContainerRef?.current;
    if (!scrollElement) {
      onCollapseChange?.(false);
      return;
    }

    if (snapshot.isActive) {
      // Active turn: re-pin. onCollapseDetails sets the padding and scrolls
      // to the section top; the parent setState commits in the NEXT render
      // so observers resume after that.
      onCollapseDetails?.(snapshot.isActive);
      requestAnimationFrame(() => {
        onCollapseChange?.(false);
      });
      return;
    }

    // Finished turn: scroll to the correct rest position.
    const maxScroll = scrollElement.scrollHeight - scrollElement.clientHeight;
    const target = snapshot.headerWasPinned
      ? snapshot.startScrollTop + (snapshot.sectionTop - snapshot.containerTop)
      : snapshot.startScrollTop;
    scrollTo(scrollElement, Math.min(target, maxScroll));
    onCollapseDetails?.(snapshot.isActive);
    onCollapseChange?.(false);
  });

  const showTimer = shouldShowTimer(analysis);
  const runEnd = turnRunEnd(turn, analysis);
  // A system notice after the reply (compaction, a peer note) does not carry the action band.
  const lastReply = turn.entries.findLast((node) => node.role !== 'system');
  const isPureSystemTurn =
    turn.userNode === null &&
    turn.entries.length > 0 &&
    turn.entries.every((node) => node.role === 'system');

  // The current assistant message: newest text-bearing message. Each new
  // message replaces the previous; a short narration lives here only until
  // the next message replaces it.
  const currentMsg = useMemo(() => latestAssistantMessage(turn), [turn]);

  const nodeById = useMemo(
    () => new Map(turn.entries.map((node) => [node.id, node])),
    [turn.entries],
  );
  const nodeIndexById = useMemo(
    () => new Map(turn.entries.map((node, index) => [node.id, index])),
    [turn.entries],
  );
  const currentMessageIndex = currentMsg ? nodeIndexById.get(currentMsg.id) : undefined;
  const collapsedRows = useMemo(
    () => buildCollapsedRows(turn, analysis, currentMsg),
    [turn, analysis, currentMsg],
  );
  // Expanded details reuse the compact_read grouping: read-only tool runs
  // collapse into read groups instead of listing every entry like Show All.
  const detailItems = useMemo(() => buildRenderItems(turn.entries, true), [turn.entries]);

  // Activity feed: at most one row, paced so each stays visible at least
  // MIN_ACTIVITY_VISIBLE_MS. The last activity remains until its replacement
  // arrives, avoiding a blank row between a finished tool and the next event.
  const activeKeys = useMemo(
    () =>
      new Set(
        turn.entries
          .filter(
            (node) =>
              (node.role === 'tool' && node.status === 'running') ||
              (node.role === 'assistant' &&
                node.errorMessage === undefined &&
                node.isStreaming &&
                !hasAssistantText(node)),
          )
          .map((node) => node.id),
      ),
    [turn.entries],
  );

  const [feedKey, setFeedKey] = useState<string | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());
  const pendingKeyRef = useRef<string | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeKeysRef = useRef<ReadonlySet<string>>(activeKeys);
  useEffect(() => {
    activeKeysRef.current = activeKeys;
  }, [activeKeys]);
  const cancelPending = useCallback((): void => {
    pendingKeyRef.current = null;
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  const feedNodeIndex = feedKey ? nodeIndexById.get(feedKey) : undefined;
  const feedNode = feedKey ? nodeById.get(feedKey) : undefined;
  // Assistant output hides an older activity row (especially when the summary
  // starts), but a later tool/thinking event may replace it and show again.
  // A single SDK assistant message can transition from thinking into text;
  // once it has text, that same node is output rather than feed activity.
  const isFeedActivity =
    feedNode?.role === 'tool' ||
    (feedNode?.role === 'assistant' &&
      feedNode.errorMessage === undefined &&
      feedNode.isStreaming &&
      !hasAssistantText(feedNode));
  const showFeed =
    analysis.isActive &&
    isFeedActivity &&
    feedNodeIndex !== undefined &&
    (currentMessageIndex === undefined || feedNodeIndex > currentMessageIndex);
  const feedVisible = showFeed && !detailsOpen;
  const feedVisibleSinceRef = useRef(0);
  const feedVisibleKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!feedVisible || feedKey === null) {
      feedVisibleKeyRef.current = null;
      return;
    }
    if (feedVisibleKeyRef.current !== feedKey) {
      feedVisibleKeyRef.current = feedKey;
      feedVisibleSinceRef.current = Date.now();
    }
  }, [feedKey, feedVisible]);

  useEffect(() => {
    if (!analysis.isActive) return;
    const newKeys = [...activeKeys].filter((key) => !seenKeysRef.current.has(key));
    if (newKeys.length > 0) {
      for (const key of newKeys) seenKeysRef.current.add(key);
      const latestKey = newKeys[newKeys.length - 1];
      const now = Date.now();
      // A hidden row is not worth pacing for: show the arrival now.
      if (feedKey === null || !feedVisible) {
        cancelPending();
        setFeedKey(latestKey);
        return undefined;
      }

      const waitMs = MIN_ACTIVITY_VISIBLE_MS - (now - feedVisibleSinceRef.current);
      if (waitMs <= 0) {
        cancelPending();
        setFeedKey(latestKey);
      } else {
        // Current row is still young: park the latest arrival and flush later.
        cancelPending();
        pendingKeyRef.current = latestKey;
        flushTimerRef.current = setTimeout(() => {
          flushTimerRef.current = null;
          const pending = pendingKeyRef.current;
          pendingKeyRef.current = null;
          if (pending !== null && activeKeysRef.current.has(pending)) {
            setFeedKey(pending);
          }
        }, waitMs);
      }
      return undefined;
    }
    // A parked arrival must not wait behind a row that is no longer on screen.
    if (!feedVisible && pendingKeyRef.current !== null) {
      const pending = pendingKeyRef.current;
      cancelPending();
      if (activeKeysRef.current.has(pending)) {
        setFeedKey(pending);
      }
    }
    return undefined;
  }, [activeKeys, analysis.isActive, cancelPending, feedKey, feedVisible]);

  // Cancel pending flush when the turn ends.
  useEffect(() => {
    if (analysis.isActive) return;
    cancelPending();
  }, [analysis.isActive, cancelPending]);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    };
  }, []);

  let feedRow: React.ReactNode = null;
  if (showFeed && feedNode?.role === 'tool') {
    feedRow = <ToolLine key={feedNode.id} node={feedNode} />;
  } else if (showFeed && feedNode?.role === 'assistant') {
    feedRow = (
      <div
        key={feedNode.id}
        className="w-fit text-body text-muted-foreground"
        data-testid="minimal-thinking"
      >
        <ShimmerText>Thinking...</ShimmerText>
      </div>
    );
  }

  return (
    <section
      ref={sectionRef}
      className={cn('mt-8 first:mt-0', isPureSystemTurn && 'mt-2')}
      data-testid="minimal-turn"
      data-turn-id={turn.id}
    >
      {turn.userNode && (
        <div data-display-index={turn.userIndex}>
          <UserBubble node={turn.userNode} searchQuery="" activeOccurrenceIndex={null} />
        </div>
      )}

      <div style={reservesReply ? { minHeight: 'var(--minimal-reply-reserve)' } : undefined}>
        {showTimer && (
          <div
            className={cn(
              'flex flex-col border-b-[0.5px] border-foreground/27',
              detailsOpen && 'sticky top-0 z-20 bg-background',
            )}
          >
            <button
              type="button"
              onClick={handleToggleDetails}
              aria-expanded={detailsOpen}
              className="follows-text-size flex w-full items-center gap-1.5 pt-3 pb-1 text-left"
              data-testid="minimal-timer-row"
            >
              <WorkingTimer
                startAt={analysis.startAt}
                endAt={analysis.endAt}
                active={analysis.isActive}
              />
              <IconChevronRight
                className={cn(
                  'size-4 shrink-0 text-muted-foreground/50 transition-transform',
                  detailsOpen && 'rotate-90',
                )}
              />
            </button>
          </div>
        )}

        {detailsOpen ? (
          <div className="mt-2" data-testid="minimal-details-wrapper">
            <div className="overflow-hidden" data-testid="minimal-details">
              <div className="flex flex-col pb-1" style={{ gap: 'var(--message-surface-spacing)' }}>
                {detailItems.map((item, index) =>
                  item.type === 'readGroup' ? (
                    <CollapsedReadGroup
                      key={item.id}
                      entries={item.entries}
                      isActive={analysis.isActive && index === detailItems.length - 1}
                      open={expandedGroupIds.has(item.id)}
                      onOpenChange={() => toggleGroupExpand(item.id)}
                      searchQuery=""
                      activeToolNodeId={null}
                      activeOccurrenceIndex={null}
                    />
                  ) : (
                    <DetailItem
                      key={item.id}
                      node={item.node}
                      showActions={item.node === lastReply}
                      runEnd={item.node === lastReply ? (runEnd ?? undefined) : undefined}
                    />
                  ),
                )}
              </div>
            </div>
          </div>
        ) : (
          <CollapsedContent
            rows={collapsedRows}
            summary={analysis.summary}
            feedRow={feedRow}
            runEnd={runEnd}
          />
        )}
      </div>
    </section>
  );
});

function AssistantText({
  node,
  className,
  testId,
}: {
  node: AssistantNode;
  className?: string;
  testId?: string;
}): React.JSX.Element {
  return (
    <div
      className={cn('w-full min-w-0 text-body text-foreground', className)}
      style={{ maxWidth: `${MESSAGE_CONTENT_MAX_WIDTH}px` }}
      data-testid={testId}
    >
      {hasAssistantText(node) && (
        <MarkdownMessage text={node.text} isStreaming={node.isStreaming} />
      )}
      {node.errorMessage && (
        <div
          style={{
            marginTop: hasAssistantText(node) ? 'var(--message-kind-change-spacing)' : undefined,
          }}
        >
          <AssistantError message={node.errorMessage} />
        </div>
      )}
    </div>
  );
}

function TurnItemRenderer({ item }: { item: MinimalSystemItem }): React.JSX.Element {
  return <SystemBubble node={item.node} searchQuery="" activeOccurrenceIndex={null} />;
}

function CollapsedContent({
  rows,
  summary,
  feedRow,
  runEnd,
}: {
  rows: CollapsedRow[];
  summary: AssistantNode | null;
  feedRow: React.ReactNode;
  runEnd: RunEnd | null;
}): React.JSX.Element {
  const showsSummary =
    summary !== null && rows.some((row) => row.kind === 'text' && row.node === summary);
  return (
    <div className="mt-2" data-testid="minimal-collapsed">
      <div className="overflow-hidden">
        <div className="flex flex-col gap-1">
          {rows.map((row) => {
            if (row.kind === 'system') {
              return <TurnItemRenderer key={row.key} item={row.item} />;
            }
            if (row.kind === 'tool') {
              return (
                <div
                  key={row.key}
                  className="flex h-[27px] items-center overflow-hidden"
                  data-testid="minimal-fallback-activity"
                >
                  <ToolLine node={row.node} shimmer={false} />
                </div>
              );
            }
            return (
              <div
                key={row.key}
                className={cn('group', row.spaced && 'mt-2')}
                data-testid={rowTestId(row.variant)}
              >
                <AssistantText node={row.node} />
                {row.node === summary && (
                  <MessageToolbar
                    node={row.node}
                    runEndedAt={runEnd?.endedAt}
                    runDurationMs={runEnd?.durationMs}
                  />
                )}
              </div>
            );
          })}
          {feedRow && (
            <div className="flex h-[27px] items-center overflow-hidden" data-testid="minimal-feed">
              {feedRow}
            </div>
          )}
          {/* A run that ended on a tool call or was stopped has no summary to carry it. */}
          {runEnd && !showsSummary && (
            <div className="group">
              <RunEndStamp
                endedAt={runEnd.endedAt}
                durationMs={runEnd.durationMs}
                className="opacity-0 transition-opacity group-hover:opacity-100"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function rowTestId(variant: 'text' | 'current' | 'fallback'): string {
  switch (variant) {
    case 'text':
      return 'minimal-text';
    case 'current':
      return 'minimal-current-msg';
    case 'fallback':
      return 'minimal-fallback-text';
  }
}

function DetailItem({
  node,
  showActions,
  runEnd,
}: {
  node: TranscriptNode;
  /** Only the last step of a turn carries the action band. */
  showActions: boolean;
  runEnd?: RunEnd;
}): React.JSX.Element | null {
  if (node.role === 'tool') {
    return (
      <div className="group">
        <ToolBlock node={node} />
        {showActions && (
          <MessageToolbar
            node={node}
            runEndedAt={runEnd?.endedAt}
            runDurationMs={runEnd?.durationMs}
          />
        )}
      </div>
    );
  }
  if (node.role === 'assistant') {
    return (
      <div className="group">
        {node.thinking.length > 0 && (
          <ThinkingBlock
            text={node.thinking}
            startedAt={node.thinkingStartedAt}
            endedAt={node.thinkingEndedAt}
            isStreaming={node.isStreaming}
          />
        )}
        {(hasAssistantText(node) || node.errorMessage) && (
          <div
            style={{
              marginTop:
                node.thinking.length > 0 ? 'var(--message-kind-change-spacing)' : undefined,
            }}
          >
            <AssistantText node={node} />
          </div>
        )}
        {showActions && (
          <MessageToolbar
            node={node}
            runEndedAt={runEnd?.endedAt}
            runDurationMs={runEnd?.durationMs}
          />
        )}
      </div>
    );
  }
  if (node.role === 'system') {
    return <SystemBubble node={node} searchQuery="" activeOccurrenceIndex={null} />;
  }
  return null;
}

function WorkingTimer({
  startAt,
  endAt,
  active,
}: {
  startAt?: number;
  endAt?: number;
  active: boolean;
}): React.JSX.Element {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [active]);

  const elapsedMs = startAt !== undefined ? (active ? now : (endAt ?? now)) - startAt : 0;

  return (
    <span
      className="text-body text-muted-foreground tabular-nums"
      data-testid="minimal-working-timer"
      data-active={active ? 'true' : undefined}
    >
      {active ? 'Working for ' : 'Worked for '}
      {formatWorkingDuration(elapsedMs)}
    </span>
  );
}

const COMMAND_TAIL_CHARS = 20;

function ToolLine({
  node,
  shimmer = true,
}: {
  node: ToolNode;
  /** Running activity shimmers; a frozen fallback row stays plain. */
  shimmer?: boolean;
}): React.JSX.Element {
  const { prefix, body } = getToolCommandParts(node);
  const showTail = body.length > COMMAND_TAIL_CHARS;
  const content = (
    <span className="flex items-baseline gap-1">
      <span className="shrink-0 text-foreground/80">{prefix}</span>
      <span className="flex min-w-0 flex-1 items-baseline">
        {showTail ? (
          <>
            <span className="truncate">{body.slice(0, -COMMAND_TAIL_CHARS)}</span>
            <span className="shrink-0 whitespace-pre">{body.slice(-COMMAND_TAIL_CHARS)}</span>
          </>
        ) : (
          <span className="truncate">{body}</span>
        )}
      </span>
    </span>
  );

  return (
    <div
      className="w-fit max-w-full overflow-hidden py-0.5 font-mono text-body text-muted-foreground"
      style={{ maxWidth: `${MESSAGE_CONTENT_MAX_WIDTH}px` }}
      data-testid={shimmer ? 'minimal-running-tool' : undefined}
    >
      {shimmer ? <ShimmerText>{content}</ShimmerText> : content}
    </div>
  );
}
