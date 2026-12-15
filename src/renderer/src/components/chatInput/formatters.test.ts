import { describe, expect, it } from 'vitest';
import type { ContextUsage, ModelInfo } from '../../../../shared/ipcContract';
import {
  contextUsagePercentValue,
  contextUsageTone,
  formatContextPercent,
  formatContextWindow,
  formatModelDetails,
  formatUsedContext,
} from './formatters';

function usage(overrides: Partial<ContextUsage> = {}): ContextUsage {
  return { tokens: 25_000, contextWindow: 1_000_000, percent: 2.5, ...overrides };
}

const model: ModelInfo = {
  id: 'demo',
  name: 'Demo',
  provider: 'test',
  api: 'test',
  contextWindow: 1_000_000,
  maxTokens: 8_000,
  reasoning: false,
  thinkingLevels: [],
};

describe('context usage formatters', () => {
  it('formats token counts in the unit they round to', () => {
    expect(formatContextWindow(usage({ contextWindow: 200_000 }))).toBe('200k');
    expect(formatContextWindow(usage({ contextWindow: 999_499 }))).toBe('999k');
    expect(formatContextWindow(usage({ contextWindow: 999_500 }))).toBe('1M');
    expect(formatContextWindow(usage({ contextWindow: 999_999 }))).toBe('1M');
    expect(formatContextWindow(usage({ contextWindow: 1_000_000 }))).toBe('1M');
    expect(formatContextWindow(usage({ contextWindow: 1_500_000 }))).toBe('1.5M');
    expect(formatModelDetails(model)).toBe('test/demo - 1M context');
  });

  it('formats percent and used tokens together', () => {
    expect(formatContextPercent(usage())).toBe('2.5%');
    expect(formatUsedContext(usage())).toBe('25k (2.5%)');
    expect(formatUsedContext(usage({ tokens: 1_500_000, percent: 150 }))).toBe('1.5M (150.0%)');
  });

  it('maps the percent to the warning and danger thresholds', () => {
    expect(contextUsageTone(null)).toBe('normal');
    expect(contextUsageTone(69.9)).toBe('normal');
    expect(contextUsageTone(70)).toBe('warning');
    expect(contextUsageTone(89.9)).toBe('warning');
    expect(contextUsageTone(90)).toBe('danger');
  });

  it('keeps the window when the reading itself is unavailable', () => {
    const partial = usage({ tokens: null, percent: null });
    expect(contextUsagePercentValue(partial)).toBeNull();
    expect(formatContextPercent(partial)).toBe('--');
    expect(formatContextWindow(partial)).toBe('1M');
    expect(formatUsedContext(partial)).toBe('--');
    expect(formatContextPercent(null)).toBe('--');
    expect(formatContextWindow(null)).toBe('--');
  });
});
