import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  MESSAGE_ROW_GAP,
  RIGHT_SIDEBAR_MIN_WIDTH,
  rightSidebarSplitWidth,
} from './layoutConstants';

test('the CSS row gap agrees with the row model', () => {
  // The row spacing rules subtract this variable from the rhythm steps, which is
  // only correct while it equals the gap the virtualizer lays rows out with.
  const css = readFileSync(new URL('../assets/main.css', import.meta.url), 'utf8');
  const declared = css.match(/--message-row-gap:\s*(\d+)px/);
  expect(declared?.[1]).toBe(String(MESSAGE_ROW_GAP));
});

test('the width presets divide the workspace, never the app sidebar', () => {
  const windowWidth = 1440;
  const appSidebarWidth = 244;
  const workspaceWidth = windowWidth - appSidebarWidth;
  const widthFor = (rightFraction: number): number =>
    rightSidebarSplitWidth({ windowWidth, appSidebarWidth, rightFraction });

  expect(widthFor(1 / 3)).toBe(Math.round(workspaceWidth / 3));
  expect(widthFor(1 / 2)).toBe(workspaceWidth / 2);
  expect(widthFor(2 / 3)).toBe(Math.round((workspaceWidth / 3) * 2));
  expect(widthFor(1)).toBe(workspaceWidth);
  expect(workspaceWidth - widthFor(2 / 3)).toBe(Math.round(workspaceWidth / 3));
});

test('a preset narrower than the sidebar minimum keeps the minimum', () => {
  expect(
    rightSidebarSplitWidth({ windowWidth: 700, appSidebarWidth: 244, rightFraction: 1 / 3 }),
  ).toBe(RIGHT_SIDEBAR_MIN_WIDTH);
});
