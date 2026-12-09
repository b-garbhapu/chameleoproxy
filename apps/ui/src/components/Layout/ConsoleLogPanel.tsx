import React, { useEffect, useMemo, useRef, useState } from 'react';
import ResizablePanel from './ResizablePanel';
import type { TrafficLogEntry } from './NetworkTrafficPanel';

export type ConsoleLogLevel = 'info' | 'warn' | 'error' | 'debug';
export type ConsoleLogSource = 'proxy' | 'api' | 'db' | 'pac' | 'ws' | 'system';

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

interface ConsoleLogPanelProps {
  entries: ConsoleLogEntry[];
  trafficLogs: TrafficLogEntry[];
  height: number;
  isDragging: boolean;
  onClear: () => void;
  onClose: () => void;
  onInspectTrafficLog: (log: TrafficLogEntry) => void;
}

type TimelineItem =
  | { kind: 'single'; entry: ConsoleLogEntry }
  | {
      kind: 'group';
      requestId: string;
      method: string;
      url: string;
      ruleType?: string;
      ruleName?: string;
      entries: ConsoleLogEntry[];
      highestLevel: ConsoleLogLevel;
    };

function getRuleActionBadge(ruleType?: string): { bg: string; color: string; label: string } | null {
  if (!ruleType) return null;
  switch (ruleType) {
    case 'mock':
      return { bg: 'rgba(76, 175, 80, 0.2)', color: '#4caf50', label: 'Mocked' };
    case 'modify':
      return { bg: 'rgba(156, 39, 176, 0.2)', color: '#c084fc', label: 'Modified' };
    case 'delay':
      return { bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', label: 'Delayed' };
    case 'variable_delay':
      return { bg: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', label: 'Variable Delay' };
    case 'timeout':
      return { bg: 'rgba(239, 68, 68, 0.2)', color: '#f87171', label: 'Timeout' };
    case 'redirect':
      return { bg: 'rgba(6, 182, 212, 0.2)', color: '#22d3ee', label: 'Redirected' };
    case 'unmatched':
      return { bg: 'rgba(107, 114, 128, 0.2)', color: '#9ca3af', label: 'Unmatched' };
    default:
      return { bg: 'rgba(107, 114, 128, 0.2)', color: '#9ca3af', label: ruleType };
  }
}

function getLevelStyle(level: ConsoleLogLevel): { color: string; bg: string; label: string } {
  switch (level) {
    case 'error':
      return { color: '#fca5a5', bg: 'rgba(239, 68, 68, 0.2)', label: 'ERROR' };
    case 'warn':
      return { color: '#fcd34d', bg: 'rgba(245, 158, 11, 0.2)', label: 'WARN' };
    case 'debug':
      return { color: '#c4b5fd', bg: 'rgba(139, 92, 246, 0.2)', label: 'DEBUG' };
    case 'info':
    default:
      return { color: '#93c5fd', bg: 'rgba(59, 130, 246, 0.18)', label: 'INFO' };
  }
}

function getSourceColor(source: ConsoleLogSource): string {
  switch (source) {
    case 'proxy':
      return '#4ade80';
    case 'api':
      return '#60a5fa';
    case 'db':
      return '#c084fc';
    case 'pac':
      return '#22d3ee';
    case 'ws':
      return '#f472b6';
    case 'system':
    default:
      return '#9ca3af';
  }
}

const LEVEL_RANK: Record<ConsoleLogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3
};

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString(undefined, { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
  } catch {
    return '--:--:--';
  }
}

export default function ConsoleLogPanel({
  entries,
  trafficLogs,
  height,
  isDragging,
  onClear,
  onClose,
  onInspectTrafficLog
}: ConsoleLogPanelProps) {
  const [viewMode, setViewMode] = useState<'grouped' | 'stream'>('grouped');
  const [levelFilter, setLevelFilter] = useState<'all' | ConsoleLogLevel>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | ConsoleLogSource>('all');
  const [proxyMatchFilter, setProxyMatchFilter] = useState<'all' | 'matched' | 'unmatched'>('all');
  const [searchText, setSearchText] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const bottomRef = useRef<HTMLDivElement>(null);

  const filteredEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return entries.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (sourceFilter !== 'all' && entry.source !== sourceFilter) return false;
      if (sourceFilter === 'proxy' && proxyMatchFilter !== 'all') {
        const isMatched = Boolean(entry.ruleType && entry.ruleType !== 'unmatched');
        if (proxyMatchFilter === 'matched' && !isMatched) return false;
        if (proxyMatchFilter === 'unmatched' && entry.ruleType !== 'unmatched') return false;
      }
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        (entry.url || '').toLowerCase().includes(q) ||
        (entry.method || '').toLowerCase().includes(q) ||
        (entry.requestId || '').toLowerCase().includes(q) ||
        (entry.ruleName || '').toLowerCase().includes(q) ||
        (entry.ruleType || '').toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q)
      );
    });
  }, [entries, levelFilter, sourceFilter, proxyMatchFilter, searchText]);

  const timeline = useMemo<TimelineItem[]>(() => {
    if (viewMode === 'stream') {
      return filteredEntries.map((entry) => ({ kind: 'single', entry }));
    }

    const items: TimelineItem[] = [];
    const groupMap = new Map<string, Extract<TimelineItem, { kind: 'group' }>>();

    for (const entry of filteredEntries) {
      if (!entry.requestId) {
        items.push({ kind: 'single', entry });
        continue;
      }

      let group = groupMap.get(entry.requestId);
      if (!group) {
        group = {
          kind: 'group',
          requestId: entry.requestId,
          method: entry.method || 'REQ',
          url: entry.url || '',
          ruleType: entry.ruleType,
          ruleName: entry.ruleName,
          entries: [],
          highestLevel: entry.level
        };
        groupMap.set(entry.requestId, group);
        items.push(group);
      } else {
        if (!group.ruleType && entry.ruleType) group.ruleType = entry.ruleType;
        if (!group.ruleName && entry.ruleName) group.ruleName = entry.ruleName;
      }

      group.entries.push(entry);
      if (LEVEL_RANK[entry.level] > LEVEL_RANK[group.highestLevel]) {
        group.highestLevel = entry.level;
      }
    }

    return items;
  }, [filteredEntries, viewMode]);

  useEffect(() => {
    if (autoScroll && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'auto', block: 'end' });
    }
  }, [filteredEntries.length, autoScroll, viewMode]);

  const toggleGroup = (requestId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [requestId]: !prev[requestId] }));
  };

  const trafficByRequestId = useMemo(() => {
    const map = new Map<string, TrafficLogEntry>();
    for (const t of trafficLogs) {
      if (t.request_id) {
        map.set(t.request_id, t);
      }
    }
    return map;
  }, [trafficLogs]);

  return (
    <ResizablePanel
      title="Console Log"
      style={{
        height: `${height}px`,
        width: '100%',
        flexShrink: 0,
        pointerEvents: isDragging ? 'none' : 'auto'
      }}
      headerRight={
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', borderRadius: '4px', overflow: 'hidden', border: '1px solid var(--border-color, var(--bg-card))' }}>
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`btn ${viewMode === 'grouped' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '2px 8px', fontSize: '0.7rem', borderRadius: 0, border: 'none' }}
              title="Group logs by request while keeping system logs inline"
            >
              Grouped
            </button>
            <button
              type="button"
              onClick={() => setViewMode('stream')}
              className={`btn ${viewMode === 'stream' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '2px 8px', fontSize: '0.7rem', borderRadius: 0, border: 'none' }}
              title="Show raw chronological stream"
            >
              Stream
            </button>
          </div>

          <select
            aria-label="Filter console by level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as 'all' | ConsoleLogLevel)}
            className="btn btn-secondary"
            style={{ padding: '3px 6px', fontSize: '0.7rem' }}
          >
            <option value="all">All Levels</option>
            <option value="info">Info</option>
            <option value="warn">Warn</option>
            <option value="error">Error</option>
            <option value="debug">Debug</option>
          </select>

          <select
            aria-label="Filter console by source"
            value={sourceFilter}
            onChange={(e) => {
              const next = e.target.value as 'all' | ConsoleLogSource;
              setSourceFilter(next);
              if (next !== 'proxy') setProxyMatchFilter('all');
            }}
            className="btn btn-secondary"
            style={{ padding: '3px 6px', fontSize: '0.7rem' }}
          >
            <option value="all">All Sources</option>
            <option value="proxy">Proxy</option>
            <option value="api">API</option>
            <option value="db">DB</option>
            <option value="pac">PAC</option>
            <option value="ws">WS</option>
            <option value="system">System</option>
          </select>

          {sourceFilter === 'proxy' && (
            <select
              aria-label="Filter proxy logs by rule match"
              value={proxyMatchFilter}
              onChange={(e) => setProxyMatchFilter(e.target.value as 'all' | 'matched' | 'unmatched')}
              className="btn btn-secondary"
              style={{ padding: '3px 6px', fontSize: '0.7rem' }}
            >
              <option value="all">All Proxy</option>
              <option value="matched">Matched Rules</option>
              <option value="unmatched">Unmatched Rules</option>
            </select>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter console..."
              aria-label="Filter console logs"
              style={{
                width: '160px',
                maxWidth: '25vw',
                padding: '3px 8px',
                borderRadius: '4px',
                border: '1px solid var(--border-color, var(--bg-card))',
                backgroundColor: 'var(--bg-primary)',
                color: 'var(--text-primary)',
                fontSize: '0.72rem'
              }}
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                className="btn btn-secondary"
                style={{ padding: '2px 6px', fontSize: '0.7rem' }}
                title="Clear console filter"
              >
                ×
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setAutoScroll((prev) => !prev)}
            className={`btn ${autoScroll ? 'btn-primary' : 'btn-secondary'}`}
            style={{ padding: '3px 8px', fontSize: '0.7rem' }}
            title={autoScroll ? 'Auto-scroll enabled (click to pause)' : 'Auto-scroll paused (click to follow)'}
          >
            {autoScroll ? '📌 Follow' : '⏸ Paused'}
          </button>

          <span
            className="badge"
            style={{
              backgroundColor: 'rgba(59, 130, 246, 0.15)',
              color: '#93c5fd',
              fontSize: '0.7rem'
            }}
          >
            {filteredEntries.length}
          </span>

          <button
            type="button"
            onClick={onClear}
            className="btn btn-secondary"
            style={{ padding: '3px 8px', fontSize: '0.72rem' }}
            title="Clear visible console entries"
          >
            Clear
          </button>

          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary"
            style={{ padding: '3px 8px', fontSize: '0.72rem' }}
            title="Hide Console Log"
          >
            ✕
          </button>
        </div>
      }
      contentStyle={{ padding: '8px 12px' }}
    >
      {filteredEntries.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', fontSize: '0.82rem', padding: '16px 0' }}>
          No console logs yet. Live server, proxy, and rule evaluation logs will stream here automatically.
        </p>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            fontFamily: 'monospace',
            fontSize: '0.76rem',
            minWidth: 0
          }}
        >
          {timeline.map((item) => {
            if (item.kind === 'single') {
              return <ConsoleLogLine key={item.entry.id} entry={item.entry} showRequestTag={viewMode === 'stream'} />;
            }

            const isCollapsed = Boolean(collapsedGroups[item.requestId]);
            const levelStyle = getLevelStyle(item.highestLevel);
            const matchedTraffic = trafficByRequestId.get(item.requestId);
            const actionBadge = getRuleActionBadge(item.ruleType);

            return (
              <div
                key={`group-${item.requestId}`}
                style={{
                  borderRadius: '6px',
                  border: `1px solid ${
                    item.highestLevel === 'error'
                      ? 'rgba(239, 68, 68, 0.4)'
                      : item.highestLevel === 'warn'
                        ? 'rgba(245, 158, 11, 0.35)'
                        : 'rgba(59, 130, 246, 0.25)'
                  }`,
                  backgroundColor: 'rgba(255, 255, 255, 0.025)',
                  overflow: 'hidden',
                  minWidth: 0
                }}
              >
                <div
                  onClick={() => toggleGroup(item.requestId)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '5px 8px',
                    backgroundColor: 'rgba(255, 255, 255, 0.04)',
                    cursor: 'pointer',
                    flexWrap: 'wrap',
                    minWidth: 0
                  }}
                >
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.7rem', flexShrink: 0 }}>
                    {isCollapsed ? '▶' : '▼'}
                  </span>
                  <span style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>
                    {formatTime(item.entries[0].timestamp)}
                  </span>
                  <span
                    className="badge"
                    style={{ backgroundColor: levelStyle.bg, color: levelStyle.color, fontSize: '0.66rem', padding: '1px 5px' }}
                  >
                    {levelStyle.label}
                  </span>
                  <span style={{ fontWeight: 700, color: '#93c5fd', flexShrink: 0 }}>
                    {item.method}
                  </span>
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                      color: 'var(--text-primary)'
                    }}
                  >
                    {item.url}
                  </span>
                  {actionBadge && (
                    <span
                      className="badge"
                      title={item.ruleName ? `Rule: ${item.ruleName}` : undefined}
                      style={{
                        backgroundColor: actionBadge.bg,
                        color: actionBadge.color,
                        fontSize: '0.66rem',
                        padding: '1px 6px',
                        flexShrink: 0
                      }}
                    >
                      {actionBadge.label}
                    </span>
                  )}
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.68rem', flexShrink: 0 }}>
                    {item.entries.length} {item.entries.length === 1 ? 'log' : 'logs'}
                  </span>
                  {matchedTraffic && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectTrafficLog(matchedTraffic);
                      }}
                      className="btn btn-secondary"
                      style={{ padding: '1px 6px', fontSize: '0.68rem', flexShrink: 0 }}
                      title="Open this request in Request/Response Inspector"
                    >
                      Inspect
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: '6px 8px 6px 22px', minWidth: 0 }}>
                    {item.entries.map((entry) => (
                      <ConsoleLogLine key={entry.id} entry={entry} showRequestTag={false} compact />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      )}
    </ResizablePanel>
  );
}

