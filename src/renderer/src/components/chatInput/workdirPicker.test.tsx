// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../testing/jsdomSetup';

vi.mock('../../services/piAgentClient', () => ({
  getHomeDir: vi.fn(() => '/home/test'),
  pickDirectory: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

import type { ProjectDirectory } from '../../../../shared/ipcContract';
import { toast } from 'sonner';
import { pickDirectory } from '../../services/piAgentClient';
import { WorkdirPicker } from './workdirPicker';

const pickDirectoryMock = vi.mocked(pickDirectory);

const project = (path: string): ProjectDirectory => ({ path, name: path.split('/').pop() ?? path });

const PROJECTS: ProjectDirectory[] = [
  project('/repo/pigi'),
  project('/repo/main'),
  project('/work/other-thing'),
];

function renderPicker(): {
  onPick: ReturnType<typeof vi.fn>;
  onClose: ReturnType<typeof vi.fn>;
  onCancel: ReturnType<typeof vi.fn>;
} {
  const onPick = vi.fn();
  const onClose = vi.fn();
  const onCancel = vi.fn();
  render(
    <WorkdirPicker
      projects={PROJECTS}
      triggerRef={{ current: null }}
      onPick={onPick}
      onClose={onClose}
      onCancel={onCancel}
    />,
  );
  return { onPick, onClose, onCancel };
}

const optionNames = (): string[] =>
  screen.getAllByRole('option').map((option) => option.textContent ?? '');

afterEach(() => {
  cleanup();
});

describe('WorkdirPicker', () => {
  it('lists the recent projects with the system dialog last', async () => {
    renderPicker();
    await screen.findByPlaceholderText('Filter directories');

    expect(optionNames()).toEqual(['pigi', 'main', 'other-thing']);
    const open = screen.getByRole('button', { name: 'Open directory…' });
    expect(open).toBeTruthy();
  });

  it('reaches the Open row with the arrows and picks through the dialog', async () => {
    const { onPick } = renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');
    pickDirectoryMock.mockResolvedValue({ success: true, path: '/picked/dir' });

    // One past the last project is the system dialog, not a wrap to the top.
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });

    await vi.waitFor(() => expect(onPick).toHaveBeenCalledWith('/picked/dir'));
  });

  it('surfaces a failed system dialog instead of swallowing it', async () => {
    renderPicker();
    const openRow = await screen.findByRole('button', { name: 'Open directory…' });
    pickDirectoryMock.mockResolvedValue({ success: false, error: 'no dialog' });

    fireEvent.mouseDown(openRow);

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('no dialog'));
  });

  it('filters the list to the matching names', async () => {
    renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');

    fireEvent.change(input, { target: { value: 'oth' } });

    expect(optionNames()).toEqual(['other-thing']);
  });

  it('picks the first match on Enter in the filter', async () => {
    const { onPick } = renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');

    fireEvent.change(input, { target: { value: 'main' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onPick).toHaveBeenCalledWith('/repo/main');
  });

  it('moves the highlight with the arrow keys before picking', async () => {
    const { onPick } = renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onPick).toHaveBeenCalledWith('/work/other-thing');
  });

  it('picks a row by click', async () => {
    const { onPick } = renderPicker();
    const row = await screen.findByRole('option', { name: 'pigi' });
    fireEvent.mouseDown(row);

    expect(onPick).toHaveBeenCalledWith('/repo/pigi');
  });

  it('asks its owner to cancel on Escape, so the trigger can be dropped', async () => {
    const { onCancel, onClose } = renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');

    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onCancel).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves Enter to a Chinese IME that is still composing a candidate', async () => {
    const { onPick } = renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');

    // Enter commits the pinyin candidate; it must not pick a directory too.
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(onPick).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'ArrowDown', isComposing: true });
    // The arrows belong to the candidate list as well, so the highlight stays.
    expect(screen.getAllByRole('option')[0]?.getAttribute('aria-selected')).toBe('true');
  });

  it('closes on a press outside the list', async () => {
    const { onClose } = renderPicker();
    await screen.findByPlaceholderText('Filter directories');

    fireEvent.pointerDown(document.body);

    expect(onClose).toHaveBeenCalled();
  });

  it('stays open when the press is on its own trigger button, which toggles instead', async () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    const onClose = vi.fn();
    render(
      <WorkdirPicker
        projects={PROJECTS}
        triggerRef={{ current: trigger }}
        onPick={vi.fn()}
        onClose={onClose}
        onCancel={vi.fn()}
      />,
    );
    await screen.findByPlaceholderText('Filter directories');

    fireEvent.pointerDown(trigger);

    expect(onClose).not.toHaveBeenCalled();
    trigger.remove();
  });

  it('picks a directory from the system dialog via the Open row', async () => {
    const { onPick } = renderPicker();
    const openRow = await screen.findByRole('button', { name: 'Open directory…' });

    pickDirectoryMock.mockResolvedValue({ success: true, path: '/picked/dir' });
    fireEvent.mouseDown(openRow);
    await vi.waitFor(() => expect(onPick).toHaveBeenCalledWith('/picked/dir'));

    // Cancelling the dialog changes nothing.
    onPick.mockClear();
    pickDirectoryMock.mockResolvedValue({ success: true, path: null });
    fireEvent.mouseDown(openRow);
    await vi.waitFor(() => expect(pickDirectoryMock).toHaveBeenCalledTimes(2));
    expect(onPick).not.toHaveBeenCalled();
  });
});
