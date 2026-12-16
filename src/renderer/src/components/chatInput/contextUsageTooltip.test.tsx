// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../../testing/jsdomSetup';
import type { ContextUsage } from '../../../../shared/ipcContract';
import { contextUsageFillFraction } from './contextUsageCapsule';
import { ContextUsageTooltip } from './contextUsageTooltip';

function usage(tokens: number | null, percent: number | null): ContextUsage {
  return { tokens, contextWindow: 1_000_000, percent };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The capsule keeps an empty track for a grace window before giving up. */
async function passLoadingGrace(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
}

describe('contextUsageFillFraction', () => {
  it('clamps the reading and keeps a visible sliver', () => {
    expect(contextUsageFillFraction(null)).toBe(0);
    expect(contextUsageFillFraction(0)).toBe(0);
    expect(contextUsageFillFraction(-5)).toBe(0);
    expect(contextUsageFillFraction(0.1)).toBe(0.03);
    expect(contextUsageFillFraction(2.5)).toBe(0.03);
    expect(contextUsageFillFraction(50)).toBe(0.5);
    expect(contextUsageFillFraction(100)).toBe(1);
    expect(contextUsageFillFraction(150)).toBe(1);
  });
});

describe('ContextUsageTooltip', () => {
  it('shows the percent and total window on the trigger', () => {
    render(<ContextUsageTooltip contextUsage={usage(25_000, 2.5)} autoCompactionEnabled />);
    expect(screen.getByRole('button', { name: 'Context usage 2.5% of 1M' })).toBeInTheDocument();
    expect(screen.getByText('2.5%')).toBeInTheDocument();
    expect(screen.getByText('1M')).toBeInTheDocument();
  });

  it('reads the same at every usage level', () => {
    render(<ContextUsageTooltip contextUsage={usage(940_000, 94)} autoCompactionEnabled />);
    expect(screen.getByRole('button', { name: 'Context usage 94.0% of 1M' })).toBeInTheDocument();
    expect(screen.getByText('94.0%')).toBeInTheDocument();
  });

  it('holds an empty capsule while the reading is still arriving', () => {
    vi.useFakeTimers();
    render(<ContextUsageTooltip contextUsage={null} autoCompactionEnabled />);
    expect(screen.getByRole('button', { name: 'Context usage loading' })).toBeInTheDocument();
    expect(screen.queryByText('No usage yet')).not.toBeInTheDocument();
  });

  it('shows a status word instead of two empty slots when the reading is unavailable', async () => {
    vi.useFakeTimers();
    render(<ContextUsageTooltip contextUsage={usage(null, null)} autoCompactionEnabled={false} />);
    await passLoadingGrace();
    expect(screen.getByRole('button', { name: 'Context usage no usage yet' })).toBeInTheDocument();
    expect(screen.getByText('No usage yet')).toBeInTheDocument();
    expect(screen.queryByText('--')).not.toBeInTheDocument();
  });

  it('says why in the tooltip when the session reports nothing at all', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ContextUsageTooltip contextUsage={null} autoCompactionEnabled />);
    await passLoadingGrace();
    await user.tab();
    expect(
      (await screen.findAllByText('Context usage is not available for this session.')).length,
    ).toBeGreaterThan(0);
  });

  it('restarts the loading window when the session changes', async () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <ContextUsageTooltip key="a" contextUsage={usage(null, null)} autoCompactionEnabled />,
    );
    expect(screen.getByRole('button', { name: 'Context usage loading' })).toBeInTheDocument();

    // Same shape, different session: a fresh window, not the remainder of the old one.
    rerender(
      <ContextUsageTooltip key="b" contextUsage={usage(null, null)} autoCompactionEnabled />,
    );
    expect(screen.getByRole('button', { name: 'Context usage loading' })).toBeInTheDocument();

    await passLoadingGrace();
    expect(screen.getByRole('button', { name: 'Context usage no usage yet' })).toBeInTheDocument();
  });

  it('names the window but not the usage after a compaction', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<ContextUsageTooltip contextUsage={usage(null, null)} autoCompactionEnabled={false} />);
    await passLoadingGrace();
    expect(screen.getByText('No usage yet')).toBeInTheDocument();
    await user.tab();
    expect(await screen.findAllByText('Total context window: 1M')).not.toHaveLength(0);
    expect(screen.getAllByText('Used: not measured yet')).not.toHaveLength(0);
  });

  it('shows the window, used tokens and auto-compact state in the tooltip on focus', async () => {
    const user = userEvent.setup();
    render(<ContextUsageTooltip contextUsage={usage(25_000, 2.5)} autoCompactionEnabled />);
    await user.tab();
    expect(await screen.findAllByText('Total context window: 1M')).not.toHaveLength(0);
    expect(screen.getAllByText('Used: 25k (2.5%)')).not.toHaveLength(0);
    expect(screen.getAllByText('Context auto compact is enabled.')).not.toHaveLength(0);
  });
});
