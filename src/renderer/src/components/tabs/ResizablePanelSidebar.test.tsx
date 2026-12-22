// @vitest-environment jsdom
import { useRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../testing/jsdomSetup';
import ResizablePanelSidebar from './ResizablePanelSidebar';
import { TAB_SIDEBAR_WIDTH_PROPERTY } from '../../lib/layoutConstants';

function Harness(): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={panelRef} data-testid="panel">
      <ResizablePanelSidebar panelRef={panelRef} defaultWidth={256} ariaLabel="Resize test sidebar">
        <div>tree</div>
      </ResizablePanelSidebar>
    </div>
  );
}

afterEach(cleanup);

describe('ResizablePanelSidebar', () => {
  it('resizes from the left edge and clamps to the viewer minimum', () => {
    render(<Harness />);
    const panel = screen.getByTestId('panel');
    Object.defineProperty(panel, 'clientWidth', { configurable: true, value: 800 });
    const handle = screen.getByRole('separator', { name: 'Resize test sidebar' });
    const sidebar = handle.parentElement;
    expect(sidebar).not.toBeNull();

    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 500 });
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 420 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 420 }));
    expect(sidebar?.style.getPropertyValue(TAB_SIDEBAR_WIDTH_PROPERTY)).toBe('336px');

    fireEvent.pointerDown(handle, { button: 0, pointerId: 2, clientX: 500 });
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientX: 900 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 2, clientX: 900 }));
    expect(sidebar?.style.getPropertyValue(TAB_SIDEBAR_WIDTH_PROPERTY)).toBe('180px');

    fireEvent.pointerDown(handle, { button: 0, pointerId: 3, clientX: 500 });
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 3, clientX: 100 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3, clientX: 100 }));
    expect(sidebar?.style.getPropertyValue(TAB_SIDEBAR_WIDTH_PROPERTY)).toBe('580px');
  });
});
