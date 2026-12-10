import React, { useEffect, useRef, useState } from 'react';
import ResizablePanel, { ResizeHandle } from './ResizablePanel';
import CollapsibleGroup from './CollapsibleGroup';
import NetworkTrafficPanel, { TrafficLogEntry } from './NetworkTrafficPanel';
import RequestResponseViewer from './RequestResponseViewer';
import { GroupForm, RuleForm } from './GroupRuleForms';
import ToggleSwitch from './ToggleSwitch';
import ChameleoLogo from './ChameleoLogo';
import { getRuleTypeColor, parseJsonSafe } from '../../utils/helpers';

export interface Group {
  id: number;
  name: string;
  description?: string;
  enabled: boolean;
  color: string;
}

export type MatcherOperator = '==' | '!=' | 'contains' | 'startsWith' | 'endsWith' | 'regex' | 'exists';

export interface RuleMatchers {
  method?: string;
  headers?: Array<{ key: string; operator: MatcherOperator | string; value: string }>;
  queryParams?: Array<{ key: string; operator: MatcherOperator | string; value: string }>;
  queryStrings?: Array<{ operator: MatcherOperator | string; value: string }>;
  bodyMatchers?: Array<{ type?: string; path?: string; expression?: string; operator: MatcherOperator | string; value: string }>;
  graphql?: {
    operationType?: 'ANY' | 'query' | 'mutation' | 'subscription';
    operationName?: { operator: string; value: string };
    query?: { operator: string; value: string };
    variables?: Array<{ path: string; operator: string; value: string }>;
  };
  responseStatus?: {
    operator: '==' | '!=' | '>=' | '<=' | 'range' | 'in' | string;
    value: string;
  };
  responseHeaders?: Array<{ key: string; operator: MatcherOperator | string; value: string }>;
  responseBodyMatchers?: Array<{
    target?: 'body' | 'body.json' | 'body.xml' | string;
    path?: string;
    operator: MatcherOperator | string;
    value: string;
  }>;
}

export interface Rule {
  id?: number;
  group_id?: number;
  group_name?: string;
  group_color?: string;
  name: string;
  enabled: boolean;
  method?: string;
  intercept_url: string;
  matchers?: RuleMatchers | string;
  rule_type: 'mock' | 'modify' | 'delay' | 'variable_delay' | 'timeout' | 'redirect';
  priority?: number;
  delay_ms?: number;
  mock_response_status?: number;
  mock_response_body?: string;
  mock_response_headers?: any;
  response_config?: any;
}

interface ResizableGridLayoutProps {
  groups: Group[];
  rules: Rule[];
  logs: TrafficLogEntry[];
  logLimit: number;
  deletedTrafficCutoff: number;
  trafficRevision: number;
  deletingTraffic: boolean;
  fetchingTraffic: boolean;
  webSocketConnected: boolean;
  selectedGroupId: number | null;
  selectedRuleId: number | null;
  selectedLogId: number | null;
  selectedLogFallback?: TrafficLogEntry | null;
  showInterceptUrls: boolean;
  onGroupClick: (group: Group) => void;
  onRuleClick: (rule: Rule) => void;
  onLogClick: (log: TrafficLogEntry) => void;
  onDeleteTraffic?: () => void;
  onFetchTraffic: () => void;
  onClearContext: () => void;
  onToggleGroup: (id: number, enabled: boolean) => void;
  onDeleteGroup: (id: number) => void;
  leftWidth: number;
  rightWidth: number;
  onLeftWidthChange: (nextWidth: number) => void;
  onRightWidthChange: (nextWidth: number) => void;
  onResetLeftWidth: () => void;
  onResetRightWidth: () => void;
  isDragging?: boolean;
  onDragStateChange?: (dragging: boolean) => void;
  serverConnected?: boolean;
  onInterceptUrlsChanged?: () => void;
  isAddingGroup?: boolean;
  editingGroup?: Group | null;
  addingRuleGroupId?: number | null;
  editingRule?: Rule | null;
  ruleDraft?: Partial<Rule> | null;
  ruleDraftWarning?: string | null;
  onCreateRuleFromLog?: (log: any) => void;
  onAddGroupClick?: () => void;
  onEditGroupClick?: (group: Group) => void;
  onSaveGroup?: (payload: { id?: number; name: string; description: string; color: string; enabled: boolean }) => Promise<void>;
  onCancelGroupForm?: () => void;
  onAddRuleClick?: (group: Group) => void;
  onEditRuleClick?: (rule: Rule, source?: 'detail' | 'group') => void;
  onToggleRule?: (rule: Rule) => void;
  onDeleteRule?: (rule: Rule) => void;
  onSaveRule?: (payload: Omit<Rule, 'group_name' | 'group_color'>) => Promise<void>;
  onCancelRuleForm?: () => void;
  onExportRules?: (groupId?: number) => void;
  onImportRules?: (file: File) => void;
  theme?: 'dark' | 'light';
}

const MIN_LEFT_WIDTH = 180;
const MIN_RIGHT_WIDTH = 220;
const MIN_CENTER_WIDTH = 260;
const SPLITTERS_TOTAL_WIDTH = 12; // 2 splitters * 6px

