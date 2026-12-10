import type { Rule } from './ResizableGridLayout';

export type RuleType = Rule['rule_type'];

export const RULE_ACTIONS: Record<RuleType, { bg: string; color: string; label: string }> = {
  mock: { bg: 'rgba(76, 175, 80, 0.2)', color: '#4caf50', label: 'Mocked' },
  modify: { bg: 'rgba(156, 39, 176, 0.2)', color: '#c084fc', label: 'Modified' },
  delay: { bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', label: 'Delayed' },
  variable_delay: { bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', label: 'Variable Delay' },
  timeout: { bg: 'rgba(239, 68, 68, 0.2)', color: '#f87171', label: 'Timeout' },
  redirect: { bg: 'rgba(6, 182, 212, 0.2)', color: '#22d3ee', label: 'Redirected' }
};

export function getRuleActionBadge(ruleType?: string | null): { bg: string; color: string; label: string } | null {
  if (!ruleType) return null;
  if (Object.prototype.hasOwnProperty.call(RULE_ACTIONS, ruleType)) return RULE_ACTIONS[ruleType as RuleType];
  return {
    bg: 'rgba(107, 114, 128, 0.2)',
    color: '#9ca3af',
    label: ruleType === 'unmatched' ? 'Unmatched' : ruleType
  };
}
