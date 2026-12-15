import type { ContextUsage, ModelInfo } from '../../../../shared/ipcContract';

const TOKEN_UNIT = 1000;
const HALF_TOKEN_UNIT = TOKEN_UNIT / 2;
const TOKEN_SUFFIX = 'k';
const MILLION_UNIT = 1_000_000;
const MILLION_SUFFIX = 'M';
const MODEL_OPTION_KEY_SEPARATOR = '|';
const CONTEXT_USAGE_WARNING_PERCENT = 70;
const CONTEXT_USAGE_DANGER_PERCENT = 90;

export const UNKNOWN_STATUS = '--';

export type ContextUsageTone = 'normal' | 'warning' | 'danger';

export function modelOptionKey(model: ModelInfo): string {
  return `${model.provider}${MODEL_OPTION_KEY_SEPARATOR}${model.id}`;
}

export function modelSearchValue(model: ModelInfo): string {
  return [model.name, model.provider, model.id, model.api].join(' ');
}

export function formatModelDetails(model: ModelInfo): string {
  return `${model.provider}/${model.id} - ${formatTokenCount(model.contextWindow)} context`;
}

/** The percent a usable reading carries, or null when there is none to show. */
export function contextUsagePercentValue(contextUsage: ContextUsage | null): number | null {
  if (!contextUsage || contextUsage.tokens === null || contextUsage.percent === null) {
    return null;
  }
  return contextUsage.percent;
}

export function contextUsageTone(percent: number | null): ContextUsageTone {
  if (percent === null) return 'normal';
  if (percent >= CONTEXT_USAGE_DANGER_PERCENT) return 'danger';
  if (percent >= CONTEXT_USAGE_WARNING_PERCENT) return 'warning';
  return 'normal';
}

export function formatContextPercent(contextUsage: ContextUsage | null): string {
  const percent = contextUsagePercentValue(contextUsage);
  return percent === null ? UNKNOWN_STATUS : formatPercent(percent);
}

export function formatContextWindow(contextUsage: ContextUsage | null): string {
  if (!contextUsage) {
    return UNKNOWN_STATUS;
  }
  return formatTokenCount(contextUsage.contextWindow);
}

export function formatUsedContext(contextUsage: ContextUsage | null): string {
  if (!contextUsage || contextUsage.tokens === null || contextUsage.percent === null) {
    return UNKNOWN_STATUS;
  }
  return `${formatTokenCount(contextUsage.tokens)} (${formatPercent(contextUsage.percent)})`;
}

export function formatAutoCompactExplanation(autoCompactionEnabled: boolean): string {
  if (autoCompactionEnabled) {
    return 'Context auto compact is enabled.';
  }
  return 'Context auto compact is not enabled.';
}

function formatPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}

function formatTokenCount(value: number): string {
  // Pick the unit after rounding, so nothing just under a million reads `1000k`.
  if (value >= MILLION_UNIT - HALF_TOKEN_UNIT) {
    // One decimal is enough for a token count: 1M, 1.5M, 2M.
    return `${Math.round((value / MILLION_UNIT) * 10) / 10}${MILLION_SUFFIX}`;
  }
  return `${Math.round(value / TOKEN_UNIT)}${TOKEN_SUFFIX}`;
}
