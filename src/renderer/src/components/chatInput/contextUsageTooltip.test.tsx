// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../../testing/jsdomSetup';
import type { ContextUsage } from '../../../../shared/ipcContract';
import { contextUsageFillFraction } from './contextUsageCapsule';
import { ContextUsageTooltip } from './contextUsageTooltip';

function usage(tokens: number | null, percent: number | null): ContextUsage {
  return { tokens, contextWindow: 1_000_000, percent };
}

afterEach(cleanup);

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
    const trigger = screen.getByRole('button', { name: 'Context usage 2.5% of 1M' });
    expect(trigger).toHaveAttribute('data-tone', 'normal');
    expect(screen.getByText('2.5%')).toBeInTheDocument();
    expect(screen.getByText('1M')).toBeInTheDocument();
  });

  it('switches tone at the warning and danger thresholds', () => {
    render(<ContextUsageTooltip contextUsage={usage(780_000, 78)} autoCompactionEnabled />);
    expect(screen.getByRole('button', { name: 'Context usage 78.0% of 1M' })).toHaveAttribute(
      'data-tone',
      'warning',
    );
    cleanup();

    render(<ContextUsageTooltip contextUsage={usage(940_000, 94)} autoCompactionEnabled />);
    expect(screen.getByRole('button', { name: 'Context usage 94.0% of 1M' })).toHaveAttribute(
      'data-tone',
      'danger',
    );
  });

  it('shows a placeholder while keeping the window when the reading is unavailable', () => {
    render(<ContextUsageTooltip contextUsage={usage(null, null)} autoCompactionEnabled={false} />);
    const trigger = screen.getByRole('button', { name: 'Context usage unavailable' });
    expect(trigger).toHaveAttribute('data-tone', 'normal');
    expect(screen.getByText('--')).toBeInTheDocument();
    expect(screen.getByText('1M')).toBeInTheDocument();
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
