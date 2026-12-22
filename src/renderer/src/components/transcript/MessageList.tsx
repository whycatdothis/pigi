import React, { useCallback, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../state/appStore';
import { useSettingsStore } from '../../state/settingsStore';
import { measureElement, useVirtualizer } from '@tanstack/react-virtual';
import { IconArrowDown } from '@tabler/icons-react';
import type { TranscriptNode } from '../../state/transcriptController';
import {
  MESSAGE_LIST_BOTTOM_INSET,
  MESSAGE_LIST_MAX_WIDTH,
  MESSAGE_LIST_TOP_INSET,
  MESSAGE_ROW_GAP,
} from '../../lib/layoutConstants';
import { buildRenderItems } from '../../lib/readGrouping';
import { nextReplyItem, rowShowsActions, rowSpaceFor } from '../../lib/transcriptSpacing';
import { estimateRenderItemHeight } from '../../lib/messageListEstimates';
import { getMeasuredRowHeight, recordMeasuredRowHeight } from '../../lib/measuredRowHeights';
import { RenderItemRenderer } from './messageListRows';
import { escapeAbortScopeProps } from '../../lib/focusScopes';
import MessageSearch from './MessageSearch';
import ContainerFind from '../ui/containerFind';
import { useMessageListScrollController } from '../../hooks/useMessageListScrollController';
import { useActiveUserMessageIndex } from '../../hooks/useActiveUserMessageIndex';
import { useMessageSearchController } from '../../hooks/useMessageSearchController';
import UserMessageMiniMap from './UserMessageMiniMap';
import { ThinScrollbar } from '../ui/thinScrollbar';
import QuoteSelectionPopover from '../quotes/QuoteSelectionPopover';
import MinimalView from './minimalView';
import { analyzeTurns, buildTurns, turnRunEnd, type RunEnd } from '../../lib/minimalTurns';

interface MessageListProps {
  nodes: TranscriptNode[];
  sessionPath: string;
  /** Whether this list's panel tab is the visible one (search/highlight). */
  active?: boolean;
  /** Session whose quote panel receives selected text; defaults to sessionPath. */
  quoteSessionPath?: string | null;
}

/** Imperative surface for actions that run around a transcript change. */
export interface MessageListHandle {
  /** Stop bottom-following (search jump, minimap jump, group toggle...). */
  suspendAutoScroll: () => void;
  /** Give back a follow stopped by `suspendAutoScroll`, for a move that failed. */
  restoreFollow: () => void;
  /**
   * Land at the bottom of a transcript that is being replaced in this tick.
   * Tree navigation swaps every node, so the reader ends up at the end of the
   * branch they moved to instead of wherever the old content left them.
   */
  scrollToBottom: () => void;
}

function isRenderableNode(node: TranscriptNode): boolean {
  if (node.role !== 'assistant') return true;
  return Boolean(node.text || node.thinking || node.errorMessage);
}

export default React.memo(function MessageList({
  nodes,
  sessionPath,
  active = true,
  quoteSessionPath,
  ref,
}: MessageListProps & { ref?: React.Ref<MessageListHandle> }): React.JSX.Element {
  // Created here (not inside the scroll controller) because the virtualizer
  // and the controller both need them.
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const rowsWrapperRef = useRef<HTMLDivElement>(null);

  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<string>>(() => new Set());

  const toolBlockViewMode = useSettingsStore((state) => state.chat.toolBlockViewMode);
  // Minimal mode renders plain (non-virtualized) turn content inside the same
  // scroll container, sharing auto-scroll / restore / minimap with other modes.
  const isMinimal = toolBlockViewMode === 'minimal';
  const pinSentMessage = useSettingsStore((state) => state.chat.pinSentMessage);
  const isChatTabActive = active;
  const quoteTargetSession = quoteSessionPath === undefined ? sessionPath : quoteSessionPath;
  const sessionStatus = useAppStore(
    (state) => (sessionPath ? state.sessions.get(sessionPath)?.status : undefined) ?? 'idle',
  );

  const displayNodes = useMemo(() => nodes.filter(isRenderableNode), [nodes]);
  const { turns, analyses, lastMinimalTurn, isLastMinimalTurnActive, runEnds } = useMemo(() => {
    const builtTurns = buildTurns(displayNodes);
    const builtAnalyses = analyzeTurns(builtTurns, sessionStatus);
    const lastTurn = builtTurns[builtTurns.length - 1] ?? null;
    const runEnds = new Map<TranscriptNode, RunEnd>();
    for (let index = 0; index < builtTurns.length; index++) {
      const end = turnRunEnd(builtTurns[index], builtAnalyses[index]);
      if (end) runEnds.set(end.node, end);
    }
    return {
      turns: builtTurns,
      analyses: builtAnalyses,
      lastMinimalTurn: lastTurn,
      isLastMinimalTurnActive: lastTurn ? builtAnalyses[builtTurns.length - 1].isActive : false,
      runEnds,
    };
  }, [displayNodes, sessionStatus]);

  const nodeToDisplayIndex = useMemo(() => {
    const map = new WeakMap<TranscriptNode, number>();
    for (let index = 0; index < displayNodes.length; index++) {
      map.set(displayNodes[index], index);
    }
    return map;
  }, [displayNodes]);

  // Wrappers are identity-cached by node reference (see readGrouping.ts), so
  // a streaming delta only changes the item objects of rows that changed.
  const renderItems = useMemo(
    () => buildRenderItems(displayNodes, toolBlockViewMode === 'compact_read'),
    [displayNodes, toolBlockViewMode],
  );

  const displayToRenderIndex = useMemo(() => {
    const map = new Map<number, number>();
    for (let renderIndex = 0; renderIndex < renderItems.length; renderIndex++) {
      const item = renderItems[renderIndex];
      if (item.type === 'node') {
        const displayIndex = nodeToDisplayIndex.get(item.node);
        if (displayIndex !== undefined) map.set(displayIndex, renderIndex);
      }
    }
    return map;
  }, [renderItems, nodeToDisplayIndex]);

  const getItemKey = useCallback((index: number) => renderItems[index]?.id ?? index, [renderItems]);

  // Reuse heights measured in previous visits of this session: on remount
  // (session switch) the virtualizer's cache is gone, but rows keyed by the
  // same ids have known real heights — restoring them keeps the layout close
  // to what the saved scroll position was recorded against.
  const estimateSize = useCallback(
    (index: number): number =>
      getMeasuredRowHeight(renderItems[index]?.id ?? '') ??
      estimateRenderItemHeight(renderItems[index]),
    [renderItems],
  );

  const rowVirtualizer = useVirtualizer({
    // Inert in minimal mode: turns render unvirtualized, so there is nothing
    // to measure or window. The hook still runs to keep hook order stable.
    count: isMinimal ? 0 : renderItems.length,
    getScrollElement: () => containerRef.current,
    getItemKey,
    estimateSize,
    // Use the observer's measurement instead of forcing an offsetHeight read
    // for every visible row during each viewport resize render.
    measureElement: (element, entry, instance) => {
      const height = measureElement(element, entry, instance);
      const itemId = element.getAttribute('data-item-id');
      if (itemId) recordMeasuredRowHeight(itemId, height);
      return height;
    },
    overscan: 8,
    // gap makes the virtualizer's coordinate model match the DOM flow layout:
    // rows are laid out in-flow with marginBottom = MESSAGE_ROW_GAP, so without
    // gap the model is gapless while the DOM is not. paddingStart/paddingEnd
    // fold the top inset and the below-last-row breathing room into the model,
    // so item starts match the DOM and scrollToIndex alignments are
    // pixel-accurate.
    gap: MESSAGE_ROW_GAP,
    paddingStart: MESSAGE_LIST_TOP_INSET,
    paddingEnd: MESSAGE_LIST_BOTTOM_INSET,
    // Seed the tracked scroll offset with the session's saved position so
    // restoration happens natively: the virtualizer writes initialOffset on
    // scroll-element attach. A bottom sentinel (clamped to the content end)
    // covers both "was at bottom" (-1) and "no saved position"; the scroll
    // controller's follow then keeps the end glued while the transcript
    // renders in. Lazy function form: read once, at first getScrollOffset()
    // call.
    initialOffset: () => {
      const saved = sessionPath
        ? useAppStore.getState().scrollPositions.get(sessionPath)
        : undefined;
      return saved === undefined || saved === -1 ? Number.MAX_SAFE_INTEGER : saved;
    },
    // Deliberately NOT anchorTo: 'end' / followOnAppend. Bottom follow is
    // owned by useMessageListScrollController alone (see its header): the
    // virtualizer's end-anchor correction writes scrollTop by its model's
    // delta inside its own ResizeObserver callback, lands short whenever the
    // model lags the DOM, and since ResizeObserver callbacks run in creation
    // order it can overwrite the controller's exact glue in the same frame.
    // Two writers at the bottom is exactly what produced the recurring
    // "content drifts under the bottom edge" bugs. The default correction
    // still preserves the reading position when not at the end (only items
    // entirely above the viewport shift scroll; fold-spanning rows and
    // backward scrolling are exempt).
  });

  const virtualItems = rowVirtualizer.getVirtualItems();
  const firstVirtualItem = virtualItems[0];
  const lastVirtualItem = virtualItems[virtualItems.length - 1];
  // The model's span below the last mounted row, less that row's own margin.
  // Zero whenever the last row is mounted, which is always the case while
  // following the bottom.
  const unmountedTailSize = lastVirtualItem
    ? Math.max(
        0,
        rowVirtualizer.getTotalSize() -
          lastVirtualItem.end -
          (lastVirtualItem.index === renderItems.length - 1
            ? MESSAGE_LIST_BOTTOM_INSET
            : MESSAGE_ROW_GAP),
      )
    : 0;

  const scrollController = useMessageListScrollController({
    containerRef,
    rowsWrapperRef,
    sessionPath,
    viewMode: toolBlockViewMode,
    pinSentMessage,
    lastMinimalTurn,
    isLastMinimalTurnActive,
  });

  const {
    topPaddingPx,
    showScrollButton,
    suspendAutoScroll,
    restoreFollow,
    followAfterContentSwap,
    handleScrollToBottom,
    handleMinimalTurnEnd,
    releaseAutoScrollPin,
    handleOutputGrowth,
    handleCollapseChange,
    handleCollapseDetails,
  } = scrollController;

  useImperativeHandle(
    ref,
    () => ({ suspendAutoScroll, restoreFollow, scrollToBottom: followAfterContentSwap }),
    [followAfterContentSwap, restoreFollow, suspendAutoScroll],
  );

  const activeUserMessageIndex = useActiveUserMessageIndex({
    isMinimal,
    containerRef,
    renderItems,
    displayNodes,
    nodeToDisplayIndex,
    virtualizer: rowVirtualizer,
    virtualItems,
  });

  // Stable expand callback shared by the group toggle and search jumps.
  const expandGroup = useCallback((groupId: string): void => {
    setExpandedGroupIds((prev) => {
      if (prev.has(groupId)) return prev;
      const next = new Set(prev);
      next.add(groupId);
      return next;
    });
  }, []);

  const toggleGroupExpand = useCallback(
    (groupId: string) => {
      suspendAutoScroll();
      setExpandedGroupIds((prev) => {
        const next = new Set(prev);
        if (next.has(groupId)) {
          next.delete(groupId);
        } else {
          next.add(groupId);
        }
        return next;
      });
    },
    [suspendAutoScroll],
  );

  const {
    searchOpen,
    setSearchOpen,
    searchRefocus,
    searchQuery,
    setSearchQuery,
    searchTargets,
    activeOccurrenceInfo,
    handleSearchJump,
  } = useMessageSearchController({
    isMinimal,
    active: isChatTabActive,
    containerRef,
    rowVirtualizer,
    suspendAutoScroll,
    renderItems,
    expandGroup,
  });

  // The active-match highlight is one global slot: rows of a hidden chat that
  // keep highlighting take it back from the Files/Git find on every streamed
  // re-apply.
  const rowSearchQuery = isChatTabActive ? searchQuery : '';
  const rowActiveOccurrence = isChatTabActive ? activeOccurrenceInfo : null;

  const handleScrollToIndex = useCallback(
    (displayIndex: number) => {
      suspendAutoScroll();
      if (isMinimal) {
        // No virtual rows to scroll to — locate the user bubble in the DOM.
        const container = containerRef.current;
        const element = container?.querySelector<HTMLElement>(
          `[data-display-index="${displayIndex}"]`,
        );
        if (!container || !element) return;
        container.scrollTop +=
          element.getBoundingClientRect().top - container.getBoundingClientRect().top;
        return;
      }
      const renderIndex = displayToRenderIndex.get(displayIndex);
      if (renderIndex === undefined) return;
      rowVirtualizer.scrollToIndex(renderIndex, { align: 'start', behavior: 'auto' });
    },
    [isMinimal, rowVirtualizer, displayToRenderIndex, containerRef, suspendAutoScroll],
  );

  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={containerRef}
        className="h-full overflow-y-auto bg-background no-scrollbar [overflow-anchor:none] focus:outline-none"
        data-testid="message-list"
        tabIndex={0}
        aria-label="Message list"
        {...escapeAbortScopeProps(sessionPath || null)}
      >
        <div
          ref={contentRef}
          className="mx-auto px-5 user-content"
          style={{ maxWidth: `${MESSAGE_LIST_MAX_WIDTH}px` }}
        >
          {displayNodes.length === 0 && (
            <div style={{ minHeight: '60vh', marginTop: `${MESSAGE_LIST_TOP_INSET}px` }} />
          )}

          {isMinimal ? (
            /* Minimal mode: unvirtualized turn content. rowsWrapperRef gives
               the ResizeObserver pin a box that tracks content growth. The
               pinned turn's open space below it is a real spacer row (state
               driven, part of the render tree — minimap jumps, view/session
               switches and streaming commits can never lose it). */
            <div ref={rowsWrapperRef} className="pb-8 pt-6">
              <MinimalView
                turns={turns}
                analyses={analyses}
                onExpandDetails={releaseAutoScrollPin}
                onTurnEnd={handleMinimalTurnEnd}
                onCollapseDetails={handleCollapseDetails}
                onCollapseChange={handleCollapseChange}
                onOutputGrowth={handleOutputGrowth}
                scrollContainerRef={containerRef}
              />
              {topPaddingPx > 0 && (
                <div
                  style={{ height: `${topPaddingPx}px` }}
                  aria-hidden="true"
                  data-testid="minimal-top-padding"
                />
              )}
            </div>
          ) : (
            /*
             * Rows in flow between two paddings that stand in for the rows
             * that are not mounted. The rows on screen are therefore sized by
             * the DOM, never by the model: with a sizer of `totalSize`, a row
             * mounting at its estimate made the end overshoot for a frame and
             * the followed reply dropped back by the difference.
             */
            <div
              ref={rowsWrapperRef}
              className="flow-root"
              style={{
                paddingTop: `${firstVirtualItem?.start ?? 0}px`,
                paddingBottom: `${unmountedTailSize}px`,
              }}
              data-testid="message-virtualizer"
            >
              {virtualItems.map((virtualItem) => {
                const item = renderItems[virtualItem.index];
                const isLast = virtualItem.index === renderItems.length - 1;
                const nextItem = renderItems[virtualItem.index + 1];
                // Only node rows can render the band; a read group at the end
                // of a reply keeps its gutters instead.
                const showsActions =
                  item.type === 'node' &&
                  rowShowsActions(nextReplyItem(renderItems, virtualItem.index));
                const runEnd = showsActions ? runEnds.get(item.node) : undefined;
                return (
                  <div
                    key={item.id}
                    ref={rowVirtualizer.measureElement}
                    data-index={virtualItem.index}
                    data-item-id={item.id}
                    data-row-space={rowSpaceFor(item, nextItem, showsActions)}
                    style={{
                      marginBottom: `${isLast ? MESSAGE_LIST_BOTTOM_INSET : MESSAGE_ROW_GAP}px`,
                    }}
                  >
                    <RenderItemRenderer
                      item={item}
                      isLast={isLast}
                      showActions={showsActions}
                      runEndedAt={runEnd?.endedAt}
                      runDurationMs={runEnd?.durationMs}
                      sessionActive={sessionStatus !== 'idle'}
                      searchQuery={rowSearchQuery}
                      expanded={
                        item.type === 'readGroup' ? expandedGroupIds.has(item.id) : undefined
                      }
                      onToggleExpand={item.type === 'readGroup' ? toggleGroupExpand : undefined}
                      activeOccurrenceItemId={rowActiveOccurrence?.itemId ?? null}
                      activeOccurrenceToolNodeId={rowActiveOccurrence?.toolNodeId ?? null}
                      activeOccurrenceIndex={rowActiveOccurrence?.occurrenceIndex ?? null}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {isMinimal ? (
        <ContainerFind
          containerRef={containerRef}
          active={isChatTabActive}
          placeholder="Search messages…"
          onBeforeJump={suspendAutoScroll}
        />
      ) : (
        <MessageSearch
          key={searchOpen ? 'open' : 'closed'}
          refocus={searchRefocus}
          open={searchOpen && isChatTabActive}
          onOpenChange={setSearchOpen}
          query={searchQuery}
          onQueryChange={setSearchQuery}
          targets={searchTargets}
          onJump={handleSearchJump}
        />
      )}
      {/* A draft has no session to keep quotes for yet. */}
      {quoteTargetSession && (
        <QuoteSelectionPopover containerRef={containerRef} sessionPath={quoteTargetSession} />
      )}
      <UserMessageMiniMap
        turns={turns}
        containerRef={containerRef}
        activeUserMessageIndex={activeUserMessageIndex}
        onScrollToIndex={handleScrollToIndex}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-linear-to-b from-background to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-linear-to-t from-background to-transparent" />
      {/* Above the fades so the thumb never dissolves at its ends. */}
      <ThinScrollbar
        viewportRef={containerRef}
        contentRef={contentRef}
        onDragStart={suspendAutoScroll}
        onDragEnd={restoreFollow}
        className="absolute top-0 right-0.5 bottom-0"
      />
      {showScrollButton && (
        <button
          type="button"
          onClick={handleScrollToBottom}
          className="absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center justify-center rounded-full border-[0.5px] border-border bg-background/90 shadow-md backdrop-blur-sm transition-opacity hover:bg-muted size-9"
        >
          <IconArrowDown className="size-5 text-muted-foreground" />
        </button>
      )}
    </div>
  );
});
