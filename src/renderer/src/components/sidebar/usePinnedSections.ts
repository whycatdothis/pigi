import { useCallback, useRef, useState } from 'react';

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

  const visibleSections = sections.filter((section) => section.visible);
  const pinnedIds = new Set(
    visibleSections
      .filter(
        (_, index) =>
          index === 0 ||
          visibleSections.slice(0, index).some((section) => collapsedIds.has(section.id)) ||
          scrolledToId === visibleSections[index].id,
      )
      .map((section) => section.id),
  );

  const handleScroll = (event: React.UIEvent<HTMLDivElement>): void => {
    const slots = slotsRef.current;
    const content = event.currentTarget;
    if (!slots) return;
    const slotBottom = slots.getBoundingClientRect().bottom;
    const groups = content.querySelectorAll('[data-sidebar="group"]');
    // Walk from last to first: the last group whose top is above the slot
    // line is the one we're scrolled to.
    for (let i = groups.length - 1; i >= 0; i--) {
      if (groups[i].getBoundingClientRect().top <= slotBottom) {
        setScrolledToId(visibleSections[i]?.id ?? null);
        return;
      }
    }
    setScrolledToId(null);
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
