import express from 'express';
import http from 'http';
import mockttp from 'mockttp';
import { loadCertificateAuthority, type CertificateAuthority } from './services/ca';
import { v4 as uuidv4 } from 'uuid';
import * as cheerio from 'cheerio';
import jsonpath from 'jsonpath';
import { getRules, addLog, trimLogBodies } from './services/database';
import { broadcastLog } from './services/websocket';
import { runWithRequestContext, updateRequestContext } from './services/console-logger';
import { setProxyRunning } from './services/health';

// Start HTTP server for Express API and WebSocket
export async function startMockServer(expressApp: express.Express, port: number | string, host: string) {
  const numericPort = typeof port === 'string' ? parseInt(port, 10) || 3456 : port;

  return new Promise<http.Server>((resolve, reject) => {
    const server = http.createServer(expressApp);
    server.on('error', reject);
    server.listen(numericPort, host, () => {
      resolve(server);
    });
  });
}

function sleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function parseJsonSafe<T>(val: any, fallback: T): T {
  if (!val) return fallback;
  if (typeof val !== 'string') return val as T;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

export type TokenContext = {
  bodyText: string;
  headers: Record<string, any>;
  query: Record<string, any>;
  graphql: ReturnType<typeof parseGraphQLRequest>;
  responseBody?: string;
};

function isHtmlDocument(text: string): boolean {
  const sample = text.slice(0, 1000).toLowerCase();
  return sample.includes('<!doctype html') || sample.includes('<html') || sample.includes('<head') || sample.includes('<body');
}

function parseXPathToCheerio(xpathExpr: string): { cssSelector: string; attrName: string | null; textOnly: boolean } {
  let expr = xpathExpr.trim();
  let attrName: string | null = null;
  let textOnly = false;

  const attrMatch = expr.match(/\/@([a-zA-Z0-9_:-]+)$/);
  if (attrMatch) {
    attrName = attrMatch[1];
    expr = expr.slice(0, -attrMatch[0].length);
  } else if (expr.endsWith('/text()')) {
    textOnly = true;
    expr = expr.slice(0, -'/text()'.length);
  }

  // Tokenize // and / while preserving predicates [...]
  const tokens: Array<{ combinator: string; segment: string }> = [];
  let i = 0;
  while (i < expr.length) {
    let combinator = '';
    if (expr.startsWith('//', i)) {
      combinator = ' ';
      i += 2;
    } else if (expr[i] === '/') {
      combinator = ' > ';
      i += 1;
    }
    let bracketDepth = 0;
    const start = i;
    while (i < expr.length) {
      const ch = expr[i];
      if (ch === '[') bracketDepth++;
      else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (ch === '/' && bracketDepth === 0) break;
      i++;
    }
    const seg = expr.slice(start, i).trim();
    if (seg) {
      tokens.push({ combinator: tokens.length === 0 ? '' : combinator, segment: seg });
    }
  }

  const convertSegment = (seg: string): string => {
    // Replace [@attr='val'] or [@attr="val"] -> [attr="val"]
    let out = seg.replace(/\[@([a-zA-Z0-9_:-]+)\s*=\s*(['"])(.*?)\2\]/g, '[$1="$3"]');
    // Replace [@attr] -> [attr]
    out = out.replace(/\[@([a-zA-Z0-9_:-]+)\]/g, '[$1]');
    // Replace [1] (1-based XPath index) -> :eq(0)
    out = out.replace(/\[(\d+)\]/g, (_, n) => `:eq(${Math.max(0, parseInt(n, 10) - 1)})`);
    return out;
  };

  const cssSelector = tokens.map((t) => `${t.combinator}${convertSegment(t.segment)}`).join('').trim();
  return { cssSelector, attrName, textOnly };
}

function extractByXPath(docText: string, xpathExpr: string): string {
  if (!docText || !xpathExpr) return '';
  try {
    const isXml = !isHtmlDocument(docText);
    const $ = cheerio.load(docText, { xml: isXml });
    const { cssSelector, attrName } = parseXPathToCheerio(xpathExpr);
    if (!cssSelector) return '';
    const el = $(cssSelector).first();
    if (!el.length) return '';
    if (attrName) return el.attr(attrName) ?? '';
    return el.text() ?? '';
  } catch {
    return '';
  }
}

function extractByJsonPath(jsonText: string, rawPath: string): any {
  const parsed = parseJsonSafe<any>(jsonText, null);
  if (parsed === null || parsed === undefined) return undefined;
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('$')) {
    try {
      const val = jsonpath.value(parsed, trimmed);
      if (val !== undefined) return val;
    } catch {
      // fallback to dot-path
    }
  }
  const cleanPath = trimmed.replace(/^\$\.?/, '');
  return getNestedValue(parsed, cleanPath);
}

export function applyXPathModification(
  docText: string,
  xpathExpr: string,
  operation: string,
  value: string
): string {
  if (!docText || !xpathExpr) return docText;
  try {
    const isXml = !isHtmlDocument(docText);
    const $ = cheerio.load(docText, { xml: isXml });
    const { cssSelector, attrName } = parseXPathToCheerio(xpathExpr);
    if (!cssSelector) return docText;

    const matched = $(cssSelector);
    if (!matched.length) return docText;

    matched.each((_, node) => {
      const el = $(node);
      switch (operation) {
        case 'set':
        case 'replace':
          if (attrName) {
            el.attr(attrName, value);
          } else {
            el.text(value);
          }
          break;
        case 'append':
          if (attrName) {
            el.attr(attrName, `${el.attr(attrName) ?? ''}${value}`);
          } else {
            el.text(`${el.text()}${value}`);
          }
          break;
        case 'delete':
          if (attrName) {
            el.removeAttr(attrName);
          } else {
            el.remove();
          }
          break;
      }
    });

    return isXml ? $.xml() : $.html();
  } catch (err) {
    console.warn('[Modify] XPath modification failed:', err);
    return docText;
  }
}

function parseValueForJson(raw: string): any {
  const trimmed = raw.trim();
  if (
    trimmed === 'true' ||
    trimmed === 'false' ||
    trimmed === 'null' ||
    /^-?\d+(\.\d+)?$/.test(trimmed) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

export function applyJsonPathModification(
  docText: string,
  rawPath: string,
  operation: string,
  value: string
): string {
  if (!docText || !rawPath) return docText;
  let parsed: any;
  try {
    parsed = JSON.parse(docText);
  } catch {
    return docText;
  }

  const pathExpr = rawPath.trim().startsWith('$')
    ? rawPath.trim()
    : `$.${rawPath.trim().replace(/^\.+/, '')}`;
  const typedVal = parseValueForJson(value);

  try {
    if (operation === 'delete') {
      const nodes = jsonpath.nodes(parsed, pathExpr);
      for (let i = nodes.length - 1; i >= 0; i--) {
        const nodePath = nodes[i].path;
        if (nodePath.length < 2) continue;
        const key = nodePath[nodePath.length - 1];
        let parent: any = parsed;
        for (let j = 1; j < nodePath.length - 1; j++) {
          parent = parent?.[nodePath[j]];
        }
        if (Array.isArray(parent) && typeof key === 'number') {
          parent.splice(key, 1);
        } else if (parent && typeof parent === 'object') {
          delete parent[key];
        }
      }
      return JSON.stringify(parsed, null, 2);
    }

    const existing = jsonpath.nodes(parsed, pathExpr);
    if (existing.length > 0) {
      jsonpath.apply(parsed, pathExpr, (cur: any) => {
        if (operation === 'append') {
          if (Array.isArray(cur)) return [...cur, typedVal];
          if (typeof cur === 'string') return `${cur}${value}`;
          if (cur && typeof cur === 'object' && typedVal && typeof typedVal === 'object') {
            return { ...cur, ...typedVal };
          }
          return `${String(cur ?? '')}${value}`;
        }
        return typedVal;
      });
    } else if (operation === 'set') {
      // Create missing simple dot-path property (e.g. $.user.role)
      const simpleParts = pathExpr.replace(/^\$\.?/, '').split('.').filter(Boolean);
      if (simpleParts.length > 0 && simpleParts.every((p) => /^[a-zA-Z0-9_-]+$/.test(p))) {
        let target: any = parsed;
        for (let i = 0; i < simpleParts.length - 1; i++) {
          const k = simpleParts[i];
          if (!target[k] || typeof target[k] !== 'object') {
            target[k] = {};
          }
          target = target[k];
        }
        target[simpleParts[simpleParts.length - 1]] = typedVal;
      }
    }

    return JSON.stringify(parsed, null, 2);
  } catch (err) {
    console.warn('[Modify] JSONPath modification failed:', err);
    return docText;
  }
}

export function resolveDynamicTokens(template: string, reqCtx: TokenContext): string {
  if (!template) return '';
  const now = new Date();
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  return template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, expr: string) => {
    if (expr === 'uuid') return uuidv4();
    if (expr === 'date.timestamp') return String(now.getTime());
    if (expr === 'date.now' || expr === 'date.iso') return now.toISOString();
    if (expr === 'date.year') return String(now.getFullYear());
    if (expr === 'date.month') return months[now.getMonth()];
    if (expr === 'date.day') return String(now.getDate()).padStart(2, '0');
    if (expr === 'date.hour') return String(now.getHours()).padStart(2, '0');
    if (expr === 'date.minute') return String(now.getMinutes()).padStart(2, '0');
    if (expr === 'date.second') return String(now.getSeconds()).padStart(2, '0');

    const addDaysMatch = expr.match(/^date\.addDays\((-?\d+)\)$/);
    if (addDaysMatch) {
      const d = new Date(now.getTime() + parseInt(addDaysMatch[1], 10) * 86400000);
      return d.toISOString();
    }

    if (expr === 'request.operation.name') {
      return reqCtx.graphql?.operationName ?? '';
    }
    if (expr.startsWith('request.operation.variables.')) {
      const varPath = expr.slice('request.operation.variables.'.length);
      const val = getNestedValue(reqCtx.graphql?.variables, varPath);
      return val !== undefined && val !== null ? String(val) : '';
    }
    if (expr.startsWith('request.headers.')) {
      const hdrName = expr.slice('request.headers.'.length).toLowerCase();
      const val = reqCtx.headers[hdrName];
      return val !== undefined && val !== null ? String(val) : '';
    }
    if (expr.startsWith('request.query.')) {
      const qKey = expr.slice('request.query.'.length);
      const val = reqCtx.query[qKey];
      return val !== undefined && val !== null ? String(val) : '';
    }
    if (expr.startsWith('request.body.json.')) {
      const jsonPath = expr.slice('request.body.json.'.length);
      const val = extractByJsonPath(reqCtx.bodyText, jsonPath);
      return val !== undefined && val !== null
        ? typeof val === 'object'
          ? JSON.stringify(val)
          : String(val)
        : '';
    }
    if (expr.startsWith('request.body.xml.')) {
      const xpathExpr = expr.slice('request.body.xml.'.length);
      return extractByXPath(reqCtx.bodyText, xpathExpr);
    }
    if (expr.startsWith('response.body.json.')) {
      const jsonPath = expr.slice('response.body.json.'.length);
      const val = extractByJsonPath(reqCtx.responseBody || '', jsonPath);
      return val !== undefined && val !== null
        ? typeof val === 'object'
          ? JSON.stringify(val)
          : String(val)
        : '';
    }
    if (expr.startsWith('response.body.xml.')) {
      const xpathExpr = expr.slice('response.body.xml.'.length);
      return extractByXPath(reqCtx.responseBody || '', xpathExpr);
    }

    return match;
  });
}

function recordAndBroadcastLog(entry: Parameters<typeof addLog>[0]) {
  try {
    const id = addLog(entry);
    broadcastLog(
      trimLogBodies({
        id,
        ...entry,
        created_at: new Date().toISOString()
      })
    );
  } catch (err) {
    console.error('[Proxy] Failed to record log:', err);
  }
}

function buildMockResponse(
  matchedRule: any,
  reqCtx: TokenContext,
  reqHeaders: Record<string, any>
): { statusCode: number; headers: Record<string, string>; body: string } {
  const responseConfig = parseJsonSafe<Record<string, any>>(matchedRule.response_config, {});
  const statusCode = Number(matchedRule.mock_response_status) || 200;
  const body = resolveDynamicTokens(matchedRule.mock_response_body || '', reqCtx);
  const rawHeaders = parseJsonSafe<Array<{ name: string; value: string }>>(
    matchedRule.mock_response_headers,
    []
  );
  const headers: Record<string, string> = {
    'content-type': responseConfig.contentType || 'application/json',
    'access-control-allow-origin': reqHeaders['origin'] ? String(reqHeaders['origin']) : '*',
    'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
    'access-control-allow-headers': '*'
  };
  for (const h of rawHeaders) {
    if (h && h.name) {
      headers[h.name.toLowerCase()] = resolveDynamicTokens(String(h.value ?? ''), reqCtx);
    }
  }
  return { statusCode, headers, body };
}

export function hasResponseCriteria(rule: any): boolean {
  const matchers = parseJsonSafe<Record<string, any> | null>(rule?.matchers, null);
  if (!matchers || typeof matchers !== 'object') return false;
  const hasStatus = Boolean(matchers.responseStatus?.value && String(matchers.responseStatus.value).trim());
  const hasHeaders =
    Array.isArray(matchers.responseHeaders) &&
    matchers.responseHeaders.some((h: any) => h && h.key?.trim());
  const hasBody =
    Array.isArray(matchers.responseBodyMatchers) &&
    matchers.responseBodyMatchers.some((b: any) => b && (b.path?.trim() || b.value?.trim() || b.operator === 'exists'));
  return hasStatus || hasHeaders || hasBody;
}

export function matchesResponseStatus(statusCode: number, criteria?: { operator?: string; value?: string }): boolean {
  if (!criteria || !criteria.value || !String(criteria.value).trim()) return true;
  const raw = String(criteria.value).trim();
  const op = criteria.operator || '==';

  if (op === 'range') {
    const parts = raw.split('-').map((p) => parseInt(p.trim(), 10));
    if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
      return statusCode >= Math.min(parts[0], parts[1]) && statusCode <= Math.max(parts[0], parts[1]);
    }
    return false;
  }

  if (op === 'in') {
    const nums = raw
      .split(',')
      .map((p) => parseInt(p.trim(), 10))
      .filter((n) => Number.isFinite(n));
    return nums.includes(statusCode);
  }

  const target = parseInt(raw, 10);
  if (!Number.isFinite(target)) return false;

  switch (op) {
    case '==':
    case '=':
      return statusCode === target;
    case '!=':
      return statusCode !== target;
    case '>=':
      return statusCode >= target;
    case '<=':
      return statusCode <= target;
    default:
      return false;
  }
}

export function matchesResponseBody(
  bodyText: string,
  criteriaList: Array<{ target?: string; path?: string; operator?: string; value?: string }>
): boolean {
  for (const c of criteriaList) {
    if (!c) continue;
    const op = c.operator || '==';
    const expected = String(c.value ?? '');
    const target = c.target || 'body';

    if (op !== 'exists' && !expected && !c.path?.trim()) continue;

    let actual: any;
    if (target === 'body.json') {
      actual = extractByJsonPath(bodyText, c.path || '');
    } else if (target === 'body.xml') {
      actual = extractByXPath(bodyText, c.path || '');
    } else {
      actual = bodyText;
    }

    if (!evaluateOperator(actual, op, expected)) {
      return false;
    }
  }
  return true;
}

function matchesKeyValueMap(
  sourceMap: Record<string, any>,
  criteriaList: Array<{ key?: string; operator?: string; value?: string }>
): boolean {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(sourceMap || {})) {
    normalized[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v !== undefined && v !== null ? String(v) : '';
  }

  for (const c of criteriaList) {
    if (!c || !c.key?.trim()) continue;
    const actual = normalized[c.key.trim().toLowerCase()];
    if (!evaluateOperator(actual, c.operator || '==', String(c.value ?? ''))) {
      return false;
    }
  }
  return true;
}

export function matchesResponseHeaders(
  resHeaders: Record<string, any>,
  criteriaList: Array<{ key?: string; operator?: string; value?: string }>
): boolean {
  return matchesKeyValueMap(resHeaders, criteriaList);
}

export function matchesResponseCriteria(
  statusCode: number,
  resHeaders: Record<string, any>,
  bodyText: string,
  rule: any
): boolean {
  const matchers = parseJsonSafe<Record<string, any> | null>(rule?.matchers, null);
  if (!matchers || typeof matchers !== 'object') return true;

  if (matchers.responseStatus?.value && !matchesResponseStatus(statusCode, matchers.responseStatus)) {
    return false;
  }

  if (Array.isArray(matchers.responseHeaders) && matchers.responseHeaders.length > 0) {
    if (!matchesResponseHeaders(resHeaders, matchers.responseHeaders)) {
      return false;
    }
  }

  if (Array.isArray(matchers.responseBodyMatchers) && matchers.responseBodyMatchers.length > 0) {
    if (!matchesResponseBody(bodyText, matchers.responseBodyMatchers)) {
      return false;
    }
  }

  return true;
}

export function applyHeaderModifications(
  baseHeaders: Record<string, string | string[] | undefined>,
  headerModifications: Array<{ name: string; operation?: string; value?: string }>,
  reqCtx: TokenContext
): { headers: Record<string, string | string[] | undefined>; changed: boolean } {
  const nextHeaders: Record<string, string | string[] | undefined> = { ...baseHeaders };
  let changed = false;

  for (const hm of headerModifications) {
    if (!hm || !hm.name || !hm.name.trim()) continue;
    const targetName = hm.name.trim();
    const targetLower = targetName.toLowerCase();
    const op = hm.operation || 'set';
    const existingKey = Object.keys(nextHeaders).find((k) => k.toLowerCase() === targetLower);

    if (op === 'delete') {
      if (existingKey !== undefined) {
        delete nextHeaders[existingKey];
        changed = true;
      }
      continue;
    }

    const resolvedVal = resolveDynamicTokens(String(hm.value ?? ''), reqCtx);

    if (op === 'append') {
      const cur = existingKey !== undefined ? nextHeaders[existingKey] : undefined;
      if (existingKey !== undefined && existingKey !== targetLower) {
        delete nextHeaders[existingKey];
      }
      if (Array.isArray(cur)) {
        nextHeaders[targetLower] = [...cur, resolvedVal];
      } else if (cur !== undefined && cur !== '') {
        nextHeaders[targetLower] = `${cur}, ${resolvedVal}`;
      } else {
        nextHeaders[targetLower] = resolvedVal;
      }
      changed = true;
    } else {
      if (existingKey !== undefined && existingKey !== targetLower) {
        delete nextHeaders[existingKey];
      }
      if (nextHeaders[targetLower] !== resolvedVal) {
        nextHeaders[targetLower] = resolvedVal;
        changed = true;
      }
    }
  }

  return { headers: nextHeaders, changed };
}

export async function startProxyServer(proxyPort: number = 3457, host: string = '0.0.0.0', ca?: CertificateAuthority) {
  const https = ca ?? await loadCertificateAuthority();
  const proxyServer = mockttp.getLocal({ https });

  interface PendingRequestMeta {
    candidateRules: any[];
    startTime: number;
    requestId: string;
    method: string;
    url: string;
    headers: Record<string, any>;
    bodyText: string;
    query: Record<string, any>;
    graphql: ReturnType<typeof parseGraphQLRequest>;
  }

  const pendingRequests = new Map<string, PendingRequestMeta>();

  await proxyServer.forAnyRequest().thenPassThrough({
    beforeRequest: async (req) => {
      const startTime = Date.now();
      const requestId = uuidv4();

      return runWithRequestContext(
        { requestId, method: req.method, url: req.url, source: 'proxy' },
        async () => {
          const bodyText = (await req.body.getText().catch(() => '')) ?? '';

      let parsedUrl: URL | null = null;
      try {
        parsedUrl = new URL(req.url);
      } catch {
        parsedUrl = null;
      }

      const query: Record<string, any> = {};
      if (parsedUrl) {
        parsedUrl.searchParams.forEach((v, k) => {
          query[k] = v;
        });
      }

      const pseudoReq = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: bodyText,
        query
      } as unknown as express.Request;

      const graphql = parseGraphQLRequest(pseudoReq);
      const rules = getRules();
      const candidateRules = findMatchingRules(pseudoReq, rules);
      const matchedRule = candidateRules[0] || null;

      if (!matchedRule) {
        updateRequestContext({ ruleType: 'unmatched' });
        console.log(`[Proxy] No rule matched -> passthrough ${req.method} ${req.url}`);
        pendingRequests.set(req.id, {
          candidateRules: [],
          startTime,
          requestId,
          method: req.method,
          url: req.url,
          headers: req.headers,
          bodyText,
          query,
          graphql
        });
        return undefined;
      }

      if (hasResponseCriteria(matchedRule)) {
        console.log(
          `[Proxy] Candidate rule "${matchedRule.name}" has response criteria -> forwarding upstream to inspect response`
        );
        pendingRequests.set(req.id, {
          candidateRules,
          startTime,
          requestId,
          method: req.method,
          url: req.url,
          headers: req.headers,
          bodyText,
          query,
          graphql
        });
        return undefined;
      }

      updateRequestContext({ ruleType: matchedRule.rule_type, ruleName: matchedRule.name });
      const responseConfig = parseJsonSafe<Record<string, any>>(matchedRule.response_config, {});
      const delayMs = Number(matchedRule.delay_ms ?? responseConfig.delayMs ?? 0) || 0;
      const reqCtx = { bodyText, headers: req.headers, query, graphql };

      if (matchedRule.rule_type === 'mock') {
        await sleep(delayMs);
        const { statusCode, headers, body } = buildMockResponse(matchedRule, reqCtx, req.headers);
        console.log(
          `[Proxy] Matched rule "${matchedRule.name}" (mock) -> HTTP ${statusCode}${delayMs ? ` after ${delayMs}ms delay` : ''}`
        );

        recordAndBroadcastLog({
          request_id: requestId,
          group_id: matchedRule.group_id,
          rule_id: matchedRule.id,
          rule_name: matchedRule.name,
          rule_type: matchedRule.rule_type,
          method: req.method,
          url: req.url,
          headers: req.headers as any,
          body: bodyText,
          query_params: query as any,
          response_status: statusCode,
          response_body: body,
          response_headers: headers as any,
          response_time_ms: Date.now() - startTime,
          action_taken: 'mocked',
          matchers_matched: [matchedRule.name]
        });

        return {
          response: {
            statusCode,
            headers,
            body
          }
        };
      }

      if (matchedRule.rule_type === 'redirect') {
        const statusCode = Number(responseConfig.redirectStatus || matchedRule.mock_response_status) || 302;
        const location = resolveDynamicTokens(responseConfig.redirectUrl || '/', reqCtx);
        console.log(`[Proxy] Matched rule "${matchedRule.name}" (redirect ${statusCode}) -> ${location}`);

        recordAndBroadcastLog({
          request_id: requestId,
          group_id: matchedRule.group_id,
          rule_id: matchedRule.id,
          rule_name: matchedRule.name,
          rule_type: matchedRule.rule_type,
          method: req.method,
          url: req.url,
          headers: req.headers as any,
          body: bodyText,
          query_params: query as any,
          response_status: statusCode,
          response_headers: { location } as any,
          response_time_ms: Date.now() - startTime,
          action_taken: 'mocked',
          matchers_matched: [matchedRule.name]
        });

        return {
          response: {
            statusCode,
            headers: { location },
            body: ''
          }
        };
      }

      if (matchedRule.rule_type === 'timeout') {
        const timeoutMs = delayMs || 5000;
        await sleep(timeoutMs);
        const statusCode = Number(responseConfig.timeoutStatus || matchedRule.mock_response_status) || 504;
        console.warn(`[Proxy] Matched rule "${matchedRule.name}" (timeout) -> HTTP ${statusCode} after ${timeoutMs}ms`);

        recordAndBroadcastLog({
          request_id: requestId,
          group_id: matchedRule.group_id,
          rule_id: matchedRule.id,
          rule_name: matchedRule.name,
          rule_type: matchedRule.rule_type,
          method: req.method,
          url: req.url,
          headers: req.headers as any,
          body: bodyText,
          query_params: query as any,
          response_status: statusCode,
          response_body: 'Simulated timeout',
          response_time_ms: Date.now() - startTime,
          action_taken: 'mocked',
          matchers_matched: [matchedRule.name]
        });

        return {
          response: {
            statusCode,
            body: 'Gateway Timeout (simulated by ChameleoProxy)'
          }
        };
      }

      if (matchedRule.rule_type === 'delay') {
        console.log(`[Proxy] Matched rule "${matchedRule.name}" (delay ${delayMs}ms) -> forwarding upstream`);
        await sleep(delayMs);
      } else if (matchedRule.rule_type === 'variable_delay') {
        const min = Number(responseConfig.delayMinMs) || 0;
        const max = Math.max(min, Number(responseConfig.delayMaxMs) || min);
        const jitter = Math.floor(min + Math.random() * (max - min + 1));
        console.log(`[Proxy] Matched rule "${matchedRule.name}" (variable_delay ${jitter}ms [${min}-${max}ms]) -> forwarding upstream`);
        await sleep(jitter);
      } else if (matchedRule.rule_type === 'modify') {
        console.log(`[Proxy] Matched rule "${matchedRule.name}" (modify) -> forwarding upstream`);
      }

      pendingRequests.set(req.id, {
        candidateRules: [matchedRule],
        startTime,
        requestId,
        method: req.method,
        url: req.url,
        headers: req.headers,
        bodyText,
        query,
        graphql
      });
      return undefined;
        }
      );
    },

    beforeResponse: async (res) => {
      const meta = pendingRequests.get(res.id);
      if (!meta) return undefined;
      pendingRequests.delete(res.id);

      const originalBody = (await res.body.getText().catch(() => '')) ?? '';
      const duration = Date.now() - meta.startTime;

      const matchedRule =
        meta.candidateRules.find(
          (r) => !hasResponseCriteria(r) || matchesResponseCriteria(res.statusCode, res.headers, originalBody, r)
        ) || null;

      return runWithRequestContext(
        {
          requestId: meta.requestId,
          method: meta.method,
          url: meta.url,
          source: 'proxy',
          ruleType: matchedRule ? matchedRule.rule_type : 'unmatched',
          ruleName: matchedRule?.name
        },
        async () => {
          if (!matchedRule) {
            console.log(`[Proxy] Upstream response ${res.statusCode} in ${duration}ms (no rule matched)`);
            recordAndBroadcastLog({
              request_id: meta.requestId,
              method: meta.method,
              url: meta.url,
              headers: meta.headers as any,
              body: meta.bodyText,
              query_params: meta.query as any,
              response_status: res.statusCode,
              response_body: originalBody,
              response_headers: res.headers as any,
              response_time_ms: duration,
              action_taken: 'intercepted_no_action',
              matchers_matched: []
            });
            return undefined;
          }

          const responseConfig = parseJsonSafe<Record<string, any>>(matchedRule.response_config, {});
          const delayMs = Number(matchedRule.delay_ms ?? responseConfig.delayMs ?? 0) || 0;
          const reqCtx: TokenContext = {
            bodyText: meta.bodyText,
            headers: meta.headers,
            query: meta.query,
            graphql: meta.graphql,
            responseBody: originalBody
          };

          if (matchedRule.rule_type === 'mock') {
            if (delayMs > 0) await sleep(delayMs);
            const { statusCode, headers, body } = buildMockResponse(matchedRule, reqCtx, meta.headers);
            console.log(
              `[Proxy] Response matched "${matchedRule.name}" (mock) -> HTTP ${statusCode}${delayMs ? ` after ${delayMs}ms delay` : ''}`
            );
            recordAndBroadcastLog({
              request_id: meta.requestId,
              group_id: matchedRule.group_id,
              rule_id: matchedRule.id,
              rule_name: matchedRule.name,
              rule_type: matchedRule.rule_type,
              method: meta.method,
              url: meta.url,
              headers: meta.headers as any,
              body: meta.bodyText,
              query_params: meta.query as any,
              response_status: statusCode,
              response_body: body,
              original_response_body: originalBody,
              response_headers: headers as any,
              response_time_ms: Date.now() - meta.startTime,
              action_taken: 'mocked',
              matchers_matched: [matchedRule.name]
            });
            return { statusCode, headers, body };
          }

          if (matchedRule.rule_type === 'redirect') {
            const statusCode = Number(responseConfig.redirectStatus || matchedRule.mock_response_status) || 302;
            const location = resolveDynamicTokens(responseConfig.redirectUrl || '/', reqCtx);
            console.log(`[Proxy] Response matched "${matchedRule.name}" (redirect ${statusCode}) -> ${location}`);
            recordAndBroadcastLog({
              request_id: meta.requestId,
              group_id: matchedRule.group_id,
              rule_id: matchedRule.id,
              rule_name: matchedRule.name,
              rule_type: matchedRule.rule_type,
              method: meta.method,
              url: meta.url,
              headers: meta.headers as any,
              body: meta.bodyText,
              query_params: meta.query as any,
              response_status: statusCode,
              original_response_body: originalBody,
              response_headers: { location } as any,
              response_time_ms: Date.now() - meta.startTime,
              action_taken: 'mocked',
              matchers_matched: [matchedRule.name]
            });
            return { statusCode, headers: { location }, body: '' };
          }

          if (matchedRule.rule_type === 'timeout') {
            const timeoutMs = delayMs || 5000;
            await sleep(timeoutMs);
            const statusCode = Number(responseConfig.timeoutStatus || matchedRule.mock_response_status) || 504;
            console.warn(`[Proxy] Response matched "${matchedRule.name}" (timeout) -> HTTP ${statusCode} after ${timeoutMs}ms`);
            recordAndBroadcastLog({
              request_id: meta.requestId,
              group_id: matchedRule.group_id,
              rule_id: matchedRule.id,
              rule_name: matchedRule.name,
              rule_type: matchedRule.rule_type,
              method: meta.method,
              url: meta.url,
              headers: meta.headers as any,
              body: meta.bodyText,
              query_params: meta.query as any,
              response_status: statusCode,
              response_body: 'Simulated timeout',
              original_response_body: originalBody,
              response_time_ms: Date.now() - meta.startTime,
              action_taken: 'mocked',
              matchers_matched: [matchedRule.name]
            });
            return { statusCode, body: 'Gateway Timeout (simulated by ChameleoProxy)' };
          }

          if (matchedRule.rule_type === 'delay') {
            if (hasResponseCriteria(matchedRule) && delayMs > 0) {
              console.log(`[Proxy] Response matched "${matchedRule.name}" (delay ${delayMs}ms)`);
              await sleep(delayMs);
            }
          } else if (matchedRule.rule_type === 'variable_delay') {
            if (hasResponseCriteria(matchedRule)) {
              const min = Number(responseConfig.delayMinMs) || 0;
              const max = Math.max(min, Number(responseConfig.delayMaxMs) || min);
              const jitter = Math.floor(min + Math.random() * (max - min + 1));
              console.log(`[Proxy] Response matched "${matchedRule.name}" (variable_delay ${jitter}ms [${min}-${max}ms])`);
              if (jitter > 0) await sleep(jitter);
            }
          }

          if (matchedRule.rule_type !== 'modify') {
            console.log(`[Proxy] Upstream response ${res.statusCode} in ${Date.now() - meta.startTime}ms`);
            recordAndBroadcastLog({
              request_id: meta.requestId,
              group_id: matchedRule.group_id,
              rule_id: matchedRule.id,
              rule_name: matchedRule.name,
              rule_type: matchedRule.rule_type,
              method: meta.method,
              url: meta.url,
              headers: meta.headers as any,
              body: meta.bodyText,
              query_params: meta.query as any,
              response_status: res.statusCode,
              response_body: originalBody,
              response_headers: res.headers as any,
              response_time_ms: Date.now() - meta.startTime,
              action_taken: 'intercepted_no_action',
              matchers_matched: [matchedRule.name]
            });
            return undefined;
          }

      if (delayMs > 0) await sleep(delayMs);

      const contentType = String(res.headers['content-type'] || '').toLowerCase();
      const isTextResponse =
        !contentType ||
        contentType.startsWith('text/') ||
        contentType.includes('json') ||
        contentType.includes('xml') ||
        contentType.includes('html') ||
        contentType.includes('javascript');

      let modifiedBody = originalBody;

      // 1. Response Modifications (JSONPath / XPath)
      const modifications: Array<{ path: string; operation: string; value?: string }> = Array.isArray(
        responseConfig.modifications
      )
        ? responseConfig.modifications
        : [];

      if (isTextResponse && modifications.length > 0) {
        for (const mod of modifications) {
          if (!mod || !mod.path || !mod.path.trim()) continue;
          const modPath = mod.path.trim();
          const op = mod.operation || 'set';
          const resolvedVal = resolveDynamicTokens(String(mod.value ?? ''), {
            ...reqCtx,
            responseBody: modifiedBody
          });

          const useXPath =
            modPath.startsWith('/') ||
            responseConfig.format === 'xml' ||
            contentType.includes('xml') ||
            contentType.includes('html') ||
            isHtmlDocument(modifiedBody);

          if (useXPath) {
            modifiedBody = applyXPathModification(modifiedBody, modPath, op, resolvedVal);
          } else {
            modifiedBody = applyJsonPathModification(modifiedBody, modPath, op, resolvedVal);
          }
        }
      }

      // 2. Free Text Replacements
      const textReplacements: Array<{ find: string; replaceWith: string }> = Array.isArray(
        responseConfig.textReplacements
      )
        ? responseConfig.textReplacements
        : [];

      if (isTextResponse) {
        for (const tr of textReplacements) {
          if (tr && tr.find) {
            const replacement = resolveDynamicTokens(tr.replaceWith ?? '', {
              ...reqCtx,
              responseBody: modifiedBody
            });
            modifiedBody = modifiedBody.split(tr.find).join(replacement);
          }
        }
      }

      // 3. Response Header Modifications
      const headerModifications: Array<{ name: string; operation?: string; value?: string }> = Array.isArray(
        responseConfig.headerModifications
      )
        ? responseConfig.headerModifications
        : [];

      const { headers: nextHeaders, changed: headersChanged } = applyHeaderModifications(
        res.headers,
        headerModifications,
        { ...reqCtx, responseBody: modifiedBody }
      );

      const nextStatus = Number(responseConfig.responseStatus || matchedRule.mock_response_status) || res.statusCode;
      const bodyOrStatusChanged = modifiedBody !== originalBody || nextStatus !== res.statusCode;
      const hasChanges = bodyOrStatusChanged || headersChanged;
      console.log(
        `[Proxy] Modify rule "${matchedRule.name}" -> HTTP ${nextStatus} (${modifications.length} selector(s), ${textReplacements.length} text replacement(s), ${headerModifications.length} header mod(s), ${hasChanges ? 'updated' : 'unchanged'}) in ${Date.now() - meta.startTime}ms`
      );
      if (bodyOrStatusChanged) {
        delete nextHeaders['content-encoding'];
        delete nextHeaders['content-length'];
        delete nextHeaders['transfer-encoding'];
      }

      recordAndBroadcastLog({
        request_id: meta.requestId,
        group_id: matchedRule.group_id,
        rule_id: matchedRule.id,
        rule_name: matchedRule.name,
        rule_type: matchedRule.rule_type,
        method: meta.method,
        url: meta.url,
        headers: meta.headers as any,
        body: meta.bodyText,
        query_params: meta.query as any,
        response_status: nextStatus,
        response_body: modifiedBody,
        original_response_body: originalBody,
        modified_response_body: modifiedBody,
        response_headers: nextHeaders as any,
        response_time_ms: Date.now() - meta.startTime,
        action_taken: 'modified',
        matchers_matched: [matchedRule.name]
      });

      if (!hasChanges) {
        return undefined;
      }

      return {
        statusCode: nextStatus,
        headers: nextHeaders,
        body: modifiedBody
      };
        }
      );
    }
  });

  try {
    await proxyServer.start(proxyPort);
    setProxyRunning(true);
    console.log(`✅ HTTP/HTTPS MITM Proxy running on http://${host}:${proxyPort}`);

    const underlyingServer = (proxyServer as unknown as { server?: { on?: (ev: string, fn: (...args: any[]) => void) => void } }).server;
    underlyingServer?.on?.('close', () => {
      setProxyRunning(false);
      console.warn('[Proxy] HTTP/HTTPS MITM Proxy server closed');
    });
    underlyingServer?.on?.('error', (err: unknown) => {
      setProxyRunning(false);
      console.error('[Proxy] HTTP/HTTPS MITM Proxy server error:', err);
    });
  } catch (err) {
    setProxyRunning(false);
    console.error(`❌ Failed to start HTTP/HTTPS MITM Proxy on port ${proxyPort}:`, err);
  }
  return proxyServer;
}

// ============ INTERCEPTION LOGIC ============

/**
 * Parse GraphQL operation metadata from POST body or GET query params.
 */
export function parseGraphQLRequest(req: express.Request): {
  operationType: 'query' | 'mutation' | 'subscription' | null;
  operationName: string | null;
  variables: Record<string, any>;
  query: string;
} | null {
  let rawBody: any = req.body;
  if (typeof rawBody === 'string') {
    try {
      rawBody = JSON.parse(rawBody);
    } catch {
      rawBody = null;
    }
  }

  const queryText =
    (rawBody && typeof rawBody.query === 'string' ? rawBody.query : null) ??
    (typeof req.query?.query === 'string' ? req.query.query : null);

  let operationName: string | null =
    (rawBody && typeof rawBody.operationName === 'string' ? rawBody.operationName : null) ??
    (typeof req.query?.operationName === 'string' ? req.query.operationName : null);

  let variables: Record<string, any> = {};
  if (rawBody && rawBody.variables && typeof rawBody.variables === 'object') {
    variables = rawBody.variables;
  } else if (typeof req.query?.variables === 'string') {
    try {
      variables = JSON.parse(req.query.variables);
    } catch {
      variables = {};
    }
  }

  if (!queryText && !operationName) {
    return null;
  }

  let operationType: 'query' | 'mutation' | 'subscription' | null = null;
  if (queryText) {
    const match = queryText.trim().match(/^(query|mutation|subscription)(?:\s+([A-Za-z0-9_]+))?/i);
    if (match) {
      operationType = match[1].toLowerCase() as 'query' | 'mutation' | 'subscription';
      if (!operationName && match[2]) {
        operationName = match[2];
      }
    } else if (queryText.trim().startsWith('{')) {
      operationType = 'query';
    }
  }

  return {
    operationType,
    operationName,
    variables,
    query: queryText || ''
  };
}

function getNestedValue(obj: any, dotPath: string): any {
  if (!obj || !dotPath) return undefined;
  return dotPath.split('.').reduce((acc, part) => (acc !== null && acc !== undefined ? acc[part] : undefined), obj);
}

function evaluateOperator(actual: any, operator: string, expected: string): boolean {
  if (operator === 'exists') {
    return actual !== undefined && actual !== null && actual !== '';
  }
  const actualStr = actual === undefined || actual === null ? '' : typeof actual === 'object' ? JSON.stringify(actual) : String(actual);
  switch (operator) {
    case '==':
    case '=':
      return actualStr === expected;
    case '!=':
      return actualStr !== expected;
    case 'contains':
      return actualStr.includes(expected);
    case 'startsWith':
      return actualStr.startsWith(expected);
    case 'endsWith':
      return actualStr.endsWith(expected);
    case 'regex':
      try {
        return new RegExp(expected).test(actualStr);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export function matchesGraphQLCriteria(req: express.Request, rule: any): boolean {
  const matchers = parseJsonSafe<Record<string, any> | null>(rule.matchers, null);
  const gqlConfig =
    matchers?.graphql && typeof matchers.graphql === 'object' && Object.keys(matchers.graphql).length > 0
      ? matchers.graphql
      : null;

  if (!gqlConfig || typeof gqlConfig !== 'object') return true;

  const hasType = gqlConfig.operationType && gqlConfig.operationType !== 'ANY';
  const hasOpName = Boolean(gqlConfig.operationName?.value || gqlConfig.operationName?.operator === 'exists');
  const hasQuery = Boolean(gqlConfig.query?.value);
  const vars: Array<{ path: string; operator: string; value: string }> = Array.isArray(gqlConfig.variables)
    ? gqlConfig.variables.filter((v: any) => v && v.path)
    : [];

  if (!hasType && !hasOpName && !hasQuery && vars.length === 0) {
    return true;
  }

  const parsed = parseGraphQLRequest(req);
  if (!parsed) return false;

  if (hasType && parsed.operationType !== gqlConfig.operationType) {
    return false;
  }
  if (hasOpName && !evaluateOperator(parsed.operationName, gqlConfig.operationName.operator || '==', gqlConfig.operationName.value || '')) {
    return false;
  }
  if (hasQuery && !evaluateOperator(parsed.query, gqlConfig.query.operator || 'contains', gqlConfig.query.value || '')) {
    return false;
  }
  for (const v of vars) {
    const val = getNestedValue(parsed.variables, v.path);
    if (!evaluateOperator(val, v.operator || '==', v.value || '')) {
      return false;
    }
  }

  return true;
}

function matchesRequestCriteria(req: express.Request, rule: any): boolean {
  const matchers = parseJsonSafe<Record<string, any> | null>(rule.matchers, null);
  if (!matchers || typeof matchers !== 'object') return true;

  if (Array.isArray(matchers.headers) && matchers.headers.length > 0) {
    if (!matchesKeyValueMap(req.headers as Record<string, any>, matchers.headers)) {
      return false;
    }
  }

  if (Array.isArray(matchers.queryParams) && matchers.queryParams.length > 0) {
    if (!matchesKeyValueMap((req.query || {}) as Record<string, any>, matchers.queryParams)) {
      return false;
    }
  }

  if (Array.isArray(matchers.queryStrings) && matchers.queryStrings.length > 0) {
    const qIdx = (req.url || '').indexOf('?');
    const rawQuery = qIdx !== -1 ? req.url.slice(qIdx + 1) : '';
    for (const qs of matchers.queryStrings) {
      if (!qs) continue;
      const op = qs.operator || 'contains';
      const val = String(qs.value ?? '');
      if (op !== 'exists' && !val) continue;
      if (!evaluateOperator(rawQuery, op, val)) {
        return false;
      }
    }
  }

  if (Array.isArray(matchers.bodyMatchers) && matchers.bodyMatchers.length > 0) {
    const bodyText =
      typeof req.body === 'string'
        ? req.body
        : req.body !== undefined && req.body !== null
          ? JSON.stringify(req.body)
          : '';
    for (const bm of matchers.bodyMatchers) {
      if (!bm) continue;
      const target = bm.target || bm.type || 'body';
      const pathExpr = bm.path || bm.expression || '';
      const op = bm.operator || '==';
      const expected = String(bm.value ?? '');
      if (op !== 'exists' && !expected && !pathExpr.trim()) continue;

      let actual: any;
      if (target === 'body.json' || target === 'jsonpath') {
        actual = extractByJsonPath(bodyText, pathExpr);
      } else if (target === 'body.xml' || target === 'xpath') {
        actual = extractByXPath(bodyText, pathExpr);
      } else if (target === 'graphql.operation') {
        const gql = parseGraphQLRequest(req);
        actual = pathExpr.startsWith('variables.')
          ? getNestedValue(gql?.variables, pathExpr.slice('variables.'.length))
          : gql?.operationName;
      } else {
        actual = bodyText;
      }

      if (!evaluateOperator(actual, op, expected)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Find all enabled rules that match the request URL, method, request criteria, and GraphQL criteria (in priority order)
 */
export function findMatchingRules(req: express.Request, rules: any[]): any[] {
  const url = req.url; // Include query string
  const matches: any[] = [];

  for (const rule of rules) {
    if (!rule.enabled || rule.group_enabled === false) continue;

    if (rule.method && rule.method !== 'ANY' && rule.method.toUpperCase() !== req.method.toUpperCase()) {
      continue;
    }

    // Check if intercept_url matches (supports wildcards)
    if (!urlMatchesPattern(url, rule.intercept_url)) {
      continue;
    }

    // Check request headers, query params, query strings, and body matchers
    if (!matchesRequestCriteria(req, rule)) {
      continue;
    }

    // Check GraphQL criteria if configured
    if (!matchesGraphQLCriteria(req, rule)) {
      continue;
    }

    matches.push(rule);
  }

  return matches;
}

/**
 * Check if URL matches pattern (supports wildcards like *.example.com)
 */
export function urlMatchesPattern(url: string, pattern: string): boolean {
  // Convert wildcard pattern to regex
  const escapedPattern = pattern
    .replace(/\*/g, '.*')
    .replace(/-/g, '\\-');

  try {
    const regex = new RegExp(`^${escapedPattern}$`, 'i');
    return regex.test(url);
  } catch (error) {
    console.error('Invalid pattern:', pattern, error);
    return false;
  }
}
