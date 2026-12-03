import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';
import type { Editor } from '@tiptap/core';
import ChatInput from './index';
import '../../assets/main.css';

type ComposerElement = HTMLElement & { editor?: Editor };

const noop = (): void => {};

/** Two lines of one paragraph: the shape the old floating button reshaped. */
const TWO_LINES = {
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'first line' },
        { type: 'hardBreak' },
        { type: 'text', text: 'second line' },
      ],
    },
  ],
};

async function mountComposer(): Promise<HTMLElement> {
  const screen = await render(
    <ChatInput
      onSend={noop}
      onFollowUp={noop}
      onAbort={noop}
      onSlashCommand={noop}
      isStreaming={false}
      gitBranch={null}
      gitCwd=""
      restoreInputs={null}
      onRestoredInputs={noop}
      onRefreshGitBranch={async () => {}}
      session={null}
      modelOptions={[]}
      thinkingLevelOptions={[]}
      skillOptions={[]}
      userHistory={[]}
      onSelectModel={noop}
      onSelectThinkingLevel={noop}
      onRequestModelRefresh={noop}
      recentProjects={[
        { path: '/repo/alpha', name: 'alpha' },
        { path: '/repo/beta', name: 'beta' },
      ]}
    />,
  );

  const composer = screen.container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer) throw new Error('no composer is on the page');
  await expect.poll(() => Boolean(composer.editor)).toBe(true);

  composer.editor?.commands.setContent(TWO_LINES);
  return screen.container;
}

/** Left edge of the line whose text is `text`. */
function lineLeft(container: HTMLElement, text: string): number {
  const composer = container.querySelector('[data-testid=chat-composer]');
  if (!composer) throw new Error('no composer is on the page');
  const walker = document.createTreeWalker(composer, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent !== text) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect().left;
  }
  throw new Error(`no line reads "${text}"`);
}

test('every line starts at the composer’s left edge, and the directory button sits below', async () => {
  const container = await mountComposer();
  const composer = container.querySelector('[data-testid=chat-composer]');
  if (!composer) throw new Error('no composer is on the page');
  const button = container.querySelector('button[aria-label="Add directory"]');
  if (!button) throw new Error('no Add-directory button is on the page');

  // The button lives in the bottom addon row: below the editor's box and
  // outside the text column, so no line has to make room for it.
  const buttonBox = button.getBoundingClientRect();
  const composerBox = composer.getBoundingClientRect();
  expect(buttonBox.top).toBeGreaterThanOrEqual(composerBox.bottom);
  // Both lines start at the same left edge: nothing floats over the text.
  expect(lineLeft(container, 'first line')).toBeCloseTo(lineLeft(container, 'second line'), 0);

  // The button is what the popover anchors to, so it must win the hit test.
  const overButton = document.elementFromPoint(
    buttonBox.left + buttonBox.width / 2,
    buttonBox.top + buttonBox.height / 2,
  );
  expect(overButton).toBe(button);
});

test('typing $ opens the directory picker, and the pick consumes the trigger', async () => {
  const container = await mountComposer();
  const composer = container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer?.editor) throw new Error('no composer is on the page');

  composer.editor.commands.setContent('');
  composer.editor.commands.focus('end');
  composer.editor.commands.insertContent('look in $');

  // The picker lists the recent projects, portalled out of the composer.
  const row = await expect
    .poll(() => document.querySelector('[data-slot=command-item]'))
    .not.toBeNull()
    .then(() => {
      const first = document.querySelector<HTMLElement>('[data-slot=command-item]');
      if (!first) throw new Error('the picker listed no directory');
      return first;
    });
  expect(row.textContent).toContain('alpha');
  row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  row.dispatchEvent(new MouseEvent('click', { bubbles: true }));

  await expect.poll(() => composer.editor?.getText()).toBe('look in /repo/alpha/ ');
});

test('the keyboard stays in the prompt while the $ picker is open', async () => {
  const container = await mountComposer();
  const composer = container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer?.editor) throw new Error('no composer is on the page');

  composer.editor.commands.setContent('');
  composer.editor.commands.focus('end');
  composer.editor.commands.insertContent('echo $');
  await expect.poll(() => document.querySelector('[data-slot=command-item]')).not.toBeNull();

  // A keystroke after the `$` belongs to the prompt: the popover must not have
  // taken focus, or `$HOME` would land in the filter and the prompt would send
  // as a bare `$`.
  expect(document.activeElement?.getAttribute('data-testid')).toBe('chat-composer');
  composer.editor.commands.insertContent('HOME');
  await expect.poll(() => composer.editor?.getText()).toBe('echo $HOME');
});

test('a $ inside a word is ordinary text, not a trigger', async () => {
  const container = await mountComposer();
  const composer = container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer?.editor) throw new Error('no composer is on the page');

  composer.editor.commands.setContent('');
  composer.editor.commands.focus('end');
  composer.editor.commands.insertContent('costs 5$');

  // Give the plugin a beat to (not) open.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(document.querySelector('[data-slot=command-item]')).toBeNull();
});

test('text typed after $ filters the list without reaching the filter box', async () => {
  const container = await mountComposer();
  const composer = container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer?.editor) throw new Error('no composer is on the page');

  composer.editor.commands.setContent('');
  composer.editor.commands.focus('end');
  composer.editor.commands.insertContent('look in $bet');

  await expect
    .poll(() =>
      [...document.querySelectorAll('[data-slot=command-item]')].map((item) => item.textContent),
    )
    .toEqual(['beta']);
  // The prompt still owns the text; the filter box only mirrors it.
  expect(composer.editor.getText()).toBe('look in $bet');
});
