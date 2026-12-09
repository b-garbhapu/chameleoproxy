/**
 * PAC (Proxy Auto-Configuration) file generator
 * Generates JavaScript FindProxyForURL(url, host) used by browsers for proxy routing.
 */

export interface InterceptUrl {
  id: number;
  url_pattern: string;
  enabled: boolean;
  description?: string;
}

/**
 * Generate PAC file content based on enabled intercept URLs.
 */
export function generatePACFile(
  interceptUrls: InterceptUrl[] = [],
  proxyHost: string = '127.0.0.1:3457'
): string {
  const activeIntercepts = interceptUrls.filter((u) => u && u.enabled && u.url_pattern);

  const lines: string[] = [
    '// ChameleoProxy Auto-Generated PAC File',
    `// Generated at: ${new Date().toISOString()}`,
    `// Active Intercept URLs: ${activeIntercepts.length}`,
    '',
    'function FindProxyForURL(url, host) {',
    `  var proxy = "PROXY ${proxyHost}; DIRECT";`,
    ''
  ];

  if (activeIntercepts.length > 0) {
    lines.push('  // Intercept URL Patterns');
    const seen = new Set<string>();
    for (const item of activeIntercepts) {
      if (seen.has(item.url_pattern)) continue;
      seen.add(item.url_pattern);
      const desc = item.description ? ` (${item.description.replace(/\r?\n/g, ' ')})` : '';
      lines.push(`  // Pattern${desc}`);
      lines.push(`  if (shExpMatch(url, ${JSON.stringify(item.url_pattern)})) {`);
      lines.push('    return proxy;');
      lines.push('  }');
    }
    lines.push('');
  }

  lines.push('  return "DIRECT";');
  lines.push('}');

  return lines.join('\n');
}
