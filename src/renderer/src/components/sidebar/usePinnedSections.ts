import { useRef, useState } from 'react';

type Section = {
  id: string;
  header: React.ReactNode;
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
  sections: Section[],
  collapsedIds: ReadonlySet<string>,
): {
  pinnedSections: Section[];
  pinnedIds: ReadonlySet<string>;
  slotsRef: React.RefObject<HTMLDivElement | null>;
  handleScroll: (event: React.UIEvent<HTMLDivElement>) => void;
} {
  const [scrolledToId, setScrolledToId] = useState<string | null>(null);
  const slotsRef = useRef<HTMLDivElement>(null);

  const visibleSections = sections.filter((section) => section.visible);
  const pinnedSections = visibleSections.filter(
    (_, index) =>
      index === 0 ||
      visibleSections.slice(0, index).some((section) => collapsedIds.has(section.id)) ||
      scrolledToId === visibleSections[index].id,
  );
  // A pinned section's in-list header copy hides, so the title shows once.
  const pinnedIds = new Set(pinnedSections.map((section) => section.id));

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

  return { pinnedSections, pinnedIds, slotsRef, handleScroll };
}
