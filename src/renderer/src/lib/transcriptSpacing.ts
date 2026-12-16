import type { RenderItem } from './readGrouping';
import { hasAssistantText } from './assistantText';

/**
 * Trailing space a transcript row needs between itself and the next row.
 *
 * A row that ends a reply keeps a hover action band, and the band plus the base
 * row gap already separates it from the next turn, so it asks for nothing more.
 * Rows in the middle of a reply follow two rules only: neighbours of the same
 * kind sit at that kind's step, neighbours of different kinds sit at the
 * kind-change step. Reasoning and tool work are different groups of a reply, so
 * any change of kind is the widest gap inside it.
 */
export type RowSpace = 'text' | 'surface' | 'kind-change';

/** What a row looks like at the edge that faces a neighbour. */
type RowKind = 'prose' | 'card' | 'thinking';

function isUserItem(item: RenderItem | undefined): boolean {
  return item?.type === 'node' && item.node.role === 'user';
}

/** Tool cards, read groups and custom messages are one kind of thing: a
 *  bordered surface. */
function isCardItem(item: RenderItem): boolean {
  return (
    item.type === 'readGroup' ||
    item.node.role === 'tool' ||
    (item.node.role === 'system' && item.node.kind === 'custom')
  );
}

function hasThinkingCard(item: RenderItem): boolean {
  if (item.type !== 'node') return false;
  const node = item.node;
  return node.role === 'assistant' && node.thinking.length > 0;
}

function hasProse(item: RenderItem): boolean {
  if (item.type !== 'node') return false;
  const node = item.node;
  return node.role === 'assistant' && hasAssistantText(node);
}

function hasErrorCard(item: RenderItem): boolean {
  if (item.type !== 'node') return false;
  const node = item.node;
  return node.role === 'assistant' && Boolean(node.errorMessage);
}

/**
 * The two kinds a row presents to its neighbours.
 *
 * A reply renders its parts in one order — thinking card, prose, error card — so
 * the top edge is the first part that exists and the bottom edge is the last.
 * Writing that order once keeps the two edges from disagreeing.
 */
function rowEdges(item: RenderItem): { leading: RowKind; trailing: RowKind } {
  if (isCardItem(item)) return { leading: 'card', trailing: 'card' };
  const parts: RowKind[] = [];
  if (hasThinkingCard(item)) parts.push('thinking');
  if (hasProse(item)) parts.push('prose');
  if (hasErrorCard(item)) parts.push('card');
  const leading = parts[0] ?? 'prose';
  const trailing = parts[parts.length - 1] ?? 'prose';
  return { leading, trailing };
}

function spaceBetween(current: RowKind, next: RowKind): RowSpace {
  if (current !== next) return 'kind-change';
  return current === 'prose' ? 'text' : 'surface';
}

export function rowSpaceFor(
  current: RenderItem,
  next: RenderItem | undefined,
  currentHasActionBand: boolean,
): RowSpace | undefined {
  if (!next || isUserItem(next)) {
    // The action band supplies the turn boundary; a row that cannot render one
    // still needs its gutters, or the turn would collapse to the base row gap.
    return currentHasActionBand ? undefined : 'kind-change';
  }
  if (isUserItem(current)) return undefined;
  return spaceBetween(rowEdges(current).trailing, rowEdges(next).leading);
}

/** The next row that belongs to a reply; system notices never end one. */
export function nextReplyItem(items: RenderItem[], index: number): RenderItem | undefined {
  for (let next = index + 1; next < items.length; next += 1) {
    const item = items[next];
    if (item.type === 'node' && item.node.role === 'system') continue;
    return item;
  }
  return undefined;
}

/** Reply actions render on the final row of a reply, never in the middle. */
export function rowShowsActions(next: RenderItem | undefined): boolean {
  return !next || isUserItem(next);
}
