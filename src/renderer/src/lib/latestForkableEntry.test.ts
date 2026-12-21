import { describe, expect, it } from 'vitest';
import type { SessionTreeEntry } from '../../../shared/ipcContract';
import { latestForkableEntry } from './latestForkableEntry';

function entry(
  id: string,
  parentId: string | null,
  kind: SessionTreeEntry['kind'],
): SessionTreeEntry {
  return { id, parentId, kind, timestamp: 0, preview: id };
}

describe('latestForkableEntry', () => {
  it('forks before the latest user message', () => {
    const tree = {
      leafId: 'u2',
      visibleLeafId: 'u2',
      entries: [
        entry('u1', null, 'user'),
        entry('a1', 'u1', 'assistant'),
        entry('u2', 'a1', 'user'),
      ],
    };
    expect(latestForkableEntry(tree)).toEqual({ entryId: 'u2', position: 'before' });
  });

  it('keeps the latest answer or tool result in the fork', () => {
    const tree = {
      leafId: 'a2',
      visibleLeafId: 'a2',
      entries: [
        entry('u1', null, 'user'),
        entry('a1', 'u1', 'assistant'),
        entry('r1', 'a1', 'toolResult'),
        entry('a2', 'r1', 'assistant'),
      ],
    };
    expect(latestForkableEntry(tree)).toEqual({ entryId: 'a2', position: 'at' });
  });

  it('skips notices above the last message and returns null for an empty tree', () => {
    const tree = {
      leafId: 'c1',
      visibleLeafId: 'c1',
      entries: [
        entry('u1', null, 'user'),
        entry('a1', 'u1', 'assistant'),
        entry('c1', 'a1', 'compaction'),
      ],
    };
    expect(latestForkableEntry(tree)).toEqual({ entryId: 'a1', position: 'at' });
    expect(latestForkableEntry({ leafId: null, visibleLeafId: null, entries: [] })).toBeNull();
  });

  it('stops on a parent cycle', () => {
    const tree = {
      leafId: 'a',
      visibleLeafId: 'a',
      entries: [entry('a', 'b', 'compaction'), entry('b', 'a', 'branchSummary')],
    };
    expect(latestForkableEntry(tree)).toBeNull();
  });
});
