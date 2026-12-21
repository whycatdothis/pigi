import type { SessionTree, SessionTreeEntry } from '../../../shared/ipcContract';

export interface ForkPoint {
  entryId: string;
  position: 'before' | 'at';
}

/**
 * The latest message row on the visible path that can start a fork.
 * A user message is left behind for the new session's input box; an answer
 * or tool result stays in the forked history.
 */
export function latestForkableEntry(tree: SessionTree): ForkPoint | null {
  const byId = new Map(tree.entries.map((entry) => [entry.id, entry]));
  const visited = new Set<string>();
  let current: SessionTreeEntry | undefined = tree.visibleLeafId
    ? byId.get(tree.visibleLeafId)
    : undefined;
  while (current) {
    if (visited.has(current.id)) break;
    visited.add(current.id);
    if (current.kind === 'user') return { entryId: current.id, position: 'before' };
    if (current.kind === 'assistant' || current.kind === 'toolResult') {
      return { entryId: current.id, position: 'at' };
    }
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return null;
}
