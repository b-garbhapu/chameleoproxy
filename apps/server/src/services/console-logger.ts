import { AsyncLocalStorage } from 'node:async_hooks';
import { format } from 'node:util';

export type ConsoleLogLevel = 'info' | 'warn' | 'error' | 'debug';
export type ConsoleLogSource = 'proxy' | 'api' | 'db' | 'pac' | 'ws' | 'system';

export interface RequestLogContext {
  requestId: string;
  method: string;
  url: string;
  source?: ConsoleLogSource;
  ruleType?: string;
  ruleName?: string;
}

export interface ConsoleLogEntry {
  id: number;
  timestamp: string;
  level: ConsoleLogLevel;
  source: ConsoleLogSource;
  requestId?: string;
  method?: string;
  url?: string;
  ruleType?: string;
  ruleName?: string;
  message: string;
}

const MAX_CONSOLE_BUFFER = Number(process.env.CONSOLE_LOG_BUFFER || 500) || 500;
const requestStorage = new AsyncLocalStorage<RequestLogContext>();
const consoleBuffer: ConsoleLogEntry[] = [];

let nextSeqId = 1;
let initialized = false;
let isBroadcasting = false;
let onLogCallback: ((entry: ConsoleLogEntry) => void) | null = null;

export function runWithRequestContext<T>(ctx: RequestLogContext, fn: () => T): T {
  return requestStorage.run(ctx, fn);
}

export function updateRequestContext(patch: Partial<RequestLogContext>): void {
  const store = requestStorage.getStore();
  if (store) {
    Object.assign(store, patch);
  }
}

export function getConsoleBuffer(): ConsoleLogEntry[] {
  return [...consoleBuffer];
}

export function getConsoleBufferLimit(): number {
  const limit = MAX_CONSOLE_BUFFER;
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new Error('CONSOLE_LOG_BUFFER must be a positive integer');
  }
  return limit;
}

function detectSource(message: string, ctx?: RequestLogContext): ConsoleLogSource {
  if (ctx?.source) return ctx.source;
  const trimmed = message.trimStart();
  if (trimmed.startsWith('[Proxy]')) return 'proxy';
  if (trimmed.startsWith('[API]')) return 'api';
  if (trimmed.startsWith('[DB]')) return 'db';
  if (trimmed.startsWith('[PAC]')) return 'pac';
  if (trimmed.startsWith('[WS]')) return 'ws';
  return 'system';
}

function recordEntry(level: ConsoleLogLevel, args: unknown[]): void {
  if (isBroadcasting) return;

  const message = format(...args);
  const ctx = requestStorage.getStore();
  const entry: ConsoleLogEntry = {
    id: nextSeqId++,
    timestamp: new Date().toISOString(),
    level,
    source: detectSource(message, ctx),
    ...(ctx
      ? {
          requestId: ctx.requestId,
          method: ctx.method,
          url: ctx.url,
          ...(ctx.ruleType ? { ruleType: ctx.ruleType } : {}),
          ...(ctx.ruleName ? { ruleName: ctx.ruleName } : {})
        }
      : {}),
    message
  };

  consoleBuffer.push(entry);
  if (consoleBuffer.length > MAX_CONSOLE_BUFFER) {
    consoleBuffer.splice(0, consoleBuffer.length - MAX_CONSOLE_BUFFER);
  }

  if (onLogCallback) {
    isBroadcasting = true;
    try {
      onLogCallback(entry);
    } catch {
      // Never recurse if broadcasting fails
    } finally {
      isBroadcasting = false;
    }
  }
}

export function initConsoleLogger(onLog?: (entry: ConsoleLogEntry) => void): void {
  if (onLog) {
    onLogCallback = onLog;
  }
  if (initialized) return;
  getConsoleBufferLimit();
  initialized = true;

  const origLog = console.log.bind(console);
  const origInfo = console.info.bind(console);
  const origWarn = console.warn.bind(console);
  const origError = console.error.bind(console);
  const origDebug = console.debug.bind(console);

  console.log = (...args: unknown[]) => {
    origLog(...args);
    recordEntry('info', args);
  };

  console.info = (...args: unknown[]) => {
    origInfo(...args);
    recordEntry('info', args);
  };

  console.warn = (...args: unknown[]) => {
    origWarn(...args);
    recordEntry('warn', args);
  };

  console.error = (...args: unknown[]) => {
    origError(...args);
    recordEntry('error', args);
  };

  console.debug = (...args: unknown[]) => {
    origDebug(...args);
    recordEntry('debug', args);
  };
}
