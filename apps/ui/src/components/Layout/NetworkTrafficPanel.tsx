import React, { useState, useEffect } from 'react';
import ResizablePanel from './ResizablePanel';
import { getRuleActionBadge, type RuleType } from './ruleActions';

export interface TrafficLogEntry {
  id: number;
  request_id?: string;
  group_id?: number;
  method: string;
  url: string;
  headers?: any;
  body?: string;
  query_params?: any;
  status?: number;
  response_status?: number;
  response_headers?: any;
  action?: 'mocked' | 'modified' | 'intercepted_no_action' | 'not_intercepted';
  action_taken?: 'mocked' | 'modified' | 'intercepted_no_action' | 'not_intercepted';
  timestamp?: string;
  created_at?: string;
  response_time_ms?: number;
  rule_id?: number;
  rule_name?: string;
  rule_type?: RuleType | null;
  is_modified_unchanged?: boolean;
  original_response_body?: string;
  original_response_body_length?: number;
  original_response_body_truncated?: boolean;
  modified_response_body?: string;
  matchers_matched?: any;
  response_body?: string;
  response_body_length?: number;
  response_body_truncated?: boolean;
}

interface NetworkTrafficPanelProps {
  logs: TrafficLogEntry[];
  logLimit: number;
  deletedTrafficCutoff: number;
  trafficRevision: number;
  deletingTraffic: boolean;
  fetchingTraffic: boolean;
  webSocketConnected: boolean;
  onLogClick: (log: TrafficLogEntry) => void;
  onDeleteLogs?: () => void;
  onFetchLogs: () => void;
  selectedLogId?: number | null;
  style?: React.CSSProperties;
}

function getStatusColor(status?: number): string {
  if (!status) return '#9ca3af';
  if (status >= 200 && status < 300) return '#4caf50';
  if (status >= 300 && status < 400) return '#ff9800';
  if (status >= 400 && status < 500) return '#f59e0b';
  return '#f44336';
}

function getMethodColor(method: string): string {
  switch ((method || '').toUpperCase()) {
    case 'GET':
      return '#4caf50';
    case 'POST':
      return '#2196f3';
    case 'PUT':
      return '#ff9800';
    case 'PATCH':
      return '#a855f7';
    case 'DELETE':
      return '#f44336';
    default:
      return '#9ca3af';
  }
}

function getLogAction(log: TrafficLogEntry): string {
  return log.action_taken || log.action || 'not_intercepted';
}

function isLogModifiedUnchanged(log: TrafficLogEntry): boolean {
  if (typeof log.is_modified_unchanged === 'boolean') return log.is_modified_unchanged;
  return (
    getLogAction(log) === 'modified' &&
    !log.original_response_body_truncated &&
    !log.response_body_truncated &&
    typeof log.original_response_body === 'string' &&
    typeof log.response_body === 'string' &&
    log.original_response_body === log.response_body
  );
}

type TrafficFilter = 'all' | 'matched' | 'mocked' | 'modified' | 'modified_unchanged' | 'intercepted_no_action' | 'not_intercepted' | 'redirect' | 'timeout' | 'delay' | 'variable_delay';

function isMatchedLog(log: TrafficLogEntry): boolean {
  const action = getLogAction(log);
  return Boolean(log.rule_type || log.rule_id || log.rule_name || action === 'mocked' || action === 'modified');
}

function getDisplayAction(log: TrafficLogEntry): Exclude<TrafficFilter, 'all' | 'matched'> {
  if (log.rule_type === 'mock') return 'mocked';
  if (log.rule_type === 'modify') return isLogModifiedUnchanged(log) ? 'modified_unchanged' : 'modified';
  if (log.rule_type) return log.rule_type;
  const action = getLogAction(log);
  if (action === 'modified') return isLogModifiedUnchanged(log) ? 'modified_unchanged' : 'modified';
  if (action === 'mocked' || action === 'intercepted_no_action') return action;
  return 'not_intercepted';
}