export default function ResizableGridLayout({
  groups,
  rules,
  logs,
  logLimit,
  deletedTrafficCutoff,
  trafficRevision,
  deletingTraffic,
  fetchingTraffic,
  webSocketConnected,
  selectedGroupId,
  selectedRuleId,
  selectedLogId,
  selectedLogFallback,
  showInterceptUrls,
  onGroupClick,
  onRuleClick,
  onLogClick,
  onDeleteTraffic,
  onFetchTraffic,
  onClearContext,
  onToggleGroup,
  onDeleteGroup,
  leftWidth,
  rightWidth,
  onLeftWidthChange,
  onRightWidthChange,
  onResetLeftWidth,
  onResetRightWidth,
  isDragging = false,
  onDragStateChange,
  serverConnected = true,
  onInterceptUrlsChanged,
  isAddingGroup = false,
  editingGroup = null,
  addingRuleGroupId = null,
  editingRule = null,
  ruleDraft = null,
  ruleDraftWarning = null,
  onCreateRuleFromLog,
  onAddGroupClick,
  onEditGroupClick,
  onSaveGroup,
  onCancelGroupForm,
  onAddRuleClick,
  onEditRuleClick,
  onToggleRule,
  onDeleteRule,
  onSaveRule,
  onCancelRuleForm,
  onExportRules,
  onImportRules,
  theme = 'dark'
}: ResizableGridLayoutProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [localDragging, setLocalDragging] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      setContainerWidth(el.getBoundingClientRect().width);
    };
    updateWidth();

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Clamp side widths so the center panel always retains MIN_CENTER_WIDTH
  let effectiveLeftWidth = leftWidth;
  let effectiveRightWidth = rightWidth;

  if (containerWidth > 0) {
    const availableForSides = Math.max(
      MIN_LEFT_WIDTH + MIN_RIGHT_WIDTH,
      containerWidth - SPLITTERS_TOTAL_WIDTH - MIN_CENTER_WIDTH
    );
    if (effectiveLeftWidth + effectiveRightWidth > availableForSides) {
      const ratio = availableForSides / (effectiveLeftWidth + effectiveRightWidth);
      effectiveLeftWidth = Math.max(MIN_LEFT_WIDTH, Math.floor(effectiveLeftWidth * ratio));
      effectiveRightWidth = Math.max(MIN_RIGHT_WIDTH, availableForSides - effectiveLeftWidth);
    }
  }

  const handleLeftSplitterDrag = (delta: number) => {
    const maxLeft = containerWidth > 0
      ? Math.max(MIN_LEFT_WIDTH, containerWidth - SPLITTERS_TOTAL_WIDTH - effectiveRightWidth - MIN_CENTER_WIDTH)
      : 600;
    const next = Math.max(MIN_LEFT_WIDTH, Math.min(maxLeft, effectiveLeftWidth + delta));
    onLeftWidthChange(next);
  };

  const handleRightSplitterDrag = (delta: number) => {
    const maxRight = containerWidth > 0
      ? Math.max(MIN_RIGHT_WIDTH, containerWidth - SPLITTERS_TOTAL_WIDTH - effectiveLeftWidth - MIN_CENTER_WIDTH)
      : 650;
    const next = Math.max(MIN_RIGHT_WIDTH, Math.min(maxRight, effectiveRightWidth - delta));
    onRightWidthChange(next);
  };

  const setDraggingState = (dragging: boolean) => {
    setLocalDragging(dragging);
    onDragStateChange?.(dragging);
  };

  const selectedGroup = selectedGroupId != null ? groups.find(g => g.id === selectedGroupId) : undefined;
  const selectedRule = selectedRuleId != null ? rules.find(r => r.id === selectedRuleId) : undefined;
  const selectedLog =
    selectedLogId != null
      ? logs.find(l => l.id === selectedLogId) ??
        (selectedLogFallback && selectedLogFallback.id === selectedLogId ? selectedLogFallback : undefined)
      : undefined;
  const addingRuleGroup = addingRuleGroupId != null ? groups.find(g => g.id === addingRuleGroupId) : undefined;
  const editingRuleGroup = editingRule?.group_id != null ? groups.find(g => g.id === editingRule.group_id) : undefined;

  let contextTitle = 'Context Panel';
  if (showInterceptUrls) {
    contextTitle = 'Context Panel · Intercept URLs';
  } else if (isAddingGroup) {
    contextTitle = 'Context Panel · New Group';
  } else if (editingGroup) {
    contextTitle = `Context Panel · Edit Group: ${editingGroup.name}`;
  } else if (addingRuleGroupId != null) {
    contextTitle = `Context Panel · Add Rule${addingRuleGroup ? ` (${addingRuleGroup.name})` : ''}`;
  } else if (editingRule) {
    contextTitle = `Context Panel · Edit Rule: ${editingRule.name || 'Untitled'}`;
  } else if (selectedLog) {
    contextTitle = `Context Panel · ${selectedLog.method} Request`;
  } else if (selectedRule) {
    contextTitle = `Context Panel · Rule: ${selectedRule.name || 'Untitled'}`;
  } else if (selectedGroup) {
    contextTitle = `Context Panel · Group: ${selectedGroup.name}`;
  }

  const hasActiveContext = Boolean(
    showInterceptUrls ||
      isAddingGroup ||
      editingGroup ||
      addingRuleGroupId != null ||
      editingRule ||
      selectedLog ||
      selectedRule ||
      selectedGroup
  );
  const shieldPointerEvents = isDragging || localDragging;

  return (
    <div
      ref={containerRef}
      style={{
        display: 'flex',
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        width: '100%',
        overflow: 'hidden',
        position: 'relative'
      }}
    >
      {/* Left Pane - Groups & Rules */}
      <ResizablePanel
        title="Groups & Rules"
        style={{
          width: `${effectiveLeftWidth}px`,
          flexShrink: 0,
          pointerEvents: shieldPointerEvents ? 'none' : 'auto'
        }}
        headerRight={
          <>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportRules?.(file);
                }
                e.target.value = '';
              }}
            />
            <span
              className="badge"
              style={{
                backgroundColor: 'rgba(59, 130, 246, 0.15)',
                color: '#93c5fd',
                fontSize: '0.7rem'
              }}
            >
              {groups.length}G · {rules.length}R
            </span>
            <button
              type="button"
              disabled={!serverConnected}
              onClick={() => onExportRules?.()}
              className="btn btn-secondary"
              style={{
                padding: '2px 7px',
                fontSize: '0.75rem',
                lineHeight: 1.2,
                opacity: serverConnected ? 1 : 0.45,
                cursor: serverConnected ? 'pointer' : 'not-allowed'
              }}
              title={serverConnected ? 'Export all groups & rules to JSON' : 'Backend server is offline'}
            >
              ⬇
            </button>
            <button
              type="button"
              disabled={!serverConnected}
              onClick={() => importInputRef.current?.click()}
              className="btn btn-secondary"
              style={{
                padding: '2px 7px',
                fontSize: '0.75rem',
                lineHeight: 1.2,
                opacity: serverConnected ? 1 : 0.45,
                cursor: serverConnected ? 'pointer' : 'not-allowed'
              }}
              title={serverConnected ? 'Import groups & rules from JSON' : 'Backend server is offline'}
            >
              ⬆
            </button>
            <button
              type="button"
              disabled={!serverConnected}
              onClick={onAddGroupClick}
              className="btn btn-primary"
              style={{
                padding: '2px 8px',
                fontSize: '0.8rem',
                fontWeight: 700,
                lineHeight: 1.2,
                opacity: serverConnected ? 1 : 0.45,
                cursor: serverConnected ? 'pointer' : 'not-allowed'
              }}
              title={serverConnected ? 'Add new group' : 'Backend server is offline'}
            >
              +
            </button>
          </>
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
          {groups.length === 0 ? (
            <p style={{ textAlign: 'center', padding: '16px 8px', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              No groups found. Create one via the API to organize your mock & modify rules.
            </p>
          ) : (
            groups.map(group => {
              const groupRules = rules.filter(r => r.group_id === group.id);
              return (
                <CollapsibleGroup
                  key={group.id}
                  group={group}
                  onSelectGroup={onGroupClick}
                  onAddRuleToGroup={onAddRuleClick}
                  onEditGroup={(g) => onEditGroupClick?.(g)}
                  onDeleteGroup={onDeleteGroup}
                  onToggleGroup={onToggleGroup}
                  rules={groupRules}
                  onRuleClick={onRuleClick}
                  onToggleRule={onToggleRule}
                  selectedGroupId={selectedGroupId}
                  selectedRuleId={selectedRuleId}
                  disabled={!serverConnected}
                />
              );
            })
          )}
        </div>
      </ResizablePanel>

      {/* Splitter 1: Groups & Rules <-> Context Panel */}
      <ResizeHandle
        orientation="vertical"
        ariaLabel="Resize Groups & Rules and Context Panel"
        onDragStart={() => setDraggingState(true)}
        onDrag={handleLeftSplitterDrag}
        onDragEnd={() => setDraggingState(false)}
        onDoubleClick={onResetLeftWidth}
      />

      {/* Center Pane - Context Panel */}
      <ResizablePanel
        title={contextTitle}
        style={{
          flex: 1,
          minWidth: `${MIN_CENTER_WIDTH}px`,
          pointerEvents: shieldPointerEvents ? 'none' : 'auto'
        }}
        headerRight={
          hasActiveContext ? (
            <button
              type="button"
              onClick={onClearContext}
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              title="Return to overview"
            >
              ✕ Close
            </button>
          ) : undefined
        }
        contentStyle={
          selectedLog && !showInterceptUrls
            ? { padding: 0, overflowY: 'hidden', overflowX: 'hidden', display: 'flex', flexDirection: 'column' }
            : { padding: '12px', overflowY: 'auto', overflowX: 'hidden', display: 'block' }
        }
      >
        {showInterceptUrls ? (
          <InterceptUrlsView serverConnected={serverConnected} onChanged={onInterceptUrlsChanged} />
        ) : isAddingGroup || editingGroup ? (
          <GroupForm
            key={editingGroup?.id ?? 'new-group'}
            initialGroup={editingGroup}
            serverConnected={serverConnected}
            onSave={async (payload) => {
              await onSaveGroup?.(payload);
            }}
            onCancel={() => onCancelGroupForm?.()}
          />
        ) : addingRuleGroupId != null || editingRule ? (
          <RuleForm
            key={editingRule?.id ?? `new-rule-${addingRuleGroupId}-${ruleDraft?.name || 'blank'}`}
            groupId={editingRule?.group_id ?? addingRuleGroupId!}
            groupName={(editingRule ? editingRuleGroup?.name : addingRuleGroup?.name) || undefined}
            initialRule={editingRule || ruleDraft}
            prefillWarning={!editingRule ? ruleDraftWarning : null}
            serverConnected={serverConnected}
            onSave={async (payload) => {
              await onSaveRule?.(payload);
            }}
            onCancel={() => onCancelRuleForm?.()}
          />
        ) : selectedLog ? (
          <RequestResponseViewer
            log={selectedLog}
            theme={theme}
            onOpenRule={(ruleId) => {
              const found = rules.find(r => r.id === ruleId);
              if (found) {
                onRuleClick(found);
              }
            }}
            onCreateRuleFromLog={onCreateRuleFromLog}
          />
        ) : selectedRule ? (
          <RuleDetailView
            rule={selectedRule}
            groupEnabled={groups.find(g => g.id === selectedRule.group_id)?.enabled ?? true}
            serverConnected={serverConnected}
            onToggleRule={() => onToggleRule?.(selectedRule)}
            onEdit={() => onEditRuleClick?.(selectedRule, 'detail')}
            onBackToGroup={
              selectedRule.group_id != null
                ? () => {
                    const g = groups.find(item => item.id === selectedRule.group_id);
                    if (g) onGroupClick(g);
                  }
                : undefined
            }
          />
        ) : selectedGroup ? (
          <GroupRulesView
            group={selectedGroup}
            rules={rules.filter(r => r.group_id === selectedGroup.id)}
            serverConnected={serverConnected}
            onAddRule={() => onAddRuleClick?.(selectedGroup)}
            onRuleClick={onRuleClick}
            onEditRule={(r) => onEditRuleClick?.(r, 'group')}
            onToggleGroup={(enabled) => onToggleGroup(selectedGroup.id, enabled)}
            onToggleRule={(r) => onToggleRule?.(r)}
            onDeleteRule={(r) => onDeleteRule?.(r)}
            onExportGroup={() => onExportRules?.(selectedGroup.id)}
          />
        ) : (
          <WelcomeView />
        )}
      </ResizablePanel>

      {/* Splitter 2: Context Panel <-> Network Traffic */}
      <ResizeHandle
        orientation="vertical"
        ariaLabel="Resize Context Panel and Network Traffic"
        onDragStart={() => setDraggingState(true)}
        onDrag={handleRightSplitterDrag}
        onDragEnd={() => setDraggingState(false)}
        onDoubleClick={onResetRightWidth}
      />

      {/* Right Pane - Network Traffic */}
      <NetworkTrafficPanel
        logs={logs}
        logLimit={logLimit}
        deletedTrafficCutoff={deletedTrafficCutoff}
        trafficRevision={trafficRevision}
        deletingTraffic={deletingTraffic}
        fetchingTraffic={fetchingTraffic}
        webSocketConnected={webSocketConnected}
        onLogClick={onLogClick}
        onDeleteLogs={onDeleteTraffic}
        onFetchLogs={onFetchTraffic}
        selectedLogId={selectedLogId}
        style={{
          width: `${effectiveRightWidth}px`,
          flexShrink: 0,
          pointerEvents: shieldPointerEvents ? 'none' : 'auto'
        }}
      />
    </div>
  );
}

