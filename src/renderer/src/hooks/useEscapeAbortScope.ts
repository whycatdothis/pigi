import { useEffect, useRef } from 'react';
import { escapeAbortScopeOf } from '../lib/focusScopes';

/**
 * Abort this session when Escape is pressed with focus inside its own abort
 * scope. Inactive/closed tabs never fire, even if a hidden element kept focus.
 */
export function useEscapeAbortScope({
  sessionPath,
  active,
  busy,
  onAbort,
}: {
  sessionPath: string | null;
  active: boolean;
  busy: boolean;
  onAbort: () => void | Promise<void>;
}): void {
  const abortingRef = useRef(false);

  useEffect(() => {
    if (!sessionPath || !active || !busy) return;
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (escapeAbortScopeOf(document.activeElement) !== sessionPath) return;
      if (abortingRef.current) return;
      abortingRef.current = true;
      Promise.resolve(onAbort()).finally(() => {
        abortingRef.current = false;
      });
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sessionPath, active, busy, onAbort]);
}
