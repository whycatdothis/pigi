import { useEffect, useRef } from 'react';
import { FIT_DEBOUNCE_MS, terminalController } from './terminalController';

/** A standalone terminal owned by one panel tab. The PTY survives tab switches. */
export default function TerminalSurface({
  surfaceKey,
  cwd,
}: {
  surfaceKey: string;
  cwd: string;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    terminalController.mountSurface(surfaceKey, cwd, container);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => terminalController.fitSurface(surfaceKey), FIT_DEBOUNCE_MS);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      terminalController.detachSurface(surfaceKey);
    };
  }, [surfaceKey, cwd]);

  return (
    <div
      ref={containerRef}
      onMouseDown={() => terminalController.focusSurface(surfaceKey)}
      className="h-full min-h-0 w-full overflow-hidden p-2 text-foreground"
    />
  );
}
