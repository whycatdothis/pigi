import { useLayoutEffect, useRef, type RefObject } from 'react';
import { rightSidebarSessionKey, switchRightSidebarSession } from '../state/rightSidebarSessions';

/**
 * Turns the width transition off while a session's sidebar swaps in. Separate
 * from `data-panel-resizing`, which a drag owns and must not be cleared here.
 */
const PANEL_SWAP_ATTRIBUTE = 'data-panel-swapping';

/**
 * Gives the active session its own right sidebar. The swap runs before the new
 * session paints, with the width transition off until that frame is on screen,
 * so a different width or open state arrives settled, not animated.
 */
export function useRightSidebarSession(
  activeSessionPath: string | null,
  sidebarRef: RefObject<HTMLDivElement | null>,
): void {
  const keyRef = useRef(rightSidebarSessionKey(activeSessionPath));
  const frameRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const nextKey = rightSidebarSessionKey(activeSessionPath);
    const previousKey = keyRef.current;
    if (previousKey === nextKey) return;
    keyRef.current = nextKey;
    const element = sidebarRef.current;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    element?.setAttribute(PANEL_SWAP_ATTRIBUTE, '');
    switchRightSidebarSession(previousKey, nextKey);
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        element?.removeAttribute(PANEL_SWAP_ATTRIBUTE);
      });
    });
  }, [activeSessionPath, sidebarRef]);

  useLayoutEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );
}
