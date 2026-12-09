/**
 * Safely parse a JSON string or return the value as-is if already parsed.
 */
export function parseJsonSafe<T>(val: unknown, fallback: T): T {
  if (!val) return fallback;
  if (typeof val !== 'string') return val as T;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

/**
 * Return the accent hex color for a given rule type.
 */
export function getRuleTypeColor(type: string): string {
  switch (type) {
    case 'mock':
      return '#4caf50';
    case 'modify':
      return '#6366f1';
    case 'delay':
    case 'variable_delay':
      return '#f59e0b';
    case 'timeout':
      return '#ef4444';
    case 'redirect':
      return '#06b6d4';
    default:
      return '#9ca3af';
  }
}
