import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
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

/** Clear the composer, put the caret in it, and type like a user would. */
async function typeInComposer(container: HTMLElement, text: string): Promise<ComposerElement> {
  const composer = container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer?.editor) throw new Error('no composer is on the page');
  composer.editor.commands.clearContent();
  await userEvent.click(composer);
  await userEvent.type(composer, text);
  return composer;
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
  const button = container.querySelector('button[aria-label="directory"]');
  if (!button) throw new Error('no directory button is on the page');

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
  expect(overButton === button || button.contains(overButton)).toBe(true);
});

test('typing $ opens the directory list above the composer with the caret in its filter', async () => {
  const container = await mountComposer();
  await typeInComposer(container, 'look in $');

  // The caret moves into the filter, so the next keystroke filters the list
  // instead of reaching the prompt.
  await expect
    .poll(() => document.activeElement?.getAttribute('data-testid'))
    .toBe('directory-filter');

  // The same inline surface as the `@` list: above the prompt, not a dialog.
  const list = document.querySelector('[data-testid=directory-picker]');
  if (!list) throw new Error('the directory list is not on the page');
  const composerBox = container
    .querySelector('[data-testid=chat-composer]')!
    .getBoundingClientRect();
  expect(list.getBoundingClientRect().bottom).toBeLessThanOrEqual(composerBox.top);
  expect(getComputedStyle(list).position).toBe('absolute');

  // The trigger button reads the open state in the accent.
  const trigger = container.querySelector('[aria-label="directory"]');
  if (!trigger) throw new Error('no directory trigger is on the page');
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  const glyph = trigger.querySelector('span');
  if (!glyph) throw new Error('the directory trigger has no glyph');
  expect(getComputedStyle(glyph).color).not.toBe(getComputedStyle(trigger).color);
});

test('the system dialog is the list’s last row, always reachable while filtering', async () => {
  const container = await mountComposer();
  await typeInComposer(container, 'look in $');
  await expect.poll(() => document.querySelector('[data-testid=directory-filter]')).not.toBeNull();

  const rows = [...document.querySelectorAll('[data-testid=directory-picker] button')];
  expect(rows.at(-1)?.textContent).toContain('Open directory');
  expect(rows.filter((row) => row.getAttribute('role') === 'option')).toHaveLength(2);
});

test('Enter in the filter picks a directory instead of sending', async () => {
  const container = await mountComposer();
  const composer = await typeInComposer(container, 'look in $');
  await expect
    .poll(() => document.activeElement?.getAttribute('data-testid'))
    .toBe('directory-filter');

  // Typed into the filter the caret is in, not into the prompt.
  await userEvent.type(container.ownerDocument.activeElement as HTMLElement, 'bet');
  expect(composer.editor?.getText()).toBe('look in $');
  await expect
    .poll(() => [...document.querySelectorAll('[role=option]')].map((item) => item.textContent))
    .toEqual(['beta']);

  await userEvent.keyboard('{Enter}');
  // The pick replaces the `$` with a chip and closes the list.
  await expect.poll(() => composer.editor?.getText()).toBe('look in /repo/beta/ ');
  await expect.poll(() => document.querySelector('[data-testid=directory-picker]')).toBeNull();
});

test('Escape closes the list, keeps the $, and puts the caret back', async () => {
  const container = await mountComposer();
  const composer = await typeInComposer(container, 'echo $');
  await expect.poll(() => document.querySelector('[role=option]')).not.toBeNull();

  await userEvent.keyboard('{Escape}');
  await expect.poll(() => document.querySelector('[data-testid=directory-picker]')).toBeNull();
  // Dismissing is not a pick: the `$` is left as ordinary text, and the caret
  // returns to the prompt so the next keystroke lands there.
  expect(composer.editor?.getText()).toBe('echo $');
  await expect
    .poll(() => document.activeElement?.getAttribute('data-testid'))
    .toBe('chat-composer');
  await userEvent.keyboard('HOME');
  expect(composer.editor?.getText()).toBe('echo $HOME');
});

test('the directory button toggles the list instead of reopening it', async () => {
  const container = await mountComposer();
  const button = container.querySelector<HTMLButtonElement>('button[aria-label="directory"]');
  if (!button) throw new Error('no directory button is on the page');

  await userEvent.click(button);
  await expect.poll(() => document.querySelector('[data-testid=directory-picker]')).not.toBeNull();

  await userEvent.click(button);
  await expect.poll(() => document.querySelector('[data-testid=directory-picker]')).toBeNull();
});

test('a $ inside a word is ordinary text, not a trigger', async () => {
  const container = await mountComposer();
  await typeInComposer(container, 'costs 5$');

  // Give the list a beat to (not) open.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(document.querySelector('[data-testid=directory-picker]')).toBeNull();
  expect(document.activeElement?.getAttribute('data-testid')).toBe('chat-composer');
});

test('the command button types a leading / and its second press closes the list', async () => {
  const container = await mountComposer();
  const composer = container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer?.editor) throw new Error('no composer is on the page');
  composer.editor.commands.clearContent();
  await userEvent.click(composer);

  const button = container.querySelector<HTMLButtonElement>('button[aria-label="command"]');
  if (!button) throw new Error('no command button is on the page');

  await userEvent.click(button);
  // The `/` goes to the prompt's first character, the only place a command is
  // read, even though the caret had been in an empty prompt.
  await expect.poll(() => composer.editor?.getText()).toBe('/');
  await expect.poll(() => button.getAttribute('aria-expanded')).toBe('true');

  await userEvent.click(button);
  // Closing leaves the `/` behind: dismissing a picker is not deleting text.
  await expect.poll(() => button.getAttribute('aria-expanded')).toBe('false');
  expect(composer.editor?.getText()).toBe('/');

  await userEvent.click(button);
  // A dismissed list comes back on the next press instead of staying shut.
  await expect.poll(() => button.getAttribute('aria-expanded')).toBe('true');
  expect(composer.editor?.getText()).toBe('/');
});

test('the command button never types a second slash, and walks into the one there', async () => {
  const container = await mountComposer();
  const composer = container.querySelector<ComposerElement>('[data-testid=chat-composer]');
  if (!composer?.editor) throw new Error('no composer is on the page');
  // A hard break is the case where a caret counted in characters would land
  // inside the next line: the break takes a position and contributes none.
  composer.editor.commands.setContent({
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: '/cmd' },
          { type: 'hardBreak' },
          { type: 'text', text: 'more' },
        ],
      },
    ],
  });
  await userEvent.click(composer);

  const button = container.querySelector<HTMLButtonElement>('button[aria-label="command"]');
  if (!button) throw new Error('no command button is on the page');

  await userEvent.click(button);
  expect(composer.editor.getText()).toBe('/cmd\nmore');
  expect(composer.editor.state.selection.from).toBe(5);
});
