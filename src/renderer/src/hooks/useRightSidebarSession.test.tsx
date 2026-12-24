// @vitest-environment jsdom
import { useLayoutEffect, useRef } from 'react';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../testing/jsdomSetup';
import { RIGHT_SIDEBAR_DEFAULT_WIDTH } from '../lib/layoutConstants';
import { defaultPanelTabsState } from '../lib/panelTabs';
import { useAppStore } from '../state/appStore';
import { usePanelTabsStore } from '../state/panelTabsStore';
import { forgetRightSidebarSessions } from '../state/rightSidebarSessions';
import { useRightSidebarSession } from './useRightSidebarSession';

function Probe({
  sessionPath,
  onLayout,
}: {
  sessionPath: string | null;
  onLayout?: () => void;
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useRightSidebarSession(sessionPath, ref);
  useLayoutEffect(() => {
    onLayout?.();
  });
  return <div ref={ref} />;
}

beforeEach(() => {
  forgetRightSidebarSessions();
  useAppStore.setState({
    activeSessionPath: '/sessions/a.jsonl',
    rightSidebarOpen: true,
    rightSidebarWidth: RIGHT_SIDEBAR_DEFAULT_WIDTH,
  });
  usePanelTabsStore.setState(defaultPanelTabsState());
});

describe('useRightSidebarSession', () => {
  it('shows the new session its own sidebar and leaves the left panel alone', () => {
    const view = render(<Probe sessionPath="/sessions/a.jsonl" />);
    act(() => {
      usePanelTabsStore.getState().addTab('files', 'left');
      usePanelTabsStore.getState().addTab('files', 'right');
      useAppStore.setState({ rightSidebarOpen: false, rightSidebarWidth: 480 });
    });

    act(() => view.rerender(<Probe sessionPath="/sessions/b.jsonl" />));
    expect(useAppStore.getState().rightSidebarOpen).toBe(true);
    expect(useAppStore.getState().rightSidebarWidth).toBe(RIGHT_SIDEBAR_DEFAULT_WIDTH);
    expect(usePanelTabsStore.getState().tabsBySide.right).toEqual([]);
    expect(usePanelTabsStore.getState().tabsBySide.left.map((tab) => tab.type)).toEqual([
      'chat',
      'files',
    ]);

    act(() => view.rerender(<Probe sessionPath="/sessions/a.jsonl" />));
    expect(useAppStore.getState().rightSidebarOpen).toBe(false);
    expect(useAppStore.getState().rightSidebarWidth).toBe(480);
    expect(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.type)).toEqual(['files']);
  });

  it('swaps before paint, in the same commit as the session change', () => {
    const layouts: string[][] = [];
    const record = (): void => {
      layouts.push(usePanelTabsStore.getState().tabsBySide.right.map((tab) => tab.type));
    };
    const view = render(<Probe sessionPath="/sessions/a.jsonl" onLayout={record} />);
    act(() => usePanelTabsStore.getState().addTab('files', 'right'));
    layouts.length = 0;

    act(() => view.rerender(<Probe sessionPath="/sessions/b.jsonl" onLayout={record} />));
    expect(layouts[0]).toEqual([]);
  });

  it('switches the width transition off while the swap lands, then back on', () => {
    const frames = stubFrames();
    const view = render(<Probe sessionPath="/sessions/a.jsonl" />);
    const element = view.container.firstElementChild;
    expect(element).not.toBeNull();
    act(() => useAppStore.setState({ rightSidebarWidth: 480 }));

    act(() => view.rerender(<Probe sessionPath="/sessions/b.jsonl" />));
    expect(element?.hasAttribute('data-panel-swapping')).toBe(true);

    act(() => frames.flush());
    expect(element?.hasAttribute('data-panel-swapping')).toBe(true);
    act(() => frames.flush());
    expect(element?.hasAttribute('data-panel-swapping')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('keeps the transition off for a rapid second switch and never touches a drag', () => {
    const frames = stubFrames();
    const view = render(<Probe sessionPath="/sessions/a.jsonl" />);
    const element = view.container.firstElementChild;
    expect(element).not.toBeNull();
    element?.setAttribute('data-panel-resizing', '');

    act(() => view.rerender(<Probe sessionPath="/sessions/b.jsonl" />));
    act(() => frames.flush());
    act(() => view.rerender(<Probe sessionPath="/sessions/c.jsonl" />));
    act(() => frames.flush());
    expect(element?.hasAttribute('data-panel-swapping')).toBe(true);
    expect(element?.hasAttribute('data-panel-resizing')).toBe(true);

    act(() => frames.flush());
    expect(element?.hasAttribute('data-panel-swapping')).toBe(false);
    expect(element?.hasAttribute('data-panel-resizing')).toBe(true);
    vi.unstubAllGlobals();
  });
});

function stubFrames(): { flush: () => void } {
  const pending = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void pending.delete(id));
  return {
    flush: () => {
      const callbacks = [...pending.entries()];
      pending.clear();
      for (const [, callback] of callbacks) callback(0);
    },
  };
}
