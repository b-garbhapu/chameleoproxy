import React, { useState, useEffect } from 'react';
import Editor, { DiffEditor } from '@monaco-editor/react';
import { getRuleActionBadge } from './ruleActions';

interface RequestResponseViewerProps {
  log: any;
  theme?: 'dark' | 'light';
  onOpenRule?: (ruleId: number) => void;
  onCreateRuleFromLog?: (log: any) => void;
}

function formatSizeLabel(charCount: number): string {
  if (charCount >= 1024 * 1024) {
    return `${charCount.toLocaleString()} chars (~${(charCount / (1024 * 1024)).toFixed(2)} MB)`;
  }
  if (charCount >= 1024) {
    return `${charCount.toLocaleString()} chars (~${(charCount / 1024).toFixed(1)} KB)`;
  }
  return `${charCount.toLocaleString()} chars`;
}

export default function RequestResponseViewer({
  log,
  theme = 'dark',
  onOpenRule,
  onCreateRuleFromLog
}: RequestResponseViewerProps) {
  const monacoTheme = theme === 'light' ? 'vs' : 'vs-dark';
  const [activeTab, setActiveTab] = useState<'request' | 'response' | 'diff'>('request');
  const [fullLog, setFullLog] = useState<any | null>(null);
  const [fetchingFull, setFetchingFull] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    setFullLog(null);
    setFetchingFull(false);
    setFetchError(null);
  }, [log?.id]);

  const activeLog = fullLog && fullLog.id === log?.id ? fullLog : log;
  const isResponseTruncated = Boolean(activeLog?.response_body_truncated) && !(fullLog && fullLog.id === log?.id);
  const isOriginalTruncated = Boolean(activeLog?.original_response_body_truncated) && !(fullLog && fullLog.id === log?.id);
  const isDiffTruncated = isResponseTruncated || isOriginalTruncated;

  const handleFetchFullResponse = async () => {
    if (!log?.id || fetchingFull) return;
    setFetchingFull(true);
    setFetchError(null);
    try {
      const res = await fetch(`/api/logs/detail/${log.id}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setFullLog(data.data || null);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch full response');
    } finally {
      setFetchingFull(false);
    }
  };

  const parseJson = (data: string | any): string => {
    if (data === undefined || data === null || data === '') return '';
    try {
      const parsed = typeof data === 'string' ? JSON.parse(data) : data;
      return JSON.stringify(parsed, null, 2);
    } catch {
      return typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    }
  };

  const formatQueryParams = (params: any): string => {
    if (!params) return '';
    if (Array.isArray(params)) {
      return params
        .map((p) => {
          const operator = p.operator || '=';
          const value = p.value !== undefined ? ` ${operator} ${p.value}` : '';
          return `${p.key}${value}`;
        })
        .join('\n');
    }
    if (typeof params === 'object') {
      return Object.entries(params)
        .map(([k, v]) => `${k} = ${String(v)}`)
        .join('\n');
    }
    return String(params);
  };

  const normalizeHeaders = (headers: any): Array<[string, string]> => {
    if (!headers) return [];
    if (Array.isArray(headers)) {
      return headers
        .filter((h) => h && h.name !== undefined)
        .map((h) => [String(h.name), String(h.value ?? '')]);
    }
    if (typeof headers === 'string') {
      try {
        return normalizeHeaders(JSON.parse(headers));
      } catch {
        return [['raw', headers]];
      }
    }
    if (typeof headers === 'object') {
      return Object.entries(headers).map(([k, v]) => [k, String(v ?? '')]);
    }
    return [];
  };

  const detectLanguage = (text: string): string => {
    const trimmed = text.trim();
    if (!trimmed) return 'plaintext';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        JSON.parse(trimmed);
        return 'json';
      } catch {
        // fallback
      }
    }
    if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.includes('<body')) {
      return 'html';
    }
    if (trimmed.startsWith('<')) {
      return 'xml';
    }
    return 'plaintext';
  };

  const originalResponse = activeLog.original_response_body ? parseJson(activeLog.original_response_body) : '';
  const modifiedResponse = activeLog.response_body ? parseJson(activeLog.response_body) : '';
  const hasDiff = Boolean(originalResponse && modifiedResponse);
  const isModifiedUnchanged =
    activeLog.action_taken === 'modified' &&
    hasDiff &&
    originalResponse === modifiedResponse &&
    !isDiffTruncated;
  const diffLanguage = detectLanguage(modifiedResponse || originalResponse);

  const requestHeaders = normalizeHeaders(log.headers);
  const responseHeaders = normalizeHeaders(log.response_headers);
  const queryParamsText = formatQueryParams(log.query_params);

  const editorOptions = {
    readOnly: true,
    wordWrap: 'on' as const,
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    scrollbar: { horizontal: 'hidden' as const }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, minHeight: 0 }}>
      {/* Pinned Tab Header */}
      <div
        style={{
          flexShrink: 0,
          padding: '10px 12px',
          borderBottom: '1px solid var(--border-color, var(--bg-card))',
          backgroundColor: 'var(--bg-primary)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              onClick={() => setActiveTab('request')}
              className={`btn ${activeTab === 'request' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '5px 12px', fontSize: '0.75rem' }}
            >
              Request
            </button>
            <button
              onClick={() => setActiveTab('response')}
              className={`btn ${activeTab === 'response' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '5px 12px', fontSize: '0.75rem' }}
            >
              Response
            </button>
            {hasDiff && (
              <button
                onClick={() => setActiveTab('diff')}
                className={`btn ${activeTab === 'diff' ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '5px 12px', fontSize: '0.75rem' }}
              >
                {isModifiedUnchanged ? 'Diff View (Unchanged)' : 'Diff View'}
              </button>
            )}
          </div>

          {(log.rule_id || log.rule_name) ? (
            <div style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Applied Rule:</span>
              {log.rule_id && onOpenRule ? (
                <button
                  type="button"
                  onClick={() => onOpenRule(log.rule_id)}
                  style={{
                    background: 'rgba(59, 130, 246, 0.14)',
                    border: '1px solid rgba(59, 130, 246, 0.4)',
                    borderRadius: '4px',
                    padding: '2px 8px',
                    color: '#93c5fd',
                    cursor: 'pointer',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    textDecoration: 'underline'
                  }}
                  title="Open this rule in the Context Panel"
                >
                  {log.rule_name || `Rule #${log.rule_id}`} →
                </button>
              ) : (
                <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                  {log.rule_name || `Rule #${log.rule_id}`}
                </span>
              )}
            </div>
          ) : onCreateRuleFromLog ? (
            <button
              type="button"
              onClick={() => onCreateRuleFromLog(activeLog)}
              className="btn btn-primary"
              style={{ padding: '4px 10px', fontSize: '0.74rem' }}
              title="Create a new rule prefilled from this request and response"
            >
              + Create Rule
            </button>
          ) : null}
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '12px'
        }}
      >
        {activeTab === 'request' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
            <div className="card" style={{ padding: '12px', borderRadius: '8px', minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'baseline' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    Method
                  </label>
                  <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>{log.method}</span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    URL
                  </label>
                  <div style={{ fontSize: '0.85rem', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                    {log.url}
                  </div>
                </div>
              </div>
            </div>

            {queryParamsText && (
              <div className="card" style={{ padding: '12px', borderRadius: '8px', minWidth: 0 }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '6px' }}>
                  Query Params
                </label>
                <pre style={{ margin: 0, fontSize: '0.75rem', fontFamily: 'monospace', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {queryParamsText}
                </pre>
              </div>
            )}

            {requestHeaders.length > 0 && (
              <div className="card" style={{ padding: '12px', borderRadius: '8px', minWidth: 0 }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '6px' }}>
                  Headers
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.75rem', fontFamily: 'monospace' }}>
                  {requestHeaders.map(([name, value], idx) => (
                    <div key={`${name}-${idx}`} style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                      <span style={{ color: '#93c5fd', fontWeight: 600 }}>{name}:</span>{' '}
                      <span style={{ color: 'var(--text-primary)' }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {log.body ? (
              <div className="card" style={{ padding: '12px', borderRadius: '8px', minWidth: 0 }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '6px' }}>
                  Request Body
                </label>
                <Editor
                  height="260px"
                  language="json"
                  theme={monacoTheme}
                  value={parseJson(log.body)}
                  options={editorOptions}
                />
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No request body available for this request.
              </div>
            )}
          </div>
        )}

        {activeTab === 'response' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
            <div className="card" style={{ padding: '12px', borderRadius: '8px', display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                  Status Code
                </label>
                <span
                  className="badge"
                  style={{
                    backgroundColor: log.response_status ? 'rgba(76, 175, 80, 0.2)' : 'rgba(107, 114, 128, 0.2)',
                    color: log.response_status ? '#4caf50' : '#9ca3af',
                    fontSize: '0.9rem',
                    padding: '4px 10px'
                  }}
                >
                  {log.response_status ?? '-'}
                </span>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                  Response Time
                </label>
                <span style={{ fontSize: '0.9rem' }}>
                  {typeof log.response_time_ms === 'number' ? `${log.response_time_ms}ms` : 'N/A'}
                </span>
              </div>
              {log.action_taken && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '4px' }}>
                    Action
                  </label>
                  <span style={{ fontSize: '0.85rem' }}>{getRuleActionBadge(log.rule_type)?.label || log.action_taken.replace(/_/g, ' ')}</span>
                </div>
              )}
            </div>

            {activeLog.response_body ? (
              <div className="card" style={{ padding: '12px', borderRadius: '8px', minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                    Response Body
                    {typeof activeLog.response_body_length === 'number' && (
                      <span style={{ marginLeft: '8px', fontWeight: 400, color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                        ({formatSizeLabel(activeLog.response_body_length)})
                      </span>
                    )}
                  </label>
                  <a
                    href={`/api/logs/detail/${activeLog.id}/download?field=response_body`}
                    download
                    className="btn btn-secondary"
                    style={{ padding: '3px 10px', fontSize: '0.72rem', textDecoration: 'none' }}
                    title="Download full response payload as a file"
                  >
                    ⬇ Download File
                  </a>
                </div>

                {isResponseTruncated && (
                  <div
                    style={{
                      marginBottom: '10px',
                      padding: '10px 12px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(245, 158, 11, 0.12)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: '#fcd34d',
                      fontSize: '0.76rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}
                  >
                    <div>
                      <strong>⚠️ Large Response Payload:</strong> This response is{' '}
                      <strong>
                        {formatSizeLabel(activeLog.response_body_length ?? activeLog.response_body.length)}
                      </strong>{' '}
                      long (showing first {activeLog.response_body.length.toLocaleString()} characters). Viewing huge
                      payloads inside the web UI is not advised — downloading the file and inspecting it externally is
                      recommended.
                    </div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={handleFetchFullResponse}
                        disabled={fetchingFull}
                        className="btn btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                      >
                        {fetchingFull ? 'Fetching...' : 'Fetch Full Response Anyway'}
                      </button>
                      {fetchError && (
                        <span style={{ color: '#fca5a5', fontSize: '0.72rem' }}>{fetchError}</span>
                      )}
                    </div>
                  </div>
                )}

                <Editor
                  height="320px"
                  language={detectLanguage(activeLog.response_body)}
                  theme={monacoTheme}
                  value={isResponseTruncated ? activeLog.response_body : parseJson(activeLog.response_body)}
                  options={editorOptions}
                />
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No response body available.
              </div>
            )}

            {responseHeaders.length > 0 && (
              <div className="card" style={{ padding: '12px', borderRadius: '8px', minWidth: 0 }}>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, marginBottom: '6px' }}>
                  Response Headers
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.75rem', fontFamily: 'monospace' }}>
                  {responseHeaders.map(([name, value], idx) => (
                    <div key={`${name}-${idx}`} style={{ overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                      <span style={{ color: '#93c5fd', fontWeight: 600 }}>{name}:</span>{' '}
                      <span style={{ color: 'var(--text-primary)' }}>{value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'diff' && hasDiff && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', height: '100%', minHeight: '360px', minWidth: 0 }}>
            {isDiffTruncated && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#fcd34d',
                  fontSize: '0.75rem',
                  flexShrink: 0,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  flexWrap: 'wrap'
                }}
              >
                <span>
                  ⚠️ Large payload diff — showing truncated previews. Downloading files is recommended.
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <a
                    href={`/api/logs/detail/${activeLog.id}/download?field=original_response_body`}
                    download
                    className="btn btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '0.7rem', textDecoration: 'none' }}
                  >
                    ⬇ Original
                  </a>
                  <a
                    href={`/api/logs/detail/${activeLog.id}/download?field=response_body`}
                    download
                    className="btn btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '0.7rem', textDecoration: 'none' }}
                  >
                    ⬇ Modified
                  </a>
                  <button
                    type="button"
                    onClick={handleFetchFullResponse}
                    disabled={fetchingFull}
                    className="btn btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '0.7rem' }}
                  >
                    {fetchingFull ? 'Fetching...' : 'Fetch Full Diff'}
                  </button>
                </div>
              </div>
            )}
            {isModifiedUnchanged && (
              <div
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#fbbf24',
                  fontSize: '0.75rem',
                  flexShrink: 0
                }}
              >
                Modified (Unchanged) — the rule matched, but the resulting response is identical to the original response.
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', padding: '0 4px', flexShrink: 0 }}>
              <span>Original Response</span>
              <span>Modified Response</span>
            </div>
            <div style={{ flex: 1, minHeight: '340px', border: '1px solid var(--border-color, var(--bg-card))', borderRadius: '6px', overflow: 'hidden' }}>
              <DiffEditor
                height="100%"
                language={diffLanguage}
                theme={monacoTheme}
                original={originalResponse}
                modified={modifiedResponse}
                options={{
                  readOnly: true,
                  renderSideBySide: true,
                  useInlineViewWhenSpaceIsLimited: false,
                  enableSplitViewResizing: true,
                  wordWrap: 'on',
                  automaticLayout: true,
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  renderIndicators: true
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