function GroupRulesView({
  group,
  rules,
  serverConnected,
  onAddRule,
  onRuleClick,
  onEditRule,
  onToggleGroup,
  onToggleRule,
  onDeleteRule,
  onExportGroup
}: {
  group: Group;
  rules: Rule[];
  serverConnected: boolean;
  onAddRule: () => void;
  onRuleClick: (rule: Rule) => void;
  onEditRule: (rule: Rule) => void;
  onToggleGroup: (enabled: boolean) => void;
  onToggleRule: (rule: Rule) => void;
  onDeleteRule: (rule: Rule) => void;
  onExportGroup?: () => void;
}) {
  const enabledCount = rules.filter(r => r.enabled).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
      <div
        className="card"
        style={{
          padding: '12px',
          backgroundColor: `${group.color}15`,
          border: `1px solid ${group.color}40`
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', minWidth: 0 }}>
            <h3 style={{ margin: 0, fontSize: '1rem', color: group.enabled ? group.color : 'var(--text-secondary)' }}>
              {group.name}
            </h3>
            <ToggleSwitch
              checked={group.enabled}
              onChange={onToggleGroup}
              disabled={!serverConnected}
              label={group.enabled ? 'Enabled' : 'Disabled'}
            />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              {enabledCount} / {rules.length} rules active
            </span>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            {onExportGroup && (
              <button
                type="button"
                disabled={!serverConnected}
                onClick={onExportGroup}
                className="btn btn-secondary"
                style={{
                  padding: '4px 10px',
                  fontSize: '0.75rem',
                  opacity: serverConnected ? 1 : 0.45,
                  cursor: serverConnected ? 'pointer' : 'not-allowed'
                }}
                title="Export this group and its rules to JSON"
              >
                ⬇ Export
              </button>
            )}
            <button
              type="button"
              disabled={!serverConnected}
              onClick={onAddRule}
              className="btn btn-primary"
              style={{
                padding: '4px 10px',
                fontSize: '0.75rem',
                opacity: serverConnected ? 1 : 0.45,
                cursor: serverConnected ? 'pointer' : 'not-allowed'
              }}
            >
              + Add Rule
            </button>
          </div>
        </div>
        {group.description && (
          <p style={{ marginTop: '6px', fontSize: '0.85rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
            {group.description}
          </p>
        )}
      </div>

      {rules.length === 0 ? (
        <div className="card" style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
          No rules in this group yet. Click <strong>+ Add Rule</strong> to create one.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
          {rules.map((rule, idx) => (
            <RuleListItem
              key={rule.id ?? idx}
              rule={rule}
              groupEnabled={group.enabled}
              serverConnected={serverConnected}
              onClick={() => onRuleClick(rule)}
              onEdit={() => onEditRule(rule)}
              onToggle={() => onToggleRule(rule)}
              onDelete={() => onDeleteRule(rule)}
              isSelected={false}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function RuleDetailView({
  rule,
  groupEnabled = true,
  serverConnected,
  onToggleRule,
  onEdit,
  onBackToGroup
}: {
  rule: Rule;
  groupEnabled?: boolean;
  serverConnected: boolean;
  onToggleRule?: () => void;
  onEdit?: () => void;
  onBackToGroup?: () => void;
}) {
  const typeColor = getRuleTypeColor(rule.rule_type);
  const matchers = parseJsonSafe<RuleMatchers>(rule.matchers, {});
  const responseConfig = parseJsonSafe<Record<string, any>>(rule.response_config, {});
  const graphql = matchers.graphql;

  const mockHeaders = parseJsonSafe<Array<{ name: string; value: string }>>(
    rule.mock_response_headers,
    []
  );
  const delayMs = rule.delay_ms ?? responseConfig.delayMs ?? 0;

  const modifications: Array<{ path: string; operation: string; value?: string }> = Array.isArray(
    responseConfig.modifications
  )
    ? responseConfig.modifications
    : [];
  const textReplacements: Array<{ find: string; replaceWith: string }> = Array.isArray(
    responseConfig.textReplacements
  )
    ? responseConfig.textReplacements
    : [];
  const headerModifications: Array<{ name: string; operation?: string; value?: string }> = Array.isArray(
    responseConfig.headerModifications
  )
    ? responseConfig.headerModifications
    : [];

  const headerCriteria = Array.isArray(matchers.headers) ? matchers.headers : [];
  const queryParamCriteria = Array.isArray(matchers.queryParams) ? matchers.queryParams : [];
  const queryStringCriteria = Array.isArray(matchers.queryStrings) ? matchers.queryStrings : [];
  const bodyCriteria = Array.isArray(matchers.bodyMatchers) ? matchers.bodyMatchers : [];
  const responseStatusCriteria = matchers.responseStatus?.value ? matchers.responseStatus : null;
  const responseHeaderCriteria = Array.isArray(matchers.responseHeaders) ? matchers.responseHeaders : [];
  const responseBodyCriteria = Array.isArray(matchers.responseBodyMatchers) ? matchers.responseBodyMatchers : [];
  const hasResponseCriteria = Boolean(
    responseStatusCriteria || responseHeaderCriteria.length > 0 || responseBodyCriteria.length > 0
  );
  const hasGql = Boolean(
    graphql &&
      ((graphql.operationType && graphql.operationType !== 'ANY') ||
        graphql.operationName?.value ||
        graphql.operationName?.operator === 'exists' ||
        graphql.query?.value ||
        (Array.isArray(graphql.variables) && graphql.variables.length > 0))
  );
  const hasRequestCriteria =
    headerCriteria.length > 0 ||
    queryParamCriteria.length > 0 ||
    queryStringCriteria.length > 0 ||
    bodyCriteria.length > 0 ||
    hasGql;

  const MOCK_PREVIEW_CHARS = 500;
  const mockBody = rule.mock_response_body || '';
  const isMockBodyTruncated = mockBody.length > MOCK_PREVIEW_CHARS;
  const mockBodyPreview = isMockBodyTruncated
    ? `${mockBody.slice(0, MOCK_PREVIEW_CHARS)}...`
    : mockBody;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
      <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        {onBackToGroup ? (
          <button type="button" onClick={onBackToGroup} className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem' }}>
            ← Back to Group
          </button>
        ) : <span />}
        {onEdit && (
          <button
            type="button"
            disabled={!serverConnected}
            onClick={onEdit}
            className="btn btn-primary"
            style={{
              padding: '4px 10px',
              fontSize: '0.75rem',
              opacity: serverConnected ? 1 : 0.45,
              cursor: serverConnected ? 'pointer' : 'not-allowed'
            }}
          >
            ✏️ Edit Rule
          </button>
        )}
      </div>

      {/* General Card */}
      <div className="card" style={{ padding: '14px', minWidth: 0, opacity: !rule.enabled || !groupEnabled ? 0.65 : 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
          <h3
            style={{
              margin: 0,
              fontSize: '1rem',
              overflowWrap: 'anywhere',
              color: !rule.enabled || !groupEnabled ? 'var(--text-secondary)' : 'var(--text-primary)'
            }}
          >
            {rule.name || 'Untitled Rule'}
          </h3>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <span
              className="badge"
              style={{ backgroundColor: 'rgba(59, 130, 246, 0.18)', color: '#93c5fd' }}
            >
              {(rule.method || 'ANY').toUpperCase()}
            </span>
            <span className="badge" style={{ backgroundColor: `${typeColor}22`, color: typeColor }}>
              {rule.rule_type.toUpperCase()}
            </span>
            <ToggleSwitch
              checked={rule.enabled}
              onChange={() => onToggleRule?.()}
              disabled={!serverConnected || !onToggleRule}
              label={rule.enabled ? 'Enabled' : 'Disabled'}
            />
          </div>
        </div>

        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ overflowWrap: 'anywhere' }}>
            <strong>Intercept URL:</strong> <code>{rule.intercept_url}</code>
          </div>
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <span><strong>Priority:</strong> {rule.priority ?? 100}</span>
            {delayMs > 0 && rule.rule_type !== 'delay' && rule.rule_type !== 'timeout' && (
              <span><strong>Delay:</strong> {delayMs}ms</span>
            )}
          </div>
        </div>
      </div>

      {/* Request Matching Criteria Card */}
      <div className="card" style={{ padding: '14px', minWidth: 0 }}>
        <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem' }}>Request Matching Criteria</h4>
        {!hasRequestCriteria ? (
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Matches any <strong>{(rule.method || 'ANY').toUpperCase()}</strong> request to this URL.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.78rem' }}>
            {headerCriteria.length > 0 && (
              <div>
                <div style={{ color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '3px' }}>
                  Request Headers ({headerCriteria.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace' }}>
                  {headerCriteria.map((h, i) => (
                    <div key={i} style={{ overflowWrap: 'anywhere' }}>
                      <span style={{ color: '#93c5fd' }}>{h.key}</span> {h.operator}{' '}
                      {h.operator !== 'exists' && <span>"{h.value}"</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {queryParamCriteria.length > 0 && (
              <div>
                <div style={{ color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '3px' }}>
                  Request Query Parameters ({queryParamCriteria.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace' }}>
                  {queryParamCriteria.map((q, i) => (
                    <div key={i} style={{ overflowWrap: 'anywhere' }}>
                      <span style={{ color: '#93c5fd' }}>{q.key}</span> {q.operator}{' '}
                      {q.operator !== 'exists' && <span>"{q.value}"</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {queryStringCriteria.length > 0 && (
              <div>
                <div style={{ color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '3px' }}>
                  Request Query Strings ({queryStringCriteria.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace' }}>
                  {queryStringCriteria.map((qs, i) => (
                    <div key={i} style={{ overflowWrap: 'anywhere' }}>
                      {qs.operator} "{qs.value}"
                    </div>
                  ))}
                </div>
              </div>
            )}

            {bodyCriteria.length > 0 && (
              <div>
                <div style={{ color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '3px' }}>
                  Request Body Matchers ({bodyCriteria.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace' }}>
                  {bodyCriteria.map((b, i) => (
                    <div key={i} style={{ overflowWrap: 'anywhere' }}>
                      [{b.type || 'raw'}] {b.path || b.expression ? `${b.path || b.expression} ` : ''}
                      {b.operator} {b.operator !== 'exists' && <span>"{b.value}"</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {hasGql && graphql && (
              <div>
                <div style={{ color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '3px' }}>
                  Request GraphQL
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace' }}>
                  {graphql.operationType && graphql.operationType !== 'ANY' && (
                    <div>operationType: {graphql.operationType}</div>
                  )}
                  {(graphql.operationName?.value || graphql.operationName?.operator === 'exists') && (
                    <div>
                      operationName {graphql.operationName.operator} "{graphql.operationName.value}"
                    </div>
                  )}
                  {graphql.query?.value && (
                    <div style={{ overflowWrap: 'anywhere' }}>
                      query {graphql.query.operator} "{graphql.query.value}"
                    </div>
                  )}
                  {Array.isArray(graphql.variables) &&
                    graphql.variables.map((v, i) => (
                      <div key={i} style={{ overflowWrap: 'anywhere' }}>
                        var.{v.path} {v.operator} "{v.value}"
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Response Matching Criteria Card */}
      {hasResponseCriteria && (
        <div className="card" style={{ padding: '14px', minWidth: 0 }}>
          <h4 style={{ margin: '0 0 8px 0', fontSize: '0.85rem' }}>Response Matching Criteria (Post-Upstream)</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.78rem' }}>
            {responseStatusCriteria && (
              <div style={{ fontFamily: 'monospace' }}>
                <span style={{ color: '#93c5fd' }}>status</span> {responseStatusCriteria.operator || '=='}{' '}
                <span>"{responseStatusCriteria.value}"</span>
              </div>
            )}
            {responseHeaderCriteria.length > 0 && (
              <div>
                <div style={{ color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '3px' }}>
                  Response Headers ({responseHeaderCriteria.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace' }}>
                  {responseHeaderCriteria.map((h, i) => (
                    <div key={i} style={{ overflowWrap: 'anywhere' }}>
                      <span style={{ color: '#93c5fd' }}>{h.key}</span> {h.operator}{' '}
                      {h.operator !== 'exists' && <span>"{h.value}"</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {responseBodyCriteria.length > 0 && (
              <div>
                <div style={{ color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '3px' }}>
                  Response Body Matchers ({responseBodyCriteria.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontFamily: 'monospace' }}>
                  {responseBodyCriteria.map((b, i) => (
                    <div key={i} style={{ overflowWrap: 'anywhere' }}>
                      [{b.target || 'body'}] {b.path ? `${b.path} ` : ''}
                      {b.operator} {b.operator !== 'exists' && <span>"{b.value}"</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MOCK DETAILS */}
      {rule.rule_type === 'mock' && (
        <div className="card" style={{ padding: '14px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <h4 style={{ margin: 0, fontSize: '0.85rem' }}>
              Mock Response (Status: {rule.mock_response_status ?? 200})
            </h4>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              {responseConfig.contentType || 'application/json'}
              {mockBody ? ` · ${mockBody.length.toLocaleString()} chars` : ''}
            </div>
          </div>

          {mockHeaders.length > 0 && (
            <div style={{ fontSize: '0.76rem', fontFamily: 'monospace', display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <span style={{ color: 'var(--text-secondary)', fontFamily: 'inherit', fontWeight: 600, marginBottom: '2px' }}>
                Headers ({mockHeaders.length}):
              </span>
              {mockHeaders.map((h, i) => (
                <div key={i} style={{ overflowWrap: 'anywhere' }}>
                  <span style={{ color: '#93c5fd' }}>{h.name}:</span> {h.value}
                </div>
              ))}
            </div>
          )}

          <pre
            style={{
              margin: 0,
              padding: '10px',
              borderRadius: '6px',
              backgroundColor: 'rgba(0, 0, 0, 0.25)',
              fontSize: '0.78rem',
              fontFamily: 'monospace',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere'
            }}
          >
            {mockBodyPreview || '(empty body)'}
          </pre>
          {isMockBodyTruncated && (
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              Showing first {MOCK_PREVIEW_CHARS} of {mockBody.length.toLocaleString()} characters. Click <strong>Edit Rule</strong> to view or replace the full payload.
            </div>
          )}
        </div>
      )}

      {/* MODIFY DETAILS */}
      {rule.rule_type === 'modify' && (
        <div className="card" style={{ padding: '14px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <h4 style={{ margin: 0, fontSize: '0.85rem' }}>Modification Details</h4>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              Format: {(responseConfig.format || 'auto').toUpperCase()}
              {responseConfig.responseStatus ? ` · Override Status: ${responseConfig.responseStatus}` : ''}
            </div>
          </div>

          {modifications.length > 0 && (
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                JSONPath / XPath Modifications ({modifications.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {modifications.map((m, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '8px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(0, 0, 0, 0.22)',
                      fontSize: '0.76rem',
                      fontFamily: 'monospace',
                      overflowWrap: 'anywhere'
                    }}
                  >
                    <span style={{ color: '#c084fc', fontWeight: 600 }}>[{(m.operation || 'set').toUpperCase()}]</span>{' '}
                    <span style={{ color: '#93c5fd' }}>{m.path}</span>
                    {m.operation !== 'delete' && (
                      <>
                        {' → '}
                        <span>{m.value ?? ''}</span>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {textReplacements.length > 0 && (
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Free Text Replacements ({textReplacements.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {textReplacements.map((tr, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '8px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(0, 0, 0, 0.22)',
                      fontSize: '0.76rem',
                      fontFamily: 'monospace',
                      overflowWrap: 'anywhere'
                    }}
                  >
                    <span style={{ color: '#fca5a5' }}>{tr.find}</span>
                    {' → '}
                    <span style={{ color: '#86efac' }}>{tr.replaceWith}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {headerModifications.length > 0 && (
            <div>
              <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Response Header Modifications ({headerModifications.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {headerModifications.map((hm, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '8px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(0, 0, 0, 0.22)',
                      fontSize: '0.76rem',
                      fontFamily: 'monospace',
                      overflowWrap: 'anywhere'
                    }}
                  >
                    <span style={{ color: '#c084fc', fontWeight: 600 }}>[{(hm.operation || 'set').toUpperCase()}]</span>{' '}
                    <span style={{ color: '#93c5fd' }}>{hm.name}</span>
                    {hm.operation !== 'delete' && (
                      <>
                        {': '}
                        <span>{hm.value ?? ''}</span>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {modifications.length === 0 && textReplacements.length === 0 && headerModifications.length === 0 && !responseConfig.responseStatus && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              No response modifications, header edits, or text replacements configured.
            </div>
          )}
        </div>
      )}

      {/* DELAY DETAILS */}
      {rule.rule_type === 'delay' && (
        <div className="card" style={{ padding: '14px', minWidth: 0 }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '0.85rem' }}>Delay Configuration</h4>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Fixed Delay: <strong style={{ color: 'var(--text-primary)' }}>{delayMs}ms</strong>
          </div>
        </div>
      )}

      {/* VARIABLE DELAY DETAILS */}
      {rule.rule_type === 'variable_delay' && (
        <div className="card" style={{ padding: '14px', minWidth: 0 }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '0.85rem' }}>Variable Delay Configuration</h4>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Random Delay Range:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {responseConfig.delayMinMs ?? 0}ms – {responseConfig.delayMaxMs ?? 0}ms
            </strong>
          </div>
        </div>
      )}

      {/* TIMEOUT DETAILS */}
      {rule.rule_type === 'timeout' && (
        <div className="card" style={{ padding: '14px', minWidth: 0 }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '0.85rem' }}>Timeout Configuration</h4>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <span>
              Status: <strong style={{ color: 'var(--text-primary)' }}>{responseConfig.timeoutStatus ?? rule.mock_response_status ?? 504}</strong>
            </span>
            <span>
              After: <strong style={{ color: 'var(--text-primary)' }}>{delayMs || 5000}ms</strong>
            </span>
          </div>
        </div>
      )}

      {/* REDIRECT DETAILS */}
      {rule.rule_type === 'redirect' && (
        <div className="card" style={{ padding: '14px', minWidth: 0 }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '0.85rem' }}>Redirect Configuration</h4>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px', overflowWrap: 'anywhere' }}>
            <div>
              <strong>Status:</strong> {responseConfig.redirectStatus ?? rule.mock_response_status ?? 302}
            </div>
            <div>
              <strong>Target URL:</strong> <code>{responseConfig.redirectUrl || '-'}</code>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface RuleListItemProps {
  rule: Rule;
  groupEnabled: boolean;
  serverConnected: boolean;
  onClick: () => void;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  isSelected: boolean;
}

function RuleListItem({
  rule,
  groupEnabled,
  serverConnected,
  onClick,
  onEdit,
  onToggle,
  onDelete,
  isSelected
}: RuleListItemProps) {
  const typeColor = getRuleTypeColor(rule.rule_type);
  const isDimmed = !rule.enabled || !groupEnabled;
  const summaryText = (() => {
    const rc = parseJsonSafe<Record<string, any>>(rule.response_config, {});
    switch (rule.rule_type) {
      case 'mock':
        return `Mock HTTP ${rule.mock_response_status ?? 200}${rule.delay_ms ? ` · ${rule.delay_ms}ms delay` : ''}`;
      case 'modify': {
        const modCount = Array.isArray(rc.modifications) ? rc.modifications.length : 0;
        const trCount = Array.isArray(rc.textReplacements) ? rc.textReplacements.length : 0;
        const hmCount = Array.isArray(rc.headerModifications) ? rc.headerModifications.length : 0;
        const parts: string[] = [];
        if (modCount > 0) parts.push(`${modCount} mod${modCount === 1 ? '' : 's'}`);
        if (trCount > 0) parts.push(`${trCount} text replace`);
        if (hmCount > 0) parts.push(`${hmCount} header mod${hmCount === 1 ? '' : 's'}`);
        return `Modify${parts.length ? ` (${parts.join(', ')})` : ''}${rule.delay_ms ? ` · ${rule.delay_ms}ms delay` : ''}`;
      }
      case 'delay':
        return `Fixed Delay: ${rule.delay_ms ?? rc.delayMs ?? 0}ms`;
      case 'variable_delay':
        return `Variable Delay (${rc.delayMinMs ?? 0}–${rc.delayMaxMs ?? 0}ms)`;
      case 'timeout':
        return `Timeout (${rc.timeoutStatus ?? rule.mock_response_status ?? 504}) after ${rule.delay_ms ?? rc.delayMs ?? 5000}ms`;
      case 'redirect':
        return `Redirect (${rc.redirectStatus ?? rule.mock_response_status ?? 302})`;
      default:
        return rule.rule_type;
    }
  })();

  return (
    <div
      onClick={onClick}
      style={{
        padding: '12px',
        borderRadius: '8px',
        backgroundColor: isSelected ? `${typeColor}20` : 'rgba(255, 255, 255, 0.04)',
        border: `1px solid ${isSelected ? `${typeColor}40` : 'var(--border-color, rgba(255, 255, 255, 0.1))'}`,
        cursor: 'pointer',
        transition: 'all 0.15s',
        fontSize: '0.8rem',
        opacity: isDimmed ? 0.55 : 1,
        minWidth: 0
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap', minWidth: 0 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ overflowWrap: 'anywhere', color: isDimmed ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
              {rule.name || 'Untitled'}
            </span>
            {rule.method && (
              <span
                className="badge"
                style={{
                  backgroundColor: 'rgba(59, 130, 246, 0.18)',
                  color: '#93c5fd',
                  fontSize: '0.65rem',
                  padding: '1px 6px'
                }}
              >
                {rule.method}
              </span>
            )}
            <span
              className="badge"
              style={{
                backgroundColor: `${typeColor}22`,
                color: typeColor,
                fontSize: '0.65rem',
                padding: '1px 6px'
              }}
            >
              {rule.rule_type.toUpperCase()}
            </span>
          </div>

          <div
            style={{
              fontSize: '0.75rem',
              fontFamily: 'monospace',
              color: isDimmed ? 'var(--text-secondary)' : 'var(--text-primary)',
              marginBottom: '4px',
              overflowWrap: 'anywhere'
            }}
          >
            {rule.intercept_url}
          </div>

          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
            {summaryText} • Priority: {rule.priority ?? 100}
            {(() => {
              const matchersObj = parseJsonSafe<RuleMatchers | null>(rule.matchers, null);
              const gql = matchersObj?.graphql;
              if (!gql) return null;
              const parts: string[] = [];
              if (gql.operationType && gql.operationType !== 'ANY') parts.push(gql.operationType);
              if (gql.operationName?.value) parts.push(gql.operationName.value);
              if (Array.isArray(gql.variables) && gql.variables.length > 0) {
                parts.push(`${gql.variables.length} var${gql.variables.length === 1 ? '' : 's'}`);
              }
              return parts.length > 0 ? ` • GraphQL: ${parts.join(' ')}` : null;
            })()}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexShrink: 0 }}>
          <ToggleSwitch
            size="sm"
            checked={rule.enabled}
            onChange={() => onToggle()}
            disabled={!serverConnected}
            title={serverConnected ? (rule.enabled ? 'Disable rule' : 'Enable rule') : 'Backend server is offline'}
          />
          <button
            type="button"
            disabled={!serverConnected}
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            className="btn btn-secondary"
            style={{
              padding: '4px 8px',
              fontSize: '0.72rem',
              opacity: serverConnected ? 1 : 0.45,
              cursor: serverConnected ? 'pointer' : 'not-allowed'
            }}
            title="Edit rule"
          >
            ✏️ Edit
          </button>
          <button
            type="button"
            disabled={!serverConnected}
            onClick={(e) => {
              e.stopPropagation();
              if (confirm(`Delete rule "${rule.name || 'Untitled'}"?`)) {
                onDelete();
              }
            }}
            className="btn btn-secondary"
            style={{
              padding: '4px 8px',
              fontSize: '0.72rem',
              color: '#ef4444',
              opacity: serverConnected ? 1 : 0.45,
              cursor: serverConnected ? 'pointer' : 'not-allowed'
            }}
            title="Delete rule"
          >
            🗑️
          </button>
        </div>
      </div>
    </div>
  );
}

function WelcomeView() {
  return (
    <div
      style={{
        padding: '20px 12px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        minWidth: 0
      }}
    >
      <div
        style={{
          width: '68px',
          height: '68px',
          borderRadius: '18px',
          background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(6, 182, 212, 0.16))',
          border: '1px solid rgba(16, 185, 129, 0.35)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '14px',
          flexShrink: 0
        }}
      >
        <ChameleoLogo size={46} />
      </div>

      <h1 style={{ fontSize: '1.45rem', fontWeight: 700, marginBottom: '4px', color: 'var(--text-primary)' }}>
        ChameleoProxy
      </h1>

      <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--accent)', marginBottom: '10px', letterSpacing: '0.01em' }}>
        Your favorite API shapeshifter
      </div>

      <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '22px', maxWidth: '600px', lineHeight: 1.55 }}>
        Adaptive HTTP/HTTPS MITM proxy for mocking, mutating, delaying, and inspecting live API traffic with request and post-upstream response matching.
      </p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
          gap: '12px',
          maxWidth: '820px',
          width: '100%',
          marginBottom: '16px',
          textAlign: 'left'
        }}
      >
        <FeatureCard
          icon="⚡"
          title="PAC & MITM Interception"
          color="59, 130, 246"
          description="Define wildcard Intercept URLs and launch a pre-configured Chrome session via Launch Proxy Browser."
        />
        <FeatureCard
          icon="📝"
          title="Mock, Delay & Redirect"
          color="16, 185, 129"
          description="Return custom JSON/XML/HTML/text payloads with dynamic tokens, fixed or jittered delays, timeouts, and redirects."
        />
        <FeatureCard
          icon="✏️"
          title="Modify & Conditional Rules"
          color="245, 158, 11"
          description="Patch upstream responses with JSONPath, XPath, or text replacements—or trigger rules based on response status, headers, or body."
        />
        <FeatureCard
          icon="🔍"
          title="Traffic & Live Console"
          color="99, 102, 241"
          description="Inspect headers, bodies, and diffs in Network Traffic, or stream real-time proxy & server logs grouped by request."
        />
      </div>

      <div
        style={{
          padding: '16px 18px',
          borderRadius: '10px',
          backgroundColor: 'rgba(107, 114, 128, 0.08)',
          border: '1px solid rgba(107, 114, 128, 0.22)',
          maxWidth: '820px',
          width: '100%',
          textAlign: 'left'
        }}
      >
        <h2 style={{ margin: '0 0 10px 0', fontSize: '0.95rem', color: 'var(--text-primary)' }}>Quick Start</h2>
        <ol style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', paddingLeft: '18px', margin: 0, lineHeight: 1.8 }}>
          <li>Open <strong>📡 Intercept URLs</strong> in the header to add wildcard domains/URLs to route through the proxy.</li>
          <li>Click <strong>Launch Proxy Browser</strong> in the center header to launch an isolated Chrome session wired to ChameleoProxy.</li>
          <li>Create rules under <strong>Groups &amp; Rules</strong>, or click <strong>+ Create Rule</strong> from any request in <strong>Network Traffic</strong>.</li>
          <li>Toggle <strong>📜 Console Log</strong> to watch live server and proxy rule-evaluation logs grouped by request, and drag dividers to resize panes.</li>
        </ol>
      </div>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  color,
  description
}: {
  icon: string;
  title: string;
  color: string;
  description: string;
}) {
  return (
    <div
      style={{
        padding: '14px',
        borderRadius: '10px',
        backgroundColor: `rgba(${color}, 0.08)`,
        border: `1px solid rgba(${color}, 0.25)`,
        minWidth: 0
      }}
    >
      <div style={{ fontSize: '1.4rem', marginBottom: '6px' }}>{icon}</div>
      <h3 style={{ margin: '0 0 6px 0', fontSize: '0.95rem', color: 'var(--text-primary)' }}>{title}</h3>
      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
        {description}
      </p>
    </div>
  );
}

interface InterceptUrlItem {
  id: number;
  url_pattern: string;
  enabled: boolean;
  description?: string;
}

function InterceptUrlsView({
  serverConnected = true,
  onChanged
}: {
  serverConnected?: boolean;
  onChanged?: () => void;
}) {
  const [urls, setUrls] = useState<InterceptUrlItem[]>([]);
  const [newPattern, setNewPattern] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadUrls = async () => {
    if (!serverConnected) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/intercept-urls');
      if (!res.ok) {
        throw new Error(`Server returned ${res.status}`);
      }
      const data = await res.json();
      setUrls(data.data || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load intercept URLs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUrls();
  }, [serverConnected]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverConnected || !newPattern.trim()) return;
    setError(null);
    try {
      const res = await fetch('/api/intercept-urls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url_pattern: newPattern.trim(),
          description: newDescription.trim(),
          enabled: true
        })
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Failed to save (${res.status})`);
      }
      setNewPattern('');
      setNewDescription('');
      await loadUrls();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add intercept URL');
    }
  };

  const handleToggle = async (item: InterceptUrlItem) => {
    try {
      const res = await fetch(`/api/intercept-urls/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !item.enabled })
      });
      if (!res.ok) throw new Error(`Failed to update (${res.status})`);
      await loadUrls();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle intercept URL');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/intercept-urls/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Failed to delete (${res.status})`);
      await loadUrls();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete intercept URL');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 0 }}>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
        Define wildcard URL patterns intercepted when using the generated PAC file.
      </p>

      {error && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '6px',
            backgroundColor: 'rgba(244, 67, 54, 0.15)',
            border: '1px solid rgba(244, 67, 54, 0.4)',
            color: '#fca5a5',
            fontSize: '0.8rem'
          }}
        >
          {error}
        </div>
      )}

      <form onSubmit={handleAdd} className="card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>Add Intercept URL Pattern</div>
        <input
          type="text"
          value={newPattern}
          onChange={e => setNewPattern(e.target.value)}
          placeholder="https://api.example.com/*"
          style={{
            width: '100%',
            padding: '7px 10px',
            borderRadius: '4px',
            border: '1px solid var(--border-color, var(--bg-card))',
            backgroundColor: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            fontSize: '0.82rem'
          }}
        />
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={newDescription}
            onChange={e => setNewDescription(e.target.value)}
            placeholder="Description (optional)"
            style={{
              flex: 1,
              minWidth: '140px',
              padding: '7px 10px',
              borderRadius: '4px',
              border: '1px solid var(--border-color, var(--bg-card))',
              backgroundColor: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              fontSize: '0.82rem'
            }}
          />
          <button
            type="submit"
            disabled={!serverConnected}
            className="btn btn-primary"
            style={{
              padding: '7px 14px',
              fontSize: '0.8rem',
              opacity: serverConnected ? 1 : 0.45,
              cursor: serverConnected ? 'pointer' : 'not-allowed'
            }}
          >
            + Add Pattern
          </button>
        </div>
      </form>

      <div className="card" style={{ padding: '12px', minWidth: 0 }}>
        <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '8px' }}>
          Configured Patterns ({urls.length})
        </div>
        {loading ? (
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Loading patterns...</p>
        ) : urls.length === 0 ? (
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>No intercept URL patterns configured yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {urls.map(item => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  padding: '8px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  minWidth: 0
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '0.82rem', fontFamily: 'monospace', overflowWrap: 'anywhere' }}>
                    {item.url_pattern}
                  </div>
                  {item.description && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>
                      {item.description}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                  <button
                    type="button"
                    disabled={!serverConnected}
                    onClick={() => handleToggle(item)}
                    className="btn btn-secondary"
                    style={{
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      color: item.enabled ? '#4caf50' : '#9ca3af',
                      opacity: serverConnected ? 1 : 0.45,
                      cursor: serverConnected ? 'pointer' : 'not-allowed'
                    }}
                  >
                    {item.enabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={!serverConnected}
                    onClick={() => handleDelete(item.id)}
                    className="btn btn-secondary"
                    style={{
                      padding: '3px 8px',
                      fontSize: '0.72rem',
                      color: '#ef4444',
                      opacity: serverConnected ? 1 : 0.45,
                      cursor: serverConnected ? 'pointer' : 'not-allowed'
                    }}
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ padding: '12px', backgroundColor: 'rgba(66, 153, 225, 0.08)', minWidth: 0 }}>
        <h4 style={{ margin: '0 0 6px 0', fontSize: '0.8rem', fontWeight: 600 }}>URL Pattern Examples</h4>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))',
            gap: '6px',
            fontSize: '0.78rem',
            color: 'var(--text-secondary)'
          }}
        >
          <div style={{ overflowWrap: 'anywhere' }}><code>http://*.example.com/*</code> - All subdomains</div>
          <div style={{ overflowWrap: 'anywhere' }}><code>https://api.service.io/api/*</code> - API endpoints</div>
          <div style={{ overflowWrap: 'anywhere' }}><code>*.google.com/*</code> - Wildcard domain</div>
          <div style={{ overflowWrap: 'anywhere' }}><code>http://localhost:3000/*</code> - Local server</div>
        </div>
      </div>
    </div>
  );
}