function ConsoleLogLine({
  entry,
  showRequestTag,
  compact = false
}: {
  entry: ConsoleLogEntry;
  showRequestTag: boolean;
  compact?: boolean;
}) {
  const levelStyle = getLevelStyle(entry.level);
  const sourceColor = getSourceColor(entry.source);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        gap: '8px',
        flexWrap: 'wrap',
        padding: compact ? '2px 4px' : '4px 8px',
        borderRadius: '4px',
        backgroundColor: compact ? 'transparent' : 'rgba(255, 255, 255, 0.03)',
        minWidth: 0
      }}
    >
      <span style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>
        {formatTime(entry.timestamp)}
      </span>
      <span
        className="badge"
        style={{
          backgroundColor: levelStyle.bg,
          color: levelStyle.color,
          fontSize: '0.65rem',
          padding: '1px 5px',
          flexShrink: 0
        }}
      >
        {levelStyle.label}
      </span>
      <span style={{ color: sourceColor, fontWeight: 600, fontSize: '0.7rem', flexShrink: 0 }}>
        [{entry.source}]
      </span>
      {showRequestTag && entry.method && entry.url && (
        <span
          style={{
            color: '#93c5fd',
            fontSize: '0.7rem',
            overflowWrap: 'anywhere',
            wordBreak: 'break-word'
          }}
        >
          [{entry.method} {entry.url}]
        </span>
      )}
      <span
        style={{
          flex: 1,
          minWidth: 0,
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          color: entry.level === 'error' ? '#fca5a5' : entry.level === 'warn' ? '#fde68a' : 'var(--text-primary)'
        }}
      >
        {entry.message}
      </span>
    </div>
  );
}
