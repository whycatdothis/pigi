// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '../../testing/jsdomSetup';

vi.mock('../../services/piAgentClient', () => ({
  getHomeDir: vi.fn(() => '/home/test'),
  pickDirectory: vi.fn(),
}));

import type { ProjectDirectory } from '../../../../shared/ipcContract';
import { pickDirectory } from '../../services/piAgentClient';
import { WorkdirPicker } from './workdirPicker';

const pickDirectoryMock = vi.mocked(pickDirectory);

const project = (path: string): ProjectDirectory => ({ path, name: path.split('/').pop() ?? path });

const PROJECTS: ProjectDirectory[] = [
  project('/repo/pigi'),
  project('/repo/main'),
  project('/work/other-thing'),
];

function renderPicker(onPick = vi.fn(), onClose = vi.fn()): { onPick: ReturnType<typeof vi.fn> } {
  render(
    <div>
      <WorkdirPicker
        anchor={document.createElement('button')}
        projects={PROJECTS}
        onPick={onPick}
        onClose={onClose}
      />
    </div>,
  );
  return { onPick };
}

const optionNames = (): string[] =>
  screen.getAllByRole('option').map((option) => option.textContent ?? '');

afterEach(() => {
  cleanup();
});

describe('WorkdirPicker', () => {
  it('lists the recent projects in one flat list', async () => {
    renderPicker();
    await screen.findByPlaceholderText('Filter directories');

    expect(optionNames()).toEqual(['pigi', 'main', 'other-thing']);
  });

  it('filters the list to the matching names', async () => {
    renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');

    fireEvent.change(input, { target: { value: 'oth' } });

    expect(optionNames()).toEqual(['other-thing']);
  });

  it('picks a row by click and by Enter on the first match', async () => {
    const { onPick } = renderPicker();
    const input = await screen.findByPlaceholderText('Filter directories');

    fireEvent.change(input, { target: { value: 'main' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('/repo/main');

    // The app closes the popover on a pick; the mock does not, so reset the filter.
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(await screen.findByRole('option', { name: 'pigi' }));
    expect(onPick).toHaveBeenCalledWith('/repo/pigi');
  });

  it('closes on Escape', async () => {
    const onClose = vi.fn();
    renderPicker(vi.fn(), onClose);
    const input = await screen.findByPlaceholderText('Filter directories');

    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });

  it('picks a directory from the system dialog via the Open button', async () => {
    const { onPick } = renderPicker();
    const openButton = await screen.findByRole('button', { name: 'Open' });

    pickDirectoryMock.mockResolvedValue({ success: true, path: '/picked/dir' });
    fireEvent.click(openButton);
    await vi.waitFor(() => expect(onPick).toHaveBeenCalledWith('/picked/dir'));

    // Cancelling the dialog changes nothing.
    onPick.mockClear();
    pickDirectoryMock.mockResolvedValue({ success: true, path: null });
    fireEvent.click(openButton);
    await vi.waitFor(() => expect(pickDirectoryMock).toHaveBeenCalledTimes(2));
    expect(onPick).not.toHaveBeenCalled();
  });
});