function getActionBadge(action?: string): { bg: string; color: string; label: string } {
  switch (action) {
    case 'mocked':
      return { bg: 'rgba(76, 175, 80, 0.2)', color: '#4caf50', label: 'Mocked' };
    case 'modified':
      return { bg: 'rgba(156, 39, 176, 0.2)', color: '#c084fc', label: 'Modified' };
    case 'intercepted_no_action':
      return { bg: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b', label: 'Intercepted' };
    case 'not_intercepted':
    default:
      return { bg: 'rgba(107, 114, 128, 0.2)', color: '#9ca3af', label: 'Forwarded' };
  }
}

export default function NetworkTrafficPanel({
  logs,
  logLimit,
  deletedTrafficCutoff,
  trafficRevision,
  deletingTraffic,
  fetchingTraffic,
  webSocketConnected,
  onLogClick,
  onDeleteLogs,
  onFetchLogs,
  selectedLogId,
  style
}: NetworkTrafficPanelProps) {
  const [filter, setFilter] = useState<TrafficFilter>('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [serverSearchLogs, setServerSearchLogs] = useState<{ logs: TrafficLogEntry[]; revision: number; query: string; filter: TrafficFilter; method: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const latestLogId = logs[0]?.id;

  useEffect(() => {
    const query = searchText.trim();
    setSearchError('');
    if (!query) {
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const params = new URLSearchParams({ q: query, limit: String(logLimit) });
        if (filter !== 'all') {
          params.set('displayAction', filter);
        }
        if (methodFilter !== 'all') params.set('method', methodFilter);
        const res = await fetch(`/api/logs?${params.toString()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!cancelled) {
          setServerSearchLogs({ logs: Array.isArray(json.data) ? json.data : [], revision: trafficRevision, query, filter, method: methodFilter });
        }
      } catch (error) {
        if (!cancelled) {
          setServerSearchLogs(null);
          setSearchError(error instanceof Error ? error.message : 'Unknown error');
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchText, filter, methodFilter, logLimit, trafficRevision, latestLogId]);

  const normalizedSearch = searchText.trim().toLowerCase();
  const currentSearch = serverSearchLogs?.revision === trafficRevision &&
    serverSearchLogs.query === searchText.trim() &&
    serverSearchLogs.filter === filter &&
    serverSearchLogs.method === methodFilter ? serverSearchLogs.logs : null;
  const baseLogs = normalizedSearch && currentSearch !== null ? currentSearch : logs;
  const filteredLogs = baseLogs.filter(log => {
    if (log.id <= deletedTrafficCutoff) return false;
    const action = getDisplayAction(log);
    if (filter === 'matched' && !isMatchedLog(log)) return false;
    if (filter === 'intercepted_no_action' && isMatchedLog(log)) return false;
    if (filter !== 'all' && filter !== 'matched' && action !== filter) return false;
    if (methodFilter !== 'all' && log.method.toUpperCase() !== methodFilter) return false;
    if (!normalizedSearch) return true;
    // When backed by server search, results already matched full payloads in SQLite
    if (currentSearch !== null) return true;
    const statusStr = String(log.response_status ?? log.status ?? '');
    const displayLabel = action === 'modified_unchanged' ? 'modified (unchanged)' : action;
    return (
      (log.url || '').toLowerCase().includes(normalizedSearch) ||
      (log.method || '').toLowerCase().includes(normalizedSearch) ||
      statusStr.includes(normalizedSearch) ||
      displayLabel.toLowerCase().includes(normalizedSearch) ||
      (log.rule_name || '').toLowerCase().includes(normalizedSearch) ||
      (log.rule_type || '').toLowerCase().includes(normalizedSearch) ||
      JSON.stringify(log.headers ?? '').toLowerCase().includes(normalizedSearch) ||
      (log.body || '').toLowerCase().includes(normalizedSearch) ||
      JSON.stringify(log.query_params ?? '').toLowerCase().includes(normalizedSearch) ||
      JSON.stringify(log.response_headers ?? '').toLowerCase().includes(normalizedSearch) ||
      (log.response_body || '').toLowerCase().includes(normalizedSearch) ||
      (log.original_response_body || '').toLowerCase().includes(normalizedSearch) ||
      (log.modified_response_body || '').toLowerCase().includes(normalizedSearch)
    );
  });
  const methods = Array.from(new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'CONNECT', 'TRACE', ...logs.map(log => log.method.toUpperCase())]));
  const fetchDisabled = webSocketConnected || fetchingTraffic;
  const fetchTooltip = webSocketConnected
    ? 'Fetch is available only when the WebSocket is disconnected; traffic updates live while connected.'
    : `WebSocket disconnected. Fetch the latest ${logLimit} traffic logs.`;

  return (
    <ResizablePanel
      title="Network Traffic"
      style={style}
      headerRight={
        <>
          <span
            className="badge"
            style={{
              backgroundColor: 'rgba(59, 130, 246, 0.15)',
              color: '#93c5fd',
              fontSize: '0.7rem'
            }}
          >
            {filteredLogs.length}
          </span>
          <span title={fetchTooltip} style={{ display: 'inline-flex' }}>
            <button
              type="button"
              onClick={onFetchLogs}
              disabled={fetchDisabled}
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem', pointerEvents: fetchDisabled ? 'none' : undefined }}
              title={fetchTooltip}
            >
              {fetchingTraffic ? 'Fetching...' : 'Fetch'}
            </button>
          </span>
          {onDeleteLogs && (
            <button
              type="button"
              onClick={onDeleteLogs}
              disabled={deletingTraffic}
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              title="Permanently delete all stored traffic logs"
            >
              {deletingTraffic ? 'Deleting...' : 'Delete'}
            </button>
          )}
        </>
      }
      headerBottom={
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: '6px' }}>
            <select
            aria-label="Filter network traffic by action"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="btn btn-secondary"
            style={{
              width: '100%',
              padding: '6px 10px',
              fontSize: '0.75rem',
              textAlign: 'left'
            }}
          >
            <option value="all">All Traffic ({logs.length})</option>
            <option value="matched">Matched Rules</option>
            <option value="mocked">Mocked</option>
            <option value="modified">Modified</option>
            <option value="modified_unchanged">Modified (Unchanged)</option>
            <option value="redirect">Redirected</option>
            <option value="timeout">Timeout</option>
            <option value="delay">Delayed</option>
            <option value="variable_delay">Variable Delay</option>
            <option value="intercepted_no_action">Intercepted (No Rule)</option>
            <option value="not_intercepted">Forwarded</option>
            </select>
            <select
            aria-label="Filter network traffic by method"
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="btn btn-secondary"
            style={{ width: '100%', minWidth: 0, padding: '6px 10px', fontSize: '0.75rem', textAlign: 'left' }}
          >
            <option value="all">All Methods</option>
            {methods.map(method => <option key={method} value={method}>{method}</option>)}
            </select>
          </div>

          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search URL, headers, bodies..."
              aria-label="Filter network traffic by text"
              style={{
                flex: 1,
                minWidth: 0,
                padding: '5px 8px',
                borderRadius: '4px',
                border: '1px solid var(--border-color, var(--bg-card))',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontSize: '0.75rem'
              }}
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                className="btn btn-secondary"
                style={{ padding: '4px 8px', fontSize: '0.72rem' }}
                title="Clear search filter"
                aria-label="Clear search filter"
              >
                ×
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setMethodFilter('all');
                setSearchText('');
              }}
              disabled={filter === 'all' && methodFilter === 'all' && !searchText}
              className="btn btn-secondary"
              style={{ padding: '4px 8px', fontSize: '0.72rem' }}
              title="Reset all traffic filters"
              aria-label="Reset all traffic filters"
            >
              Reset
            </button>
          </div>
        </div>
      }
    >
      {searching && (
        <div style={{ padding: '4px 8px', fontSize: '0.72rem', color: '#93c5fd', textAlign: 'center' }}>
          Searching full payloads in database...
        </div>
      )}
      {searchError && (
        <div role="alert" style={{ padding: '4px 8px', fontSize: '0.72rem', color: 'var(--error)' }}>
          Database search failed ({searchError}). Showing matches from recent traffic only.
        </div>
      )}
      {filteredLogs.length === 0 ? (
        <div style={{ padding: '24px 8px', color: 'var(--text-secondary)', textAlign: 'center', fontSize: '0.85rem' }}>
          {logs.length === 0
            ? 'No network traffic captured yet. Requests will appear here when intercepted.'
            : 'No requests match the selected filter.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
          {filteredLogs.map(log => (
            <LogEntryItem
              key={log.id}
              log={log}
              onClick={() => onLogClick(log)}
              isSelected={selectedLogId === log.id}
            />
          ))}
        </div>
      )}
    </ResizablePanel>
  );
}

interface LogEntryItemProps {
  log: TrafficLogEntry;
  onClick: () => void;
  isSelected: boolean;
}

function LogEntryItem({ log, onClick, isSelected }: LogEntryItemProps) {
  const action = getLogAction(log);
  const status = log.response_status ?? log.status;
  const timestamp = log.created_at || log.timestamp;
  const isModifiedUnchanged = isLogModifiedUnchanged(log);
  const ruleBadge = getRuleActionBadge(log.rule_type);
  const badge = isModifiedUnchanged
    ? { bg: 'rgba(245, 158, 11, 0.16)', color: '#fbbf24', label: 'Modified (Unchanged)' }
    : ruleBadge || getActionBadge(action);
  const methodColor = getMethodColor(log.method);
  const statusColor = getStatusColor(status);

  const MAX_URL_CHARS = 90;
  const displayUrl =
    log.url && log.url.length > MAX_URL_CHARS
      ? `${log.url.slice(0, MAX_URL_CHARS)}...`
      : log.url;

  return (
    <div
      onClick={onClick}
      title={log.url}
      style={{
        padding: '10px',
        borderRadius: '8px',
        backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.14)' : 'rgba(255, 255, 255, 0.03)',
        border: `1px solid ${isSelected ? 'rgba(59, 130, 246, 0.5)' : 'var(--border-color, var(--bg-card))'}`,
        cursor: 'pointer',
        transition: 'background-color 0.15s, border-color 0.15s',
        fontSize: '0.8rem',
        minWidth: 0
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '6px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
          <span
            className="badge"
            style={{
              backgroundColor: `${methodColor}20`,
              color: methodColor,
              fontSize: '0.7rem',
              padding: '2px 6px'
            }}
          >
            {log.method}
          </span>
          <span
            className="badge"
            style={{
              backgroundColor: `${statusColor}18`,
              color: statusColor,
              fontSize: '0.7rem',
              padding: '2px 6px'
            }}
          >
            {status ?? '-'}
          </span>
        </div>

        <span
          className="badge"
          style={{
            backgroundColor: badge.bg,
            color: badge.color,
            fontSize: '0.68rem',
            padding: '2px 6px',
            flexShrink: 0
          }}
        >
          {badge.label}
        </span>
      </div>

      <div
        title={log.url}
        style={{
          fontWeight: 500,
          marginBottom: '4px',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          lineHeight: 1.35,
          color: 'var(--text-primary)'
        }}
      >
        {displayUrl}
      </div>

      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
        <span>{timestamp ? new Date(timestamp).toLocaleTimeString() : '-'}</span>
        {log.rule_name && (
          <span style={{ color: '#93c5fd', overflowWrap: 'anywhere' }}>
            Rule: {log.rule_name}
          </span>
        )}
        {typeof log.response_time_ms === 'number' && <span>{log.response_time_ms}ms</span>}
      </div>
    </div>
  );
}
