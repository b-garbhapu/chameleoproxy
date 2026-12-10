import { useState, useEffect, useRef, useCallback } from 'react';
import Header, { type ServiceHealth } from './Header';
import ResizableGridLayout, { Group, Rule } from './ResizableGridLayout';
import { ResizeHandle } from './ResizablePanel';
import ConsoleLogPanel, { type ConsoleLogEntry } from './ConsoleLogPanel';
import type { TrafficLogEntry } from './NetworkTrafficPanel';
import { parseJsonSafe } from '../../utils/helpers';

type LogEntry = TrafficLogEntry;

const DEFAULT_LEFT_WIDTH = 280;
const DEFAULT_RIGHT_WIDTH = 320;
const DEFAULT_CONSOLE_HEIGHT = 220;
const MIN_CONSOLE_HEIGHT = 110;
const MIN_TOP_ROW_HEIGHT = 180;
const CONSOLE_SPLITTER_HEIGHT = 6;
const LOG_LIMIT = Number(import.meta.env.VITE_LOG_LIMIT || 300) || 300;

export default function Layout() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleLogEntry[]>([]);
  const [serverConnected, setServerConnected] = useState(true);
  const [webSocketConnected, setWebSocketConnected] = useState(true);
  const [serviceHealth, setServiceHealth] = useState<ServiceHealth>({
    api: true,
    proxy: true,
    db: true,
    pac: true
  });

  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [selectedRuleId, setSelectedRuleId] = useState<number | null>(null);
  const [selectedLogId, setSelectedLogId] = useState<number | null>(null);
  const [selectedLogItem, setSelectedLogItem] = useState<LogEntry | null>(null);
  const [showConsoleLogs, setShowConsoleLogs] = useState(false);
  const [showInterceptUrls, setShowInterceptUrls] = useState(false);
  const [clearedConsoleCutoff, setClearedConsoleCutoff] = useState<number>(0);
  const [deletedTrafficCutoff, setDeletedTrafficCutoff] = useState<number>(0);
  const [trafficRevision, setTrafficRevision] = useState(0);
  const [deletingTraffic, setDeletingTraffic] = useState(false);
  const [fetchingTraffic, setFetchingTraffic] = useState(false);
  const [pacVersion, setPacVersion] = useState<number>(0);
  const [isAddingGroup, setIsAddingGroup] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Group | null>(null);
  const [addingRuleGroupId, setAddingRuleGroupId] = useState<number | null>(null);
  const [editingRule, setEditingRule] = useState<Rule | null>(null);
  const [editRuleReturnTarget, setEditRuleReturnTarget] = useState<'detail' | 'group'>('group');
  const [ruleDraft, setRuleDraft] = useState<Partial<Rule> | null>(null);
  const [ruleDraftWarning, setRuleDraftWarning] = useState<string | null>(null);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('chameleoproxy_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('chameleoproxy_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Resizable dimensions
  const [leftWidth, setLeftWidth] = useState(DEFAULT_LEFT_WIDTH);
  const [rightWidth, setRightWidth] = useState(DEFAULT_RIGHT_WIDTH);
  const [consoleHeight, setConsoleHeight] = useState(DEFAULT_CONSOLE_HEIGHT);
  const [isDragging, setIsDragging] = useState(false);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const [workspaceHeight, setWorkspaceHeight] = useState(0);
  const pendingLogFetches = useRef(new Set<LogEntry[]>());
  const logFetchSequence = useRef(0);
  const consoleLogLimit = useRef<number | null>(null);

  const applyTrafficDeletion = useCallback((deleteThroughId: number) => {
    setDeletedTrafficCutoff(prev => Math.max(prev, deleteThroughId));
    setLogs(prev => prev.filter(log => log.id > deleteThroughId));
    setSelectedLogId(prev => prev !== null && prev <= deleteThroughId ? null : prev);
    setSelectedLogItem(prev => prev && prev.id <= deleteThroughId ? null : prev);
    setTrafficRevision(prev => prev + 1);
  }, []);

  const fetchGroupsAndRules = useCallback(async () => {
    try {
      const [groupsRes, rulesRes] = await Promise.all([
        fetch('/api/groups'),
        fetch('/api/rules')
      ]);
      if (groupsRes.ok) {
        const gData = await groupsRes.json();
        setGroups(gData.data || []);
      }
      if (rulesRes.ok) {
        const rData = await rulesRes.json();
        setRules(rData.data || []);
      }
      setServerConnected(groupsRes.ok || rulesRes.ok);
    } catch (err) {
      console.error('Failed to fetch groups/rules:', err);
      setServerConnected(false);
    }
  }, []);

  const fetchLogs = useCallback(async (notifyOnError = false): Promise<boolean> => {
    const receivedDuringFetch: LogEntry[] = [];
    pendingLogFetches.current.add(receivedDuringFetch);
    const sequence = ++logFetchSequence.current;
    try {
      const res = await fetch(`/api/logs/recent?limit=${LOG_LIMIT}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!Array.isArray(data.data)) throw new Error('Invalid response from server');
      if (sequence === logFetchSequence.current) {
        const byId = new Map<number, LogEntry>();
        for (const log of [...receivedDuringFetch, ...data.data]) {
          if (!byId.has(log.id)) byId.set(log.id, log);
        }
        setLogs([...byId.values()].sort((a, b) => b.id - a.id).slice(0, LOG_LIMIT));
        setTrafficRevision(prev => prev + 1);
      }
      setServerConnected(true);
      return true;
    } catch (error) {
      setServerConnected(false);
      if (notifyOnError) {
        alert(`Could not fetch traffic logs: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
      return false;
    } finally {
      pendingLogFetches.current.delete(receivedDuringFetch);
    }
  }, []);

  const checkHealth = useCallback(async (reconnectData: boolean = false) => {
    try {
      const res = await fetch('/health');
      if (res.ok) {
        const body = await res.json().catch(() => ({}));
        const services = body?.services;
        setServiceHealth({
          api: services?.api ?? true,
          proxy: services?.proxy ?? true,
          db: services?.db ?? true,
          pac: services?.pac ?? true
        });
        setServerConnected(true);
        if (reconnectData) {
          fetchGroupsAndRules();
          fetchLogs();
        }
      } else {
        setServerConnected(false);
        setServiceHealth({ api: false, proxy: false, db: false, pac: false });
      }
    } catch {
      setServerConnected(false);
      setServiceHealth({ api: false, proxy: false, db: false, pac: false });
    }
  }, [fetchGroupsAndRules, fetchLogs]);

  const [wsReconnectNonce, setWsReconnectNonce] = useState(0);
  const wasDisconnectedRef = useRef(false);

  useEffect(() => {
    fetchGroupsAndRules();
    fetchLogs();
  }, [fetchGroupsAndRules, fetchLogs]);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelayMs = 2000;

    const connect = () => {
      if (cancelled) return;
      consoleLogLimit.current = null;
      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws`);

      ws.onopen = () => {
        if (cancelled) return;
        retryDelayMs = 2000;
        setWebSocketConnected(true);
        setServerConnected(true);
        if (wasDisconnectedRef.current) {
          wasDisconnectedRef.current = false;
          fetchGroupsAndRules();
          fetchLogs();
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'init' && Array.isArray(msg.data)) {
            setLogs(msg.data.slice(0, LOG_LIMIT));
            setTrafficRevision(prev => prev + 1);
          } else if (msg.type === 'log' && msg.data) {
            for (const pending of pendingLogFetches.current) pending.push(msg.data);
            setLogs(prev => [msg.data, ...prev].slice(0, LOG_LIMIT));
          } else if (msg.type === 'traffic_clear') {
            const deleteThroughId = msg.data?.deleteThroughId;
            if (Number.isSafeInteger(deleteThroughId) && deleteThroughId >= 0) {
              applyTrafficDeletion(deleteThroughId);
            }
          } else if (msg.type === 'console_init') {
            const limit: unknown = msg.limit;
            if (!Array.isArray(msg.data) || typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit <= 0) {
              console.error('Invalid console log initialization from server');
              return;
            }
            consoleLogLimit.current = limit;
            setConsoleLogs(msg.data.slice(-limit));
          } else if (msg.type === 'console_log' && msg.data) {
            const limit = consoleLogLimit.current;
            // Entries sent before initialization are included in the initial snapshot.
            if (limit !== null) setConsoleLogs(prev => [...prev, msg.data].slice(-limit));
          } else if (msg.type === 'health' && msg.data?.services) {
            const s = msg.data.services;
            setServiceHealth({
              api: Boolean(s.api),
              proxy: Boolean(s.proxy),
              db: Boolean(s.db),
              pac: Boolean(s.pac)
            });
            setServerConnected(Boolean(s.api));
          }
        } catch {
          // Ignore malformed WS messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        wasDisconnectedRef.current = true;
        setWebSocketConnected(false);
        checkHealth();
        const delay = retryDelayMs;
        retryDelayMs = Math.min(15000, retryDelayMs * 2);
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [wsReconnectNonce, fetchGroupsAndRules, fetchLogs, applyTrafficDeletion, checkHealth]);

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;

    const updateHeight = () => {
      setWorkspaceHeight(el.getBoundingClientRect().height);
    };
    updateHeight();

    const observer = new ResizeObserver(() => updateHeight());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const maxConsoleHeight = workspaceHeight > 0
    ? Math.max(MIN_CONSOLE_HEIGHT, workspaceHeight - MIN_TOP_ROW_HEIGHT - CONSOLE_SPLITTER_HEIGHT)
    : 500;
  const effectiveConsoleHeight = Math.max(MIN_CONSOLE_HEIGHT, Math.min(maxConsoleHeight, consoleHeight));

  const handleConsoleDrag = (deltaY: number) => {
    setConsoleHeight(prev => {
      const current = Math.max(MIN_CONSOLE_HEIGHT, Math.min(maxConsoleHeight, prev));
      return Math.max(MIN_CONSOLE_HEIGHT, Math.min(maxConsoleHeight, current - deltaY));
    });
  };

  const handleResetLayout = () => {
    setLeftWidth(DEFAULT_LEFT_WIDTH);
    setRightWidth(DEFAULT_RIGHT_WIDTH);
    setConsoleHeight(DEFAULT_CONSOLE_HEIGHT);
  };

  const clearFormModes = () => {
    setIsAddingGroup(false);
    setEditingGroup(null);
    setAddingRuleGroupId(null);
    setEditingRule(null);
    setEditRuleReturnTarget('group');
    setRuleDraft(null);
    setRuleDraftWarning(null);
  };

  const handleGroupClick = (group: Group) => {
    clearFormModes();
    setSelectedGroupId(group.id);
    setSelectedRuleId(null);
    setSelectedLogId(null);
    setShowInterceptUrls(false);
  };

  const handleRuleClick = (rule: Rule) => {
    clearFormModes();
    setSelectedRuleId(rule.id ?? null);
    setSelectedGroupId(rule.group_id ?? null);
    setSelectedLogId(null);
    setShowInterceptUrls(false);
  };

  const handleLogClick = (log: LogEntry) => {
    clearFormModes();
    setSelectedLogId(log.id);
    setSelectedLogItem(log);
    setSelectedGroupId(null);
    setSelectedRuleId(null);
    setShowInterceptUrls(false);
  };

  const handleCreateRuleFromLog = (log: any) => {
    clearFormModes();
    setSelectedLogId(null);
    setSelectedRuleId(null);
    setShowInterceptUrls(false);

    const targetGroupId = selectedGroupId ?? groups[0]?.id ?? 1;
    let baseUrl = log.url || '';
    const queryParams: Array<{ key: string; operator: string; value: string }> = [];
    let ruleNameSuffix = baseUrl;

    try {
      const parsed = new URL(log.url);
      baseUrl = `${parsed.origin}${parsed.pathname}`;
      ruleNameSuffix = parsed.pathname || parsed.host;
      parsed.searchParams.forEach((value, key) => {
        queryParams.push({ key, operator: '==', value });
      });
    } catch {
      const qIdx = baseUrl.indexOf('?');
      if (qIdx !== -1) {
        baseUrl = baseUrl.slice(0, qIdx);
      }
    }

    const rawReqHeaders = parseJsonSafe<Record<string, any>>(log.headers, {});
    const ignoredReqHeaders = new Set([
      'host',
      'content-length',
      'connection',
      'accept-encoding',
      'user-agent',
      'sec-ch-ua',
      'sec-ch-ua-mobile',
      'sec-ch-ua-platform',
      'sec-fetch-site',
      'sec-fetch-mode',
      'sec-fetch-dest'
    ]);
    const headerCriteria = Object.entries(rawReqHeaders)
      .filter(([k]) => !ignoredReqHeaders.has(k.toLowerCase()))
      .map(([key, val]) => ({ key, operator: '==', value: String(val ?? '') }));

    const rawRespHeaders = parseJsonSafe<Record<string, any>>(log.response_headers, {});
    const ignoredRespHeaders = new Set([
      'content-length',
      'content-encoding',
      'transfer-encoding',
      'connection',
      'keep-alive'
    ]);
    let detectedContentType = 'application/json';
    const mockHeaders: Array<{ name: string; value: string }> = [];
    for (const [k, v] of Object.entries(rawRespHeaders)) {
      if (k.toLowerCase() === 'content-type' && typeof v === 'string') {
        if (v.includes('xml')) detectedContentType = 'application/xml';
        else if (v.includes('html')) detectedContentType = 'text/html';
        else if (v.includes('text/plain')) detectedContentType = 'text/plain';
        else if (v.includes('json')) detectedContentType = 'application/json';
      }
      if (!ignoredRespHeaders.has(k.toLowerCase())) {
        mockHeaders.push({ name: k, value: String(v ?? '') });
      }
    }

    const bodyMatchers: Array<{ type: string; expression: string; operator: string; value: string }> = [];
    if (typeof log.body === 'string' && log.body.trim().length > 0 && log.body.length <= 10000) {
      bodyMatchers.push({
        type: 'raw',
        expression: '',
        operator: 'contains',
        value: log.body.trim()
      });
    }

    const fullRespLen =
      typeof log.response_body_length === 'number'
        ? log.response_body_length
        : typeof log.response_body === 'string'
          ? log.response_body.length
          : 0;
    const isTooLarge = Boolean(log.response_body_truncated) || fullRespLen > 50000;

    let prefilledBody = '';
    let warning: string | null = null;
    if (isTooLarge) {
      warning = `Response body from the log entry was too large (${fullRespLen.toLocaleString()} chars) to prefill automatically. Please upload it as a file or enter a smaller mock response.`;
    } else if (typeof log.response_body === 'string') {
      prefilledBody = log.response_body;
    }

    setRuleDraft({
      group_id: targetGroupId,
      name: `${log.method || 'GET'} ${ruleNameSuffix}`.slice(0, 80),
      enabled: true,
      priority: 100,
      method: (log.method || 'GET').toUpperCase(),
      intercept_url: baseUrl,
      rule_type: 'mock',
      mock_response_status: log.response_status || 200,
      mock_response_body: prefilledBody,
      mock_response_headers: mockHeaders,
      response_config: { contentType: detectedContentType },
      matchers: {
        method: (log.method || 'GET').toUpperCase(),
        headers: headerCriteria,
        queryParams,
        bodyMatchers
      }
    });
    setRuleDraftWarning(warning);
    setAddingRuleGroupId(targetGroupId);
  };

  const handleClearContext = () => {
    clearFormModes();
    setSelectedGroupId(null);
    setSelectedRuleId(null);
    setSelectedLogId(null);
    setShowInterceptUrls(false);
  };

  const handleInterceptUrlsViewToggle = () => {
    setShowInterceptUrls(prev => {
      const next = !prev;
      if (next) {
        clearFormModes();
        setSelectedGroupId(null);
        setSelectedRuleId(null);
        setSelectedLogId(null);
      }
      return next;
    });
  };

  const handleAddGroupClick = () => {
    clearFormModes();
    setIsAddingGroup(true);
    setSelectedGroupId(null);
    setSelectedRuleId(null);
    setSelectedLogId(null);
    setShowInterceptUrls(false);
  };

  const handleEditGroupClick = (group: Group) => {
    clearFormModes();
    setEditingGroup(group);
    setSelectedGroupId(group.id);
    setSelectedRuleId(null);
    setSelectedLogId(null);
    setShowInterceptUrls(false);
  };

  const handleSaveGroup = async (payload: {
    id?: number;
    name: string;
    description: string;
    color: string;
    enabled: boolean;
  }) => {
    const isEdit = Boolean(payload.id);
    const url = isEdit ? `/api/groups/${payload.id}` : '/api/groups';
    const res = await fetch(url, {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: payload.name,
        description: payload.description,
        color: payload.color,
        enabled: payload.enabled
      })
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Failed to save group (${res.status})`);
    }
    const result = await res.json().catch(() => ({}));
    await fetchGroupsAndRules();
    clearFormModes();
    setSelectedGroupId(payload.id ?? result.id ?? null);
  };

  const handleAddRuleClick = (group: Group) => {
    clearFormModes();
    setAddingRuleGroupId(group.id);
    setSelectedGroupId(group.id);
    setSelectedRuleId(null);
    setSelectedLogId(null);
    setShowInterceptUrls(false);
  };

  const handleEditRuleClick = (rule: Rule, source: 'detail' | 'group' = 'group') => {
    clearFormModes();
    setEditRuleReturnTarget(source);
    setEditingRule(rule);
    setSelectedGroupId(rule.group_id ?? null);
    setSelectedRuleId(null);
    setSelectedLogId(null);
    setShowInterceptUrls(false);
  };

  const handleSaveRule = async (payload: Omit<Rule, 'group_name' | 'group_color'>) => {
    const isEdit = Boolean(payload.id);
    const returnToDetail = isEdit && editRuleReturnTarget === 'detail';
    const url = isEdit ? `/api/rules/${payload.id}` : '/api/rules';
    const res = await fetch(url, {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Failed to save rule (${res.status})`);
    }
    await fetchGroupsAndRules();
    setPacVersion(v => v + 1);
    clearFormModes();
    setSelectedRuleId(returnToDetail && payload.id ? payload.id : null);
    setSelectedGroupId(payload.group_id ?? selectedGroupId ?? null);
  };

  const handleToggleRule = async (rule: Rule) => {
    if (!rule.id) return;
    try {
      const res = await fetch(`/api/rules/${rule.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !rule.enabled })
      });
      if (res.ok) {
        setRules(prev => prev.map(r => (r.id === rule.id ? { ...r, enabled: !rule.enabled } : r)));
        setPacVersion(v => v + 1);
      }
    } catch (err) {
      console.error('Failed to toggle rule:', err);
    }
  };

  const handleDeleteRule = async (rule: Rule) => {
    if (!rule.id) return;
    try {
      const res = await fetch(`/api/rules/${rule.id}`, { method: 'DELETE' });
      if (res.ok) {
        setRules(prev => prev.filter(r => r.id !== rule.id));
        if (selectedRuleId === rule.id) {
          setSelectedRuleId(null);
        }
        setPacVersion(v => v + 1);
      }
    } catch (err) {
      console.error('Failed to delete rule:', err);
    }
  };

  const handleConsoleLogToggle = () => {
    setShowConsoleLogs(prev => !prev);
  };

  const handleToggleGroup = async (id: number, enabled: boolean) => {
    try {
      const res = await fetch(`/api/groups/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled })
      });
      if (res.ok) {
        setGroups(prev => prev.map(g => (g.id === id ? { ...g, enabled } : g)));
      }
    } catch (err) {
      console.error('Failed to toggle group:', err);
    }
  };

  const handleDeleteGroup = async (id: number) => {
    try {
      const res = await fetch(`/api/groups/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setGroups(prev => prev.filter(g => g.id !== id));
        if (selectedGroupId === id) {
          setSelectedGroupId(null);
          setSelectedRuleId(null);
        }
        fetchGroupsAndRules();
      } else {
        const errBody = await res.json().catch(() => ({}));
        alert(errBody.error || `Failed to delete group (${res.status})`);
      }
    } catch (err) {
      console.error('Failed to delete group:', err);
    }
  };

  const handleExportRules = async (groupId?: number) => {
    try {
      const url = groupId != null ? `/api/export?groupId=${groupId}` : '/api/export';
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `chameleoproxy-${groupId != null ? `group-${groupId}` : 'all'}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to export rules');
    }
  };

  const handleImportRules = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed)
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || `Import failed (${res.status})`);
      }
      await fetchGroupsAndRules();
      setPacVersion(v => v + 1);
      alert(body.message || 'Groups and rules imported successfully');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to import rules');
    }
  };

  const visibleTrafficLogs = logs.filter(l => (l.id ?? 0) > deletedTrafficCutoff);
  const visibleConsoleLogs = consoleLogs.filter(entry => entry.id > clearedConsoleCutoff);

  const handleClearConsole = () => {
    const maxId = consoleLogs.reduce((max, item) => Math.max(max, item.id ?? 0), clearedConsoleCutoff);
    setClearedConsoleCutoff(maxId);
  };

  const handleDeleteTraffic = async () => {
    if (deletingTraffic || !window.confirm('Permanently delete all stored traffic logs, including entries hidden by filters? Rules, groups, and Intercept URLs will not be deleted.')) return;
    setDeletingTraffic(true);
    try {
      const response = await fetch('/api/logs', { method: 'DELETE' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result: { deleteThroughId?: unknown } = await response.json();
      const deleteThroughId = result.deleteThroughId;
      if (typeof deleteThroughId !== 'number' || !Number.isSafeInteger(deleteThroughId) || deleteThroughId < 0) {
        throw new Error('Invalid response from server');
      }
      applyTrafficDeletion(deleteThroughId);
    } catch (error) {
      alert(`Could not confirm that traffic logs were deleted: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setDeletingTraffic(false);
    }
  };

  const handleFetchTraffic = async () => {
    if (fetchingTraffic) return;
    setFetchingTraffic(true);
    try {
      await fetchLogs(true);
    } finally {
      setFetchingTraffic(false);
    }
  };

  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backgroundColor: 'var(--bg-primary)'
      }}
    >
      <Header
        onLogoClick={handleClearContext}
        onInterceptUrlsClick={handleInterceptUrlsViewToggle}
        onResetLayout={handleResetLayout}
        onConsoleLogToggle={handleConsoleLogToggle}
        showConsoleLogs={showConsoleLogs}
        showInterceptUrls={showInterceptUrls}
        serverConnected={serverConnected}
        serviceHealth={serviceHealth}
        pacVersion={pacVersion}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {(!serverConnected || !webSocketConnected || !serviceHealth.proxy) && (
        <div
          style={{
            flexShrink: 0,
            backgroundColor: !serverConnected ? 'rgba(244, 67, 54, 0.16)' : 'rgba(245, 158, 11, 0.16)',
            borderBottom: `1px solid ${!serverConnected ? 'rgba(244, 67, 54, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`,
            color: !serverConnected ? '#fca5a5' : '#fde68a',
            padding: '6px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            fontSize: '0.8rem'
          }}
        >
          <span>
            {!serverConnected
              ? 'Backend server / database is offline. Server actions are unavailable until reconnected.'
              : !webSocketConnected
                ? 'Live traffic updates are disconnected. Use Fetch to reload recent traffic while reconnecting.'
                : 'HTTP/HTTPS MITM Proxy is offline. Traffic interception on the proxy port is unavailable.'}
          </span>
          <button
            type="button"
            onClick={() => {
              checkHealth(true);
              setWsReconnectNonce(n => n + 1);
            }}
            className="btn btn-secondary"
            style={{ padding: '3px 10px', fontSize: '0.75rem', flexShrink: 0 }}
          >
            ↻ Retry Connection
          </button>
        </div>
      )}

      {/* Workspace below header: Top 3-pane row + optional bottom full-width Console Log */}
      <div
        ref={workspaceRef}
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}
      >
        <ResizableGridLayout
          groups={groups}
          rules={rules}
          logs={visibleTrafficLogs}
          logLimit={LOG_LIMIT}
          deletedTrafficCutoff={deletedTrafficCutoff}
          trafficRevision={trafficRevision}
          deletingTraffic={deletingTraffic}
          fetchingTraffic={fetchingTraffic}
          webSocketConnected={webSocketConnected}
          selectedGroupId={selectedGroupId}
          selectedRuleId={selectedRuleId}
          selectedLogId={selectedLogId}
          selectedLogFallback={selectedLogItem}
          showInterceptUrls={showInterceptUrls}
          onGroupClick={handleGroupClick}
          onRuleClick={handleRuleClick}
          onLogClick={handleLogClick}
          onDeleteTraffic={handleDeleteTraffic}
          onFetchTraffic={handleFetchTraffic}
          onClearContext={handleClearContext}
          onToggleGroup={handleToggleGroup}
          onDeleteGroup={handleDeleteGroup}
          leftWidth={leftWidth}
          rightWidth={rightWidth}
          onLeftWidthChange={setLeftWidth}
          onRightWidthChange={setRightWidth}
          onResetLeftWidth={() => setLeftWidth(DEFAULT_LEFT_WIDTH)}
          onResetRightWidth={() => setRightWidth(DEFAULT_RIGHT_WIDTH)}
          isDragging={isDragging}
          onDragStateChange={setIsDragging}
          serverConnected={serverConnected}
          onInterceptUrlsChanged={() => setPacVersion(v => v + 1)}
          isAddingGroup={isAddingGroup}
          editingGroup={editingGroup}
          addingRuleGroupId={addingRuleGroupId}
          editingRule={editingRule}
          ruleDraft={ruleDraft}
          ruleDraftWarning={ruleDraftWarning}
          onCreateRuleFromLog={handleCreateRuleFromLog}
          onAddGroupClick={handleAddGroupClick}
          onEditGroupClick={handleEditGroupClick}
          onSaveGroup={handleSaveGroup}
          onCancelGroupForm={() => {
            setIsAddingGroup(false);
            setEditingGroup(null);
          }}
          onAddRuleClick={handleAddRuleClick}
          onEditRuleClick={handleEditRuleClick}
          onToggleRule={handleToggleRule}
          onDeleteRule={handleDeleteRule}
          onSaveRule={handleSaveRule}
          onExportRules={handleExportRules}
          onImportRules={handleImportRules}
          theme={theme}
          onCancelRuleForm={() => {
            if (editingRule?.id && editRuleReturnTarget === 'detail') {
              setSelectedRuleId(editingRule.id);
              setSelectedGroupId(editingRule.group_id ?? selectedGroupId ?? null);
            }
            setAddingRuleGroupId(null);
            setEditingRule(null);
            setEditRuleReturnTarget('group');
            setRuleDraft(null);
            setRuleDraftWarning(null);
          }}
        />

        {showConsoleLogs && (
          <>
            <ResizeHandle
              orientation="horizontal"
              ariaLabel="Resize Console Log height"
              onDragStart={() => setIsDragging(true)}
              onDrag={handleConsoleDrag}
              onDragEnd={() => setIsDragging(false)}
              onDoubleClick={() => setConsoleHeight(DEFAULT_CONSOLE_HEIGHT)}
            />

            <ConsoleLogPanel
              entries={visibleConsoleLogs}
              trafficLogs={logs}
              height={effectiveConsoleHeight}
              isDragging={isDragging}
              onClear={handleClearConsole}
              onClose={() => setShowConsoleLogs(false)}
              onInspectTrafficLog={handleLogClick}
            />
          </>
        )}
      </div>
    </div>
  );
}
