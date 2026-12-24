import { useLayoutEffect, useRef, type RefObject } from 'react';
import { PANEL_RESIZING_ATTRIBUTE } from './usePanelResize';
import { rightSidebarSessionKey, switchRightSidebarSession } from '../state/rightSidebarSessions';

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
  useLayoutEffect(() => {
    const nextKey = rightSidebarSessionKey(activeSessionPath);
    const previousKey = keyRef.current;
    if (previousKey === nextKey) return;
    keyRef.current = nextKey;
    const element = sidebarRef.current;
    element?.setAttribute(PANEL_RESIZING_ATTRIBUTE, '');
    switchRightSidebarSession(previousKey, nextKey);
    if (!element) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => element.removeAttribute(PANEL_RESIZING_ATTRIBUTE));
    });
  }, [activeSessionPath, sidebarRef]);
}
