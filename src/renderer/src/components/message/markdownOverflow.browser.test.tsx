import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import { requireElement } from '../../testing/domQuery';
import type { ToolNode } from '../../state/transcriptController';
import MarkdownMessage from './markdownMessage';
import ToolBlock from './ToolBlock';
// The block rules are the app's own CSS: this layer measures the real thing.
import '../../assets/main.css';

const WIDE_LINE = 'const value = compute(1) + anotherCall(2) + yetAnother(3) + more(4);';
/** Unbreakable, so the table overflows instead of wrapping its cells. */
const WIDE_TOKEN = 'src/renderer/src/components/message/markdownOverflow.browser.test.tsx';

const REPLY = [
  '```ts',
  ...Array.from({ length: 12 }, () => WIDE_LINE),
  '```',
  '',
  '| path | what |',
  '| --- | --- |',
  `| ${WIDE_TOKEN} | ${WIDE_TOKEN} |`,
].join('\n');

function toolNode(overrides: Partial<ToolNode>): ToolNode {
  return {
    id: 'tool-1',
    role: 'tool',
    toolCallId: 'call-1',
    name: 'grep',
    args: { pattern: 'needle', path: 'src' },
    status: 'success',
    output: '',
    isError: false,
    startedAt: 1_700_000_000_000,
    durationMs: 12,
    ...overrides,
  };
}

/**
 * Chrome 145+ gives a nested scroll container the macOS elastic overscroll on
 * the axes it cannot consume. `overflow-x: auto` alone also makes the block
 * scroll vertically, so a wheel with any sideways component (a trackpad flick
 * always has one) latched onto the block, found its vertical delta unusable and
 * stretched the whole block instead of scrolling the transcript.
 *
 * `overscroll-behavior-x: none` is not the fix: Chromium cuts the scroll chain
 * when a non-zero axis may not propagate, so it swallowed the same gesture
 * entirely. Taking vertical scrolling away from the block is what both stops
 * the stretch and lets the gesture through to the list.
 */
test('every block that scrolls sideways is a horizontal-only scroller', async () => {
  // A fixed column like the transcript's: without it the blocks are as wide as
  // their content and never overflow.
  const screen = await render(
    <div className="text-body" style={{ width: 420 }}>
      <MarkdownMessage text={REPLY} />
      <ToolBlock node={toolNode({ name: 'bash', output: WIDE_LINE.repeat(4) })} />
    </div>,
  );

  const code = requireElement<HTMLElement>('.markdown-body pre', screen.container);
  const table = requireElement<HTMLElement>('.markdown-table-wrapper', screen.container);
  const output = requireElement<HTMLElement>('[data-testid^="tool-block-"] pre', screen.container);
  // The mermaid shell and the tab strips are not reached by a markdown render:
  // the classes are the contract, so the rule is measured on the class itself.
  const mermaid = document.createElement('div');
  mermaid.className = 'mermaid-diagram-body';
  document.body.appendChild(mermaid);

  try {
    for (const block of [code, table, output, mermaid]) {
      const style = getComputedStyle(block);
      expect(style.overflowX).toBe('auto');
      expect(style.overflowY).toBe('hidden');
      // The gesture must reach the list: no axis may cut the scroll chain.
      expect(style.overscrollBehaviorX).toBe('auto');
      expect(style.overscrollBehaviorY).toBe('auto');
    }

    // Guard the premise: these blocks really do overflow, so the assertions
    // above are about live scrollers and not empty ones.
    expect(code.scrollWidth).toBeGreaterThan(code.clientWidth);
    expect(table.scrollWidth).toBeGreaterThan(table.clientWidth);
    expect(output.scrollWidth).toBeGreaterThan(output.clientWidth);

    // The horizontal scroller still works: the rule removes an axis, not the block.
    expect(code.scrollLeft).toBe(0);
    code.scrollLeft = 40;
    expect(code.scrollLeft).toBe(40);
  } finally {
    mermaid.remove();
  }
});
