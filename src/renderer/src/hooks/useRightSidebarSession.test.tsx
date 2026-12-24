// @vitest-environment jsdom
import { useRef } from 'react';
import { act, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../testing/jsdomSetup';
import { RIGHT_SIDEBAR_DEFAULT_WIDTH } from '../lib/layoutConstants';
import { defaultPanelTabsState } from '../lib/panelTabs';
import { useAppStore } from '../state/appStore';
import { usePanelTabsStore } from '../state/panelTabsStore';
import { forgetRightSidebarSessions } from '../state/rightSidebarSessions';
import { useRightSidebarSession } from './useRightSidebarSession';

function Probe({ sessionPath }: { sessionPath: string | null }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useRightSidebarSession(sessionPath, ref);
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

  it('switches the width transition off while the swap lands, then back on', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    const view = render(<Probe sessionPath="/sessions/a.jsonl" />);
    const element = view.container.firstElementChild;
    expect(element).not.toBeNull();
    act(() => useAppStore.setState({ rightSidebarWidth: 480 }));

    act(() => view.rerender(<Probe sessionPath="/sessions/b.jsonl" />));
    expect(element?.hasAttribute('data-panel-resizing')).toBe(true);

    act(() => frames.shift()?.(0));
    expect(element?.hasAttribute('data-panel-resizing')).toBe(true);
    act(() => frames.shift()?.(0));
    expect(element?.hasAttribute('data-panel-resizing')).toBe(false);
    vi.unstubAllGlobals();
  });
});
