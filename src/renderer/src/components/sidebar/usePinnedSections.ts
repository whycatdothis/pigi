import { useCallback, useEffect, useRef, useState } from 'react';

type SectionInput = {
  id: string;
  visible: boolean;
};

/**
 * Pinned section headers under the sidebar's action buttons.
 *
 * The first visible section always pins. Each subsequent section pins when
 * any earlier section is collapsed, or when the list is scrolled to it.
 * Adding a section only needs a new entry in the input array.
 *
 * `sections` is expected to be rebuilt every render (headers close over
 * per-render state), so nothing here is memoized.
 */
export function usePinnedSections(
  sections: SectionInput[],
  collapsedIds: ReadonlySet<string>,
): {
  pinnedIds: ReadonlySet<string>;
  slotsRef: React.RefObject<HTMLDivElement | null>;
  contentRef: React.RefObject<HTMLDivElement | null>;
  handleScroll: (event: React.UIEvent<HTMLDivElement>) => void;
  keepViewportOnExpand: (id: string) => void;
} {
  const [scrolledToId, setScrolledToId] = useState<string | null>(null);
  const slotsRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // A section's header height is constant, so measuring it once is enough.
  const slotHeightsRef = useRef(new Map<string, number>());

  const visibleSections = sections.filter((section) => section.visible);
  const collapsedBefore = (index: number): boolean =>
    visibleSections.slice(0, index).some((section) => collapsedIds.has(section.id));

  useEffect(() => {
    const slots = slotsRef.current;
    if (!slots) return;
    for (const element of slots.children) {
      const id = (element as HTMLElement).dataset.sectionSlot;
      if (id) slotHeightsRef.current.set(id, element.getBoundingClientRect().height);
    }
  });

  const pinnedIds = new Set(
    visibleSections
      .filter(
        (_, index) =>
          index === 0 || collapsedBefore(index) || scrolledToId === visibleSections[index].id,
      )
      .map((section) => section.id),
  );

  /**
   * The section the list is scrolled to.
   *
   * Judged in scroll coordinates, never element rects: pinning pushes the
   * scroll content down, the browser compensates scrollTop, and a rect
   * comparison then flips back on the next frame — the trigger would oscillate
   * by one slot height forever. A group's offset from the scroll origin
   * (`rect.top - content.top + scrollTop`) is invariant under that. The line is
   * `scrollTop >= offset - pinnedHeight`, so pinning lowers the threshold for
   * the section already pinned: the hysteresis that kills the loop.
   */
  const sectionAtScrollTop = (content: HTMLDivElement): string | null => {
    const contentTop = content.getBoundingClientRect().top;
    const groups = content.querySelectorAll('[data-sidebar="group"]');
    let pinnedHeight = 0;
    let found: string | null = null;
    for (let index = 0; index < visibleSections.length; index++) {
      const group = groups[index];
      if (!group) break;
      const offset = group.getBoundingClientRect().top - contentTop + content.scrollTop;
      const pinned =
        index === 0 || collapsedBefore(index) || content.scrollTop >= offset - pinnedHeight;
      // Offsets grow with the index, so the first miss ends the search.
      if (!pinned) break;
      found = visibleSections[index].id;
      pinnedHeight += slotHeightsRef.current.get(found) ?? 0;
    }
    return found;
  };

  const handleScroll = (event: React.UIEvent<HTMLDivElement>): void => {
    if (!slotsRef.current) return;
    setScrolledToId(sectionAtScrollTop(event.currentTarget));
  };

  /**
   * Call before expanding a collapsed section. The section's content mounts
   * above whatever is scrolled into view, which would shift the viewport by
   * the content's height; anchor to the next group and restore its position
   * after layout.
   */
  const keepViewportOnExpand = useCallback(
    (id: string) => {
      const content = contentRef.current;
      if (!content) return;
      const groups = [...content.querySelectorAll('[data-sidebar="group"]')];
      const index = visibleSections.findIndex((section) => section.id === id);
      const anchor = index >= 0 ? (groups[index + 1] ?? null) : null;
      if (!anchor) return;
      const anchorTopBefore = anchor.getBoundingClientRect().top;
      requestAnimationFrame(() => {
        // Second frame: let Chromium's scroll anchoring settle first, then
        // correct only the residual shift.
        requestAnimationFrame(() => {
          const shift = anchor.getBoundingClientRect().top - anchorTopBefore;
          if (shift !== 0) content.scrollTop += shift;
        });
      });
    },
    [visibleSections],
  );

  return { pinnedIds, slotsRef, contentRef, handleScroll, keepViewportOnExpand };
}
