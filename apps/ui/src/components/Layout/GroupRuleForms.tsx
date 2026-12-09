import React, { useState, useRef } from 'react';
import type { Group, Rule } from './ResizableGridLayout';
import ToggleSwitch from './ToggleSwitch';
import { parseJsonSafe } from '../../utils/helpers';

const PRESET_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];
const HTTP_METHODS = ['ANY', 'GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
const OPERATORS = ['==', '!=', 'contains', 'startsWith', 'endsWith', 'regex', 'exists'] as const;
const RULE_MODES: Array<{ value: Rule['rule_type']; label: string }> = [
  { value: 'mock', label: 'Mock' },
  { value: 'modify', label: 'Modify' },
  { value: 'delay', label: 'Delay' },
  { value: 'variable_delay', label: 'Variable Delay' },
  { value: 'timeout', label: 'Timeout' },
  { value: 'redirect', label: 'Redirect' }
];

const DATE_TOKENS = [
  '{{date.now}}',
  '{{date.iso}}',
  '{{date.timestamp}}',
  '{{date.year}}',
  '{{date.month}}',
  '{{date.day}}',
  '{{date.hour}}',
  '{{date.minute}}',
  '{{date.second}}',
  '{{date.addDays(7)}}',
  '{{uuid}}'
];

const REQUEST_TOKENS = [
  '{{request.body.json.$.id}}',
  '{{request.body.xml.//id}}',
  '{{request.headers.Authorization}}',
  '{{request.query.param}}',
  '{{request.operation.name}}',
  '{{request.operation.variables.id}}',
  '{{response.body.json.$.id}}',
  '{{response.body.xml.//title}}'
];

export interface KeyValueCriterion {
  key: string;
  operator: string;
  value: string;
}

export interface QueryStringCriterion {
  operator: string;
  value: string;
}

export interface BodyCriterion {
  target: 'body' | 'body.json' | 'body.xml' | 'graphql.operation';
  path: string;
  operator: string;
  value: string;
}

export interface ResponseBodyCriterion {
  target: 'body' | 'body.json' | 'body.xml';
  path: string;
  operator: string;
  value: string;
}

const STATUS_OPERATORS = ['==', '!=', '>=', '<=', 'range', 'in'] as const;

export interface ModificationEntry {
  path: string;
  operation: 'set' | 'replace' | 'append' | 'delete';
  value: string;
}

export interface TextReplacementEntry {
  find: string;
  replaceWith: string;
}

export interface HeaderModificationEntry {
  name: string;
  operation: 'set' | 'append' | 'delete';
  value: string;
}

export interface GraphQLVariableCriterion {
  path: string;
  operator: string;
  value: string;
}

export interface ResponseHeaderEntry {
  name: string;
  value: string;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 10px',
  borderRadius: '6px',
  border: '1px solid var(--border-color, var(--bg-card))',
  backgroundColor: 'var(--bg-secondary)',
  color: 'var(--text-primary)',
  fontSize: '0.8rem',
  minWidth: 0
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '0.75rem',
  fontWeight: 600,
  marginBottom: '4px',
  color: 'var(--text-primary)'
};

interface GroupFormProps {
  initialGroup?: Group | null;
  serverConnected: boolean;
  onSave: (payload: { id?: number; name: string; description: string; color: string; enabled: boolean }) => Promise<void>;
  onCancel: () => void;
}

export function GroupForm({ initialGroup, serverConnected, onSave, onCancel }: GroupFormProps) {
  const [name, setName] = useState(initialGroup?.name || '');
  const [description, setDescription] = useState(initialGroup?.description || '');
  const [color, setColor] = useState(initialGroup?.color || '#3b82f6');
  const [enabled, setEnabled] = useState(initialGroup?.enabled ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Group name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: initialGroup?.id,
        name: name.trim(),
        description: description.trim(),
        color,
        enabled
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save group');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
      {error && (
        <div
          style={{
            padding: '8px 10px',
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

      <div>
        <label style={labelStyle}>Group Name *</label>
        <input
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g., Auth Mocks"
          style={inputStyle}
          disabled={!serverConnected || saving}
        />
      </div>

      <div>
        <label style={labelStyle}>Description</label>
        <textarea
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="Optional description of what rules in this group cover"
          rows={3}
          style={{ ...inputStyle, resize: 'vertical' }}
          disabled={!serverConnected || saving}
        />
      </div>

      <div>
        <label style={labelStyle}>Color</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {PRESET_COLORS.map(swatch => (
            <button
              key={swatch}
              type="button"
              onClick={() => setColor(swatch)}
              aria-label={`Select color ${swatch}`}
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: swatch,
                border: color === swatch ? '2px solid #fff' : '2px solid transparent',
                cursor: 'pointer'
              }}
            />
          ))}
          <input
            type="color"
            value={color}
            onChange={e => setColor(e.target.value)}
            style={{ width: '32px', height: '26px', padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}
          />
        </div>
      </div>

      <ToggleSwitch
        checked={enabled}
        onChange={setEnabled}
        disabled={!serverConnected || saving}
        label={enabled ? 'Group Enabled' : 'Group Disabled'}
      />

      <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
        <button
          type="submit"
          disabled={!serverConnected || saving}
          className="btn btn-primary"
          style={{ flex: 1, opacity: !serverConnected || saving ? 0.5 : 1 }}
        >
          {saving ? 'Saving...' : initialGroup?.id ? 'Save Group' : 'Create Group'}
        </button>
        <button type="button" onClick={onCancel} className="btn btn-secondary" style={{ flex: 1 }}>
          Cancel
        </button>
      </div>
    </form>
  );
}

interface RuleFormProps {
  groupId: number;
  groupName?: string;
  initialRule?: Partial<Rule> | null;
  prefillWarning?: string | null;
  serverConnected: boolean;
  onSave: (payload: Omit<Rule, 'group_name' | 'group_color'>) => Promise<void>;
  onCancel: () => void;
}

export function RuleForm({
  groupId,
  groupName,
  initialRule,
  prefillWarning,
  serverConnected,
  onSave,
  onCancel
}: RuleFormProps) {
  const parsedMatchers = parseJsonSafe<any>(initialRule?.matchers, {});
  const parsedResponseConfig = parseJsonSafe<any>(initialRule?.response_config, {});
  const parsedGraphqlConfig = parsedMatchers?.graphql || {};
  const parsedMockHeaders = parseJsonSafe<ResponseHeaderEntry[]>(initialRule?.mock_response_headers, []);

  const initialModifications: ModificationEntry[] =
    Array.isArray(parsedResponseConfig?.modifications) && parsedResponseConfig.modifications.length > 0
      ? parsedResponseConfig.modifications
      : [{ path: '', operation: 'set', value: '' }];

  const [activeTab, setActiveTab] = useState<'request' | 'response'>('request');

  // General
  const [name, setName] = useState(initialRule?.name || '');
  const [method, setMethod] = useState(initialRule?.method || parsedMatchers?.method || 'ANY');
  const [interceptUrl, setInterceptUrl] = useState(initialRule?.intercept_url || '');
  const [priority, setPriority] = useState<number>(initialRule?.priority ?? 100);
  const [enabled, setEnabled] = useState<boolean>(initialRule?.enabled ?? true);

  // Request criteria
  const [headerCriteria, setHeaderCriteria] = useState<KeyValueCriterion[]>(
    Array.isArray(parsedMatchers?.headers) ? parsedMatchers.headers : []
  );
  const [queryParamCriteria, setQueryParamCriteria] = useState<KeyValueCriterion[]>(
    Array.isArray(parsedMatchers?.queryParams) ? parsedMatchers.queryParams : []
  );
  const [queryStringCriteria, setQueryStringCriteria] = useState<QueryStringCriterion[]>(
    Array.isArray(parsedMatchers?.queryStrings) ? parsedMatchers.queryStrings : []
  );
  const [bodyCriteria, setBodyCriteria] = useState<BodyCriterion[]>(
    Array.isArray(parsedMatchers?.bodyMatchers) ? parsedMatchers.bodyMatchers : []
  );

  // Response criteria (evaluated against upstream response before executing rule)
  const [responseStatusOperator, setResponseStatusOperator] = useState<string>(
    parsedMatchers?.responseStatus?.operator || '=='
  );
  const [responseStatusValue, setResponseStatusValue] = useState<string>(
    parsedMatchers?.responseStatus?.value || ''
  );
  const [responseHeaderCriteria, setResponseHeaderCriteria] = useState<KeyValueCriterion[]>(
    Array.isArray(parsedMatchers?.responseHeaders) ? parsedMatchers.responseHeaders : []
  );
  const [responseBodyCriteria, setResponseBodyCriteria] = useState<ResponseBodyCriterion[]>(
    Array.isArray(parsedMatchers?.responseBodyMatchers) ? parsedMatchers.responseBodyMatchers : []
  );

  // GraphQL criteria
  const [gqlOperationType, setGqlOperationType] = useState<'ANY' | 'query' | 'mutation' | 'subscription'>(
    parsedGraphqlConfig?.operationType || 'ANY'
  );
  const [gqlOpNameOperator, setGqlOpNameOperator] = useState<string>(
    parsedGraphqlConfig?.operationName?.operator || '=='
  );
  const [gqlOpNameValue, setGqlOpNameValue] = useState<string>(
    parsedGraphqlConfig?.operationName?.value || ''
  );
  const [gqlQueryOperator, setGqlQueryOperator] = useState<string>(
    parsedGraphqlConfig?.query?.operator || 'contains'
  );
  const [gqlQueryValue, setGqlQueryValue] = useState<string>(
    parsedGraphqlConfig?.query?.value || ''
  );
  const [gqlVariables, setGqlVariables] = useState<GraphQLVariableCriterion[]>(
    Array.isArray(parsedGraphqlConfig?.variables) ? parsedGraphqlConfig.variables : []
  );

  // Response config
  const [ruleType, setRuleType] = useState<Rule['rule_type']>(initialRule?.rule_type || 'mock');
  const [delayMs, setDelayMs] = useState<number>(initialRule?.delay_ms ?? parsedResponseConfig?.delayMs ?? 0);
  const [delayMinMs, setDelayMinMs] = useState<number>(parsedResponseConfig?.delayMinMs ?? 200);
  const [delayMaxMs, setDelayMaxMs] = useState<number>(parsedResponseConfig?.delayMaxMs ?? 2000);

  // Mock
  const [mockStatus, setMockStatus] = useState<number>(initialRule?.mock_response_status ?? 200);
  const [mockContentType, setMockContentType] = useState<string>(
    parsedResponseConfig?.contentType || 'application/json'
  );
  const [mockBody, setMockBody] = useState<string>(
    initialRule?.mock_response_body ?? '{\n  "ok": true,\n  "timestamp": "{{date.now}}"\n}'
  );
  const [mockHeaders, setMockHeaders] = useState<ResponseHeaderEntry[]>(parsedMockHeaders);

  // Modify
  const [modifyStatus, setModifyStatus] = useState<string>(
    parsedResponseConfig?.responseStatus ? String(parsedResponseConfig.responseStatus) : ''
  );
  const [modifyFormat, setModifyFormat] = useState<'json' | 'xml' | 'text'>(parsedResponseConfig?.format || 'json');
  const [modifications, setModifications] = useState<ModificationEntry[]>(initialModifications);
  const [textReplacements, setTextReplacements] = useState<TextReplacementEntry[]>(
    Array.isArray(parsedResponseConfig?.textReplacements) ? parsedResponseConfig.textReplacements : []
  );
  const [headerModifications, setHeaderModifications] = useState<HeaderModificationEntry[]>(
    Array.isArray(parsedResponseConfig?.headerModifications) ? parsedResponseConfig.headerModifications : []
  );

  // Redirect
  const [redirectUrl, setRedirectUrl] = useState<string>(parsedResponseConfig?.redirectUrl || '');
  const [redirectStatus, setRedirectStatus] = useState<number>(parsedResponseConfig?.redirectStatus ?? 302);

  // Timeout
  const [timeoutStatus, setTimeoutStatus] = useState<number>(parsedResponseConfig?.timeoutStatus ?? 504);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [bodyValidation, setBodyValidation] = useState<{ ok: boolean; message: string } | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [showFullLargeBody, setShowFullLargeBody] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const formatXml = (xmlStr: string): string => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error(parseErr.textContent?.trim() || 'Invalid XML');
    }

    const formatted: string[] = [];
    const reg = /(>)(<)(\/*)/g;
    const normalized = xmlStr.trim().replace(reg, '$1\n$2$3');
    let pad = 0;

    for (const node of normalized.split('\n')) {
      let indent = 0;
      if (/.+<\/\w[^>]*>$/.test(node)) {
        indent = 0;
      } else if (/^<\/\w/.test(node)) {
        if (pad > 0) pad -= 1;
      } else if (/^<\w([^>]*[^/])?>.*$/.test(node)) {
        indent = 1;
      }
      formatted.push(`${'  '.repeat(pad)}${node}`);
      pad += indent;
    }
    return formatted.join('\n');
  };

  const validatePayloadContent = (
    raw: string,
    contentTypeHint?: string
  ): { ok: boolean; detectedFormat: 'json' | 'xml' | 'html' | 'text'; message: string } => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, detectedFormat: 'text', message: 'Response body is empty.' };
    }

    const hasTokens = /\{\{[^}]+\}\}/.test(trimmed);
    const looksLikeJson =
      contentTypeHint === 'application/json' || trimmed.startsWith('{') || trimmed.startsWith('[');
    const looksLikeHtml =
      contentTypeHint === 'text/html' ||
      /^<!DOCTYPE\s+html/i.test(trimmed) ||
      /^<html[\s>]/i.test(trimmed) ||
      /<(body|head|div|span|p|h1|table|script|style)[\s>]/i.test(trimmed);
    const looksLikeXml =
      !looksLikeHtml && (contentTypeHint === 'application/xml' || trimmed.startsWith('<'));

    if (looksLikeJson) {
      try {
        JSON.parse(trimmed);
        return {
          ok: true,
          detectedFormat: 'json',
          message: hasTokens ? 'Valid JSON (with dynamic tokens) ✓' : 'Valid JSON ✓'
        };
      } catch (err) {
        if (hasTokens) {
          // Replace unquoted {{token}} with 0 to check structural JSON validity
          const tokenReplaced = trimmed.replace(/\{\{[^}]+\}\}/g, '0');
          try {
            JSON.parse(tokenReplaced);
            return {
              ok: true,
              detectedFormat: 'json',
              message: 'Valid JSON (with dynamic tokens) ✓'
            };
          } catch (innerErr) {
            return {
              ok: false,
              detectedFormat: 'json',
              message:
                innerErr instanceof Error ? `Invalid JSON: ${innerErr.message}` : 'Invalid JSON'
            };
          }
        }
        return {
          ok: false,
          detectedFormat: 'json',
          message: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON'
        };
      }
    }

    if (looksLikeHtml) {
      try {
        const doc = new DOMParser().parseFromString(trimmed, 'text/html');
        const hasElements = Boolean(doc.body && doc.body.childNodes.length > 0);
        return {
          ok: hasElements,
          detectedFormat: 'html',
          message: hasElements
            ? hasTokens
              ? 'Valid HTML (with dynamic tokens) ✓'
              : 'Valid HTML ✓'
            : 'HTML appears empty or malformed'
        };
      } catch (err) {
        return {
          ok: false,
          detectedFormat: 'html',
          message: err instanceof Error ? `Invalid HTML: ${err.message}` : 'Invalid HTML'
        };
      }
    }

    if (looksLikeXml) {
      try {
        const doc = new DOMParser().parseFromString(trimmed, 'application/xml');
        const parseErr = doc.querySelector('parsererror');
        if (parseErr) {
          return {
            ok: false,
            detectedFormat: 'xml',
            message: `Invalid XML: ${parseErr.textContent?.split('\n')[0]?.trim() || 'Syntax error'}`
          };
        }
        return {
          ok: true,
          detectedFormat: 'xml',
          message: hasTokens ? 'Valid XML (with dynamic tokens) ✓' : 'Valid XML ✓'
        };
      } catch (err) {
        return {
          ok: false,
          detectedFormat: 'xml',
          message: err instanceof Error ? `Invalid XML: ${err.message}` : 'Invalid XML'
        };
      }
    }

    return {
      ok: true,
      detectedFormat: 'text',
      message: `Valid Plain Text (${trimmed.length.toLocaleString()} chars${hasTokens ? ', with tokens' : ''}) ✓`
    };
  };

  const handleValidateBody = () => {
    const result = validatePayloadContent(mockBody, mockContentType);
    setBodyValidation({ ok: result.ok, message: result.message });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const content = await file.text();
      setMockBody(content);
      setUploadedFileName(file.name);
      setShowFullLargeBody(false);

      const ext = file.name.split('.').pop()?.toLowerCase();
      let hint: string | undefined;
      if (ext === 'json') hint = 'application/json';
      else if (ext === 'xml') hint = 'application/xml';
      else if (ext === 'html' || ext === 'htm') hint = 'text/html';
      else if (ext === 'txt' || ext === 'csv') hint = 'text/plain';

      const result = validatePayloadContent(content, hint);
      if (result.detectedFormat === 'json') setMockContentType('application/json');
      else if (result.detectedFormat === 'xml') setMockContentType('application/xml');
      else if (result.detectedFormat === 'html') setMockContentType('text/html');
      else if (hint === 'text/plain') setMockContentType('text/plain');

      const sizeLabel =
        content.length >= 1024 * 1024
          ? `${(content.length / (1024 * 1024)).toFixed(2)} MB`
          : content.length >= 1024
            ? `${(content.length / 1024).toFixed(1)} KB`
            : `${content.length} chars`;

      setBodyValidation({
        ok: result.ok,
        message: `Uploaded "${file.name}" (${sizeLabel}) — ${result.message}`
      });
    } catch (err) {
      setBodyValidation({
        ok: false,
        message: err instanceof Error ? `Failed to read file: ${err.message}` : 'Failed to read file'
      });
    }
  };

  const handleBeautifyBody = () => {
    const trimmed = mockBody.trim();
    if (!trimmed) {
      setBodyValidation({ ok: false, message: 'Response body is empty.' });
      return;
    }

    if (mockContentType === 'application/json') {
      try {
        const parsed = JSON.parse(trimmed);
        setMockBody(JSON.stringify(parsed, null, 2));
        setBodyValidation({ ok: true, message: 'Beautified & Valid JSON ✓' });
      } catch (err) {
        setBodyValidation({
          ok: false,
          message: err instanceof Error ? `Cannot beautify — Invalid JSON: ${err.message}` : 'Invalid JSON'
        });
      }
      return;
    }

    if (mockContentType === 'application/xml') {
      try {
        setMockBody(formatXml(trimmed));
        setBodyValidation({ ok: true, message: 'Beautified & Valid XML ✓' });
      } catch (err) {
        setBodyValidation({
          ok: false,
          message: err instanceof Error ? `Cannot beautify — Invalid XML: ${err.message}` : 'Invalid XML'
        });
      }
      return;
    }

    setBodyValidation({ ok: true, message: 'Beautify is available for JSON and XML formats.' });
  };

  const insertOrCopyToken = async (token: string, appendToMockBody: boolean) => {
    if (appendToMockBody && ruleType === 'mock') {
      setMockBody(prev => (prev ? `${prev}${prev.endsWith('\n') ? '' : ' '}${token}` : token));
    }
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 1200);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !interceptUrl.trim()) {
      setError('Rule name and Intercept URL are required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const cleanModifications = modifications.filter(m => m.path.trim());
      const cleanTextReplacements = textReplacements.filter(t => t.find.length > 0);
      const cleanHeaderModifications = headerModifications.filter(h => h.name.trim().length > 0);
      const responseConfig: Record<string, any> = {
        delayMs: Number(delayMs) || 0
      };

      if (ruleType === 'mock') {
        responseConfig.contentType = mockContentType;
      } else if (ruleType === 'modify') {
        responseConfig.format = modifyFormat;
        responseConfig.responseStatus = modifyStatus.trim() ? Number(modifyStatus) : undefined;
        responseConfig.modifications = cleanModifications;
        responseConfig.textReplacements = cleanTextReplacements;
        responseConfig.headerModifications = cleanHeaderModifications;
      } else if (ruleType === 'variable_delay') {
        responseConfig.delayMinMs = Number(delayMinMs) || 0;
        responseConfig.delayMaxMs = Math.max(Number(delayMinMs) || 0, Number(delayMaxMs) || 0);
      } else if (ruleType === 'redirect') {
        responseConfig.redirectUrl = redirectUrl.trim();
        responseConfig.redirectStatus = Number(redirectStatus) || 302;
      } else if (ruleType === 'timeout') {
        responseConfig.timeoutStatus = Number(timeoutStatus) || 504;
      }

      const cleanGqlVariables = gqlVariables.filter(v => v.path.trim());
      const graphqlConfig: Record<string, any> = {};
      if (gqlOperationType !== 'ANY') {
        graphqlConfig.operationType = gqlOperationType;
      }
      if (gqlOpNameValue.trim() || gqlOpNameOperator === 'exists') {
        graphqlConfig.operationName = {
          operator: gqlOpNameOperator,
          value: gqlOpNameValue.trim()
        };
      }
      if (gqlQueryValue.trim()) {
        graphqlConfig.query = {
          operator: gqlQueryOperator,
          value: gqlQueryValue.trim()
        };
      }
      if (cleanGqlVariables.length > 0) {
        graphqlConfig.variables = cleanGqlVariables;
      }

      await onSave({
        id: initialRule?.id,
        group_id: initialRule?.group_id ?? groupId,
        name: name.trim(),
        method,
        intercept_url: interceptUrl.trim(),
        rule_type: ruleType,
        priority: Number.isFinite(priority) ? priority : 100,
        enabled,
        delay_ms: Number(delayMs) || 0,
        matchers: {
          method,
          headers: headerCriteria.filter(h => h.key.trim()),
          queryParams: queryParamCriteria.filter(q => q.key.trim()),
          queryStrings: queryStringCriteria.filter(qs => qs.value.trim()),
          bodyMatchers: bodyCriteria.filter(b => b.path.trim() || b.value.trim()),
          graphql: graphqlConfig,
          ...(responseStatusValue.trim()
            ? {
                responseStatus: {
                  operator: responseStatusOperator,
                  value: responseStatusValue.trim()
                }
              }
            : {}),
          responseHeaders: responseHeaderCriteria.filter(h => h.key.trim()),
          responseBodyMatchers: responseBodyCriteria.filter(
            b => b.path.trim() || b.value.trim() || b.operator === 'exists'
          )
        },
        mock_response_status:
          ruleType === 'mock'
            ? Number(mockStatus) || 200
            : ruleType === 'redirect'
              ? Number(redirectStatus) || 302
              : ruleType === 'timeout'
                ? Number(timeoutStatus) || 504
                : ruleType === 'modify' && modifyStatus.trim()
                  ? Number(modifyStatus)
                  : undefined,
        mock_response_body: ruleType === 'mock' ? mockBody : undefined,
        mock_response_headers: ruleType === 'mock' ? mockHeaders.filter(h => h.name.trim()) : [],
        response_config: responseConfig
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save rule');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
      {/* Top Action Row: Group name on left; Enabled + Save + Cancel on right */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
          paddingBottom: '8px',
          borderBottom: '1px solid var(--border-color, var(--bg-card))'
        }}
      >
        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', minWidth: 0 }}>
          {groupName ? (
            <>
              Group: <strong style={{ color: 'var(--text-primary)' }}>{groupName}</strong>
            </>
          ) : (
            <span>Rule Configuration</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginLeft: 'auto' }}>
          <ToggleSwitch
            checked={enabled}
            onChange={setEnabled}
            disabled={!serverConnected || saving}
            label={enabled ? 'Rule Enabled' : 'Rule Disabled'}
          />
          <button
            type="submit"
            disabled={!serverConnected || saving}
            className="btn btn-primary"
            style={{
              padding: '5px 12px',
              fontSize: '0.78rem',
              opacity: !serverConnected || saving ? 0.5 : 1
            }}
          >
            {saving ? 'Saving...' : initialRule?.id ? 'Save Changes' : 'Create Rule'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="btn btn-secondary"
            style={{ padding: '5px 12px', fontSize: '0.78rem' }}
          >
            Cancel
          </button>
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: '8px 10px',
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

      {/* Top Core Fields */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ flex: 2, minWidth: '160px' }}>
          <label style={labelStyle}>Rule Name *</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="e.g., Mock User Profile"
            style={inputStyle}
            disabled={!serverConnected || saving}
          />
        </div>

        <div style={{ width: '115px' }}>
          <label style={labelStyle}>Method</label>
          <select
            value={method}
            onChange={e => setMethod(e.target.value)}
            style={inputStyle}
            disabled={!serverConnected || saving}
          >
            {HTTP_METHODS.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        <div style={{ width: '85px' }}>
          <label style={labelStyle}>Priority</label>
          <input
            type="number"
            value={priority}
            onChange={e => setPriority(parseInt(e.target.value, 10) || 0)}
            style={inputStyle}
            disabled={!serverConnected || saving}
          />
        </div>
      </div>

      <div>
        <label style={labelStyle}>Intercept URL * (supports * wildcards)</label>
        <input
          type="text"
          value={interceptUrl}
          onChange={e => setInterceptUrl(e.target.value)}
          placeholder="https://api.example.com/v1/users/*"
          style={{ ...inputStyle, fontFamily: 'monospace' }}
          disabled={!serverConnected || saving}
        />
      </div>

      {/* Request / Response Folder Tabs */}
      <div
        role="tablist"
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: '4px',
          borderBottom: '1px solid var(--border-color, var(--bg-card))',
          marginTop: '2px'
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'request'}
          onClick={() => setActiveTab('request')}
          style={{
            padding: '8px 16px',
            fontSize: '0.8rem',
            fontWeight: activeTab === 'request' ? 600 : 500,
            cursor: 'pointer',
            borderTopLeftRadius: '6px',
            borderTopRightRadius: '6px',
            border: '1px solid',
            borderColor:
              activeTab === 'request'
                ? 'var(--border-color, var(--bg-card)) var(--border-color, var(--bg-card)) transparent var(--border-color, var(--bg-card))'
                : 'transparent',
            borderBottom: activeTab === 'request' ? '2px solid var(--primary, #3b82f6)' : '1px solid transparent',
            marginBottom: '-1px',
            backgroundColor: activeTab === 'request' ? 'var(--bg-secondary)' : 'transparent',
            color: activeTab === 'request' ? 'var(--text-primary)' : 'var(--text-secondary)'
          }}
        >
          Matching Criteria
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'response'}
          onClick={() => setActiveTab('response')}
          style={{
            padding: '8px 16px',
            fontSize: '0.8rem',
            fontWeight: activeTab === 'response' ? 600 : 500,
            cursor: 'pointer',
            borderTopLeftRadius: '6px',
            borderTopRightRadius: '6px',
            border: '1px solid',
            borderColor:
              activeTab === 'response'
                ? 'var(--border-color, var(--bg-card)) var(--border-color, var(--bg-card)) transparent var(--border-color, var(--bg-card))'
                : 'transparent',
            borderBottom: activeTab === 'response' ? '2px solid var(--primary, #3b82f6)' : '1px solid transparent',
            marginBottom: '-1px',
            backgroundColor: activeTab === 'response' ? 'var(--bg-secondary)' : 'transparent',
            color: activeTab === 'response' ? 'var(--text-primary)' : 'var(--text-secondary)'
          }}
        >
          Response ({RULE_MODES.find(m => m.value === ruleType)?.label || ruleType})
        </button>
      </div>

      {/* REQUEST TAB */}
      {activeTab === 'request' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
          {/* Header Criteria */}
          <CriteriaSection
            title="Request Header Criteria"
            addLabel="+ Add Header"
            onAdd={() => setHeaderCriteria([...headerCriteria, { key: '', operator: '==', value: '' }])}
            disabled={!serverConnected || saving}
          >
            {headerCriteria.map((item, idx) => (
              <KeyValueRow
                key={idx}
                keyPlaceholder="Header name (e.g. Authorization)"
                item={item}
                disabled={!serverConnected || saving}
                onChange={(next) => {
                  const copy = [...headerCriteria];
                  copy[idx] = next;
                  setHeaderCriteria(copy);
                }}
                onRemove={() => setHeaderCriteria(headerCriteria.filter((_, i) => i !== idx))}
              />
            ))}
          </CriteriaSection>

          {/* Query Parameter Criteria */}
          <CriteriaSection
            title="Request Query Parameter Criteria"
            addLabel="+ Add Query Param"
            onAdd={() => setQueryParamCriteria([...queryParamCriteria, { key: '', operator: '==', value: '' }])}
            disabled={!serverConnected || saving}
          >
            {queryParamCriteria.map((item, idx) => (
              <KeyValueRow
                key={idx}
                keyPlaceholder="Param name (e.g. userId)"
                item={item}
                disabled={!serverConnected || saving}
                onChange={(next) => {
                  const copy = [...queryParamCriteria];
                  copy[idx] = next;
                  setQueryParamCriteria(copy);
                }}
                onRemove={() => setQueryParamCriteria(queryParamCriteria.filter((_, i) => i !== idx))}
              />
            ))}
          </CriteriaSection>

          {/* Query String Criteria */}
          <CriteriaSection
            title="Request Query String Criteria"
            addLabel="+ Add Query String"
            onAdd={() => setQueryStringCriteria([...queryStringCriteria, { operator: 'contains', value: '' }])}
            disabled={!serverConnected || saving}
          >
            {queryStringCriteria.map((item, idx) => (
              <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  value={item.operator}
                  onChange={e => {
                    const copy = [...queryStringCriteria];
                    copy[idx] = { ...copy[idx], operator: e.target.value };
                    setQueryStringCriteria(copy);
                  }}
                  style={{ ...inputStyle, width: '115px' }}
                  disabled={!serverConnected || saving}
                >
                  {OPERATORS.filter(op => op !== 'exists').map(op => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={item.value}
                  onChange={e => {
                    const copy = [...queryStringCriteria];
                    copy[idx] = { ...copy[idx], value: e.target.value };
                    setQueryStringCriteria(copy);
                  }}
                  placeholder="Query string pattern (e.g. debug=true)"
                  style={{ ...inputStyle, flex: 1, minWidth: '140px' }}
                  disabled={!serverConnected || saving}
                />
                <button
                  type="button"
                  onClick={() => setQueryStringCriteria(queryStringCriteria.filter((_, i) => i !== idx))}
                  className="btn btn-secondary"
                  style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
                >
                  ×
                </button>
              </div>
            ))}
          </CriteriaSection>

          {/* Body Criteria */}
          <CriteriaSection
            title="Request Body Criteria (Raw, JSONPath, XPath, GraphQL)"
            addLabel="+ Add Body Criterion"
            onAdd={() => setBodyCriteria([...bodyCriteria, { target: 'body.json', path: '', operator: '==', value: '' }])}
            disabled={!serverConnected || saving}
          >
            {bodyCriteria.map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  padding: '8px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.08)'
                }}
              >
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={item.target}
                    onChange={e => {
                      const copy = [...bodyCriteria];
                      copy[idx] = { ...copy[idx], target: e.target.value as BodyCriterion['target'] };
                      setBodyCriteria(copy);
                    }}
                    style={{ ...inputStyle, width: '150px' }}
                    disabled={!serverConnected || saving}
                  >
                    <option value="body">body (raw)</option>
                    <option value="body.json">body.json (JSONPath)</option>
                    <option value="body.xml">body.xml (XPath)</option>
                    <option value="graphql.operation">graphql.operation</option>
                  </select>

                  {item.target !== 'body' && (
                    <input
                      type="text"
                      value={item.path}
                      onChange={e => {
                        const copy = [...bodyCriteria];
                        copy[idx] = { ...copy[idx], path: e.target.value };
                        setBodyCriteria(copy);
                      }}
                      placeholder={
                        item.target === 'body.json'
                          ? 'JSONPath (e.g. $.user.id)'
                          : item.target === 'body.xml'
                            ? 'XPath (e.g. //user/id)'
                            : 'Operation or variables.id'
                      }
                      style={{ ...inputStyle, flex: 1, minWidth: '140px', fontFamily: 'monospace' }}
                      disabled={!serverConnected || saving}
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setBodyCriteria(bodyCriteria.filter((_, i) => i !== idx))}
                    className="btn btn-secondary"
                    style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444', marginLeft: 'auto' }}
                  >
                    ×
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={item.operator}
                    onChange={e => {
                      const copy = [...bodyCriteria];
                      copy[idx] = { ...copy[idx], operator: e.target.value };
                      setBodyCriteria(copy);
                    }}
                    style={{ ...inputStyle, width: '115px' }}
                    disabled={!serverConnected || saving}
                  >
                    {OPERATORS.map(op => (
                      <option key={op} value={op}>{op}</option>
                    ))}
                  </select>

                  {item.operator !== 'exists' && (
                    <input
                      type="text"
                      value={item.value}
                      onChange={e => {
                        const copy = [...bodyCriteria];
                        copy[idx] = { ...copy[idx], value: e.target.value };
                        setBodyCriteria(copy);
                      }}
                      placeholder="Expected value or pattern"
                      style={{ ...inputStyle, flex: 1, minWidth: '140px' }}
                      disabled={!serverConnected || saving}
                    />
                  )}
                </div>
              </div>
            ))}
          </CriteriaSection>

          {/* GraphQL Criteria */}
          <CriteriaSection
            title="Request GraphQL Criteria (Operation, Variables & Query)"
            addLabel="+ Add Variable"
            onAdd={() => setGqlVariables([...gqlVariables, { path: '', operator: '==', value: '' }])}
            disabled={!serverConnected || saving}
          >
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={gqlOperationType}
                onChange={e => setGqlOperationType(e.target.value as 'ANY' | 'query' | 'mutation' | 'subscription')}
                style={{ ...inputStyle, width: '130px' }}
                disabled={!serverConnected || saving}
                title="GraphQL Operation Type"
              >
                <option value="ANY">Op: ANY</option>
                <option value="query">query</option>
                <option value="mutation">mutation</option>
                <option value="subscription">subscription</option>
              </select>

              <select
                value={gqlOpNameOperator}
                onChange={e => setGqlOpNameOperator(e.target.value)}
                style={{ ...inputStyle, width: '105px' }}
                disabled={!serverConnected || saving}
              >
                {OPERATORS.map(op => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>

              {gqlOpNameOperator !== 'exists' && (
                <input
                  type="text"
                  value={gqlOpNameValue}
                  onChange={e => setGqlOpNameValue(e.target.value)}
                  placeholder="Operation name (e.g. GetUser)"
                  style={{ ...inputStyle, flex: 1, minWidth: '150px' }}
                  disabled={!serverConnected || saving}
                />
              )}
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={gqlQueryOperator}
                onChange={e => setGqlQueryOperator(e.target.value)}
                style={{ ...inputStyle, width: '130px' }}
                disabled={!serverConnected || saving}
              >
                <option value="contains">query contains</option>
                <option value="regex">query regex</option>
              </select>
              <input
                type="text"
                value={gqlQueryValue}
                onChange={e => setGqlQueryValue(e.target.value)}
                placeholder="Optional query text / fragment match"
                style={{ ...inputStyle, flex: 1, minWidth: '160px', fontFamily: 'monospace' }}
                disabled={!serverConnected || saving}
              />
            </div>

            {gqlVariables.map((v, idx) => (
              <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={v.path}
                  onChange={e => {
                    const copy = [...gqlVariables];
                    copy[idx] = { ...copy[idx], path: e.target.value };
                    setGqlVariables(copy);
                  }}
                  placeholder="Variable path (e.g. id or input.status)"
                  style={{ ...inputStyle, flex: 1, minWidth: '130px', fontFamily: 'monospace' }}
                  disabled={!serverConnected || saving}
                />
                <select
                  value={v.operator}
                  onChange={e => {
                    const copy = [...gqlVariables];
                    copy[idx] = { ...copy[idx], operator: e.target.value };
                    setGqlVariables(copy);
                  }}
                  style={{ ...inputStyle, width: '105px' }}
                  disabled={!serverConnected || saving}
                >
                  {OPERATORS.map(op => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
                {v.operator !== 'exists' && (
                  <input
                    type="text"
                    value={v.value}
                    onChange={e => {
                      const copy = [...gqlVariables];
                      copy[idx] = { ...copy[idx], value: e.target.value };
                      setGqlVariables(copy);
                    }}
                    placeholder="Expected value"
                    style={{ ...inputStyle, flex: 1, minWidth: '120px' }}
                    disabled={!serverConnected || saving}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setGqlVariables(gqlVariables.filter((_, i) => i !== idx))}
                  className="btn btn-secondary"
                  style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
                >
                  ×
                </button>
              </div>
            ))}
          </CriteriaSection>

          {/* Response Matching Criteria */}
          <CriteriaSection
            title="Response Criteria (Optional — Evaluated After Upstream Response)"
            disabled={!serverConnected || saving}
          >
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '2px' }}>
              If set, the request is forwarded upstream first and this rule ({ruleType}) only triggers when the upstream response matches.
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', minWidth: '88px' }}>
                Status Code:
              </span>
              <select
                value={responseStatusOperator}
                onChange={e => setResponseStatusOperator(e.target.value)}
                style={{ ...inputStyle, width: '105px' }}
                disabled={!serverConnected || saving}
              >
                {STATUS_OPERATORS.map(op => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
              <input
                type="text"
                value={responseStatusValue}
                onChange={e => setResponseStatusValue(e.target.value)}
                placeholder={
                  responseStatusOperator === 'range'
                    ? 'e.g. 500-599'
                    : responseStatusOperator === 'in'
                      ? 'e.g. 404, 500, 502'
                      : 'e.g. 404 (leave blank for any)'
                }
                style={{ ...inputStyle, flex: 1, minWidth: '150px', fontFamily: 'monospace' }}
                disabled={!serverConnected || saving}
              />
            </div>

            {/* Response Headers Criteria */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Response Headers:
                </span>
                <button
                  type="button"
                  disabled={!serverConnected || saving}
                  onClick={() =>
                    setResponseHeaderCriteria([...responseHeaderCriteria, { key: '', operator: '==', value: '' }])
                  }
                  className="btn btn-secondary"
                  style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                >
                  + Add Response Header
                </button>
              </div>
              {responseHeaderCriteria.map((item, idx) => (
                <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={item.key}
                    onChange={e => {
                      const copy = [...responseHeaderCriteria];
                      copy[idx] = { ...copy[idx], key: e.target.value };
                      setResponseHeaderCriteria(copy);
                    }}
                    placeholder="Header (e.g. content-type)"
                    style={{ ...inputStyle, flex: 1, minWidth: '130px', fontFamily: 'monospace' }}
                    disabled={!serverConnected || saving}
                  />
                  <select
                    value={item.operator}
                    onChange={e => {
                      const copy = [...responseHeaderCriteria];
                      copy[idx] = { ...copy[idx], operator: e.target.value };
                      setResponseHeaderCriteria(copy);
                    }}
                    style={{ ...inputStyle, width: '105px' }}
                    disabled={!serverConnected || saving}
                  >
                    {OPERATORS.map(op => (
                      <option key={op} value={op}>{op}</option>
                    ))}
                  </select>
                  {item.operator !== 'exists' && (
                    <input
                      type="text"
                      value={item.value}
                      onChange={e => {
                        const copy = [...responseHeaderCriteria];
                        copy[idx] = { ...copy[idx], value: e.target.value };
                        setResponseHeaderCriteria(copy);
                      }}
                      placeholder="Expected value"
                      style={{ ...inputStyle, flex: 1, minWidth: '130px' }}
                      disabled={!serverConnected || saving}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setResponseHeaderCriteria(responseHeaderCriteria.filter((_, i) => i !== idx))}
                    className="btn btn-secondary"
                    style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            {/* Response Body Criteria */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Response Body:
                </span>
                <button
                  type="button"
                  disabled={!serverConnected || saving}
                  onClick={() =>
                    setResponseBodyCriteria([
                      ...responseBodyCriteria,
                      { target: 'body.json', path: '', operator: '==', value: '' }
                    ])
                  }
                  className="btn btn-secondary"
                  style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                >
                  + Add Response Body Criterion
                </button>
              </div>
            </div>

            {responseBodyCriteria.map((item, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  padding: '8px',
                  borderRadius: '6px',
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.08)'
                }}
              >
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={item.target}
                    onChange={e => {
                      const copy = [...responseBodyCriteria];
                      copy[idx] = { ...copy[idx], target: e.target.value as ResponseBodyCriterion['target'] };
                      setResponseBodyCriteria(copy);
                    }}
                    style={{ ...inputStyle, width: '150px' }}
                    disabled={!serverConnected || saving}
                  >
                    <option value="body">body (raw)</option>
                    <option value="body.json">body.json (JSONPath)</option>
                    <option value="body.xml">body.xml (XPath)</option>
                  </select>

                  {item.target !== 'body' && (
                    <input
                      type="text"
                      value={item.path}
                      onChange={e => {
                        const copy = [...responseBodyCriteria];
                        copy[idx] = { ...copy[idx], path: e.target.value };
                        setResponseBodyCriteria(copy);
                      }}
                      placeholder={
                        item.target === 'body.json'
                          ? 'JSONPath (e.g. $.error.code)'
                          : 'XPath (e.g. //error/message)'
                      }
                      style={{ ...inputStyle, flex: 1, minWidth: '140px', fontFamily: 'monospace' }}
                      disabled={!serverConnected || saving}
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setResponseBodyCriteria(responseBodyCriteria.filter((_, i) => i !== idx))}
                    className="btn btn-secondary"
                    style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444', marginLeft: 'auto' }}
                  >
                    ×
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={item.operator}
                    onChange={e => {
                      const copy = [...responseBodyCriteria];
                      copy[idx] = { ...copy[idx], operator: e.target.value };
                      setResponseBodyCriteria(copy);
                    }}
                    style={{ ...inputStyle, width: '115px' }}
                    disabled={!serverConnected || saving}
                  >
                    {OPERATORS.map(op => (
                      <option key={op} value={op}>{op}</option>
                    ))}
                  </select>

                  {item.operator !== 'exists' && (
                    <input
                      type="text"
                      value={item.value}
                      onChange={e => {
                        const copy = [...responseBodyCriteria];
                        copy[idx] = { ...copy[idx], value: e.target.value };
                        setResponseBodyCriteria(copy);
                      }}
                      placeholder="Expected value or pattern"
                      style={{ ...inputStyle, flex: 1, minWidth: '140px' }}
                      disabled={!serverConnected || saving}
                    />
                  )}
                </div>
              </div>
            ))}
          </CriteriaSection>
        </div>
      )}

      {/* RESPONSE TAB */}
      {activeTab === 'response' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
          {/* Mode selector */}
          <div>
            <label style={labelStyle}>Response Mode</label>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {RULE_MODES.map(m => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setRuleType(m.value)}
                  className={`btn ${ruleType === m.value ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* MOCK MODE */}
          {ruleType === 'mock' && (
            <>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ width: '120px' }}>
                  <label style={labelStyle}>Response Status</label>
                  <input
                    type="number"
                    value={mockStatus}
                    onChange={e => setMockStatus(parseInt(e.target.value, 10) || 200)}
                    style={inputStyle}
                    disabled={!serverConnected || saving}
                  />
                </div>
                <div style={{ width: '120px' }}>
                  <label style={labelStyle}>Delay (ms)</label>
                  <input
                    type="number"
                    min={0}
                    value={delayMs}
                    onChange={e => setDelayMs(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    style={inputStyle}
                    disabled={!serverConnected || saving}
                  />
                </div>
                <div style={{ flex: 1, minWidth: '150px' }}>
                  <label style={labelStyle}>Body Format</label>
                  <select
                    value={mockContentType}
                    onChange={e => setMockContentType(e.target.value)}
                    style={inputStyle}
                    disabled={!serverConnected || saving}
                  >
                    <option value="application/json">JSON (application/json)</option>
                    <option value="application/xml">XML (application/xml)</option>
                    <option value="text/plain">Plain Text (text/plain)</option>
                    <option value="text/html">HTML (text/html)</option>
                  </select>
                </div>
              </div>

              <CriteriaSection
                title="Response Headers"
                addLabel="+ Add Header"
                onAdd={() => setMockHeaders([...mockHeaders, { name: '', value: '' }])}
                disabled={!serverConnected || saving}
              >
                {mockHeaders.map((hdr, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={hdr.name}
                      onChange={e => {
                        const copy = [...mockHeaders];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setMockHeaders(copy);
                      }}
                      placeholder="Header name"
                      style={{ ...inputStyle, flex: 1, minWidth: '120px' }}
                      disabled={!serverConnected || saving}
                    />
                    <input
                      type="text"
                      value={hdr.value}
                      onChange={e => {
                        const copy = [...mockHeaders];
                        copy[idx] = { ...copy[idx], value: e.target.value };
                        setMockHeaders(copy);
                      }}
                      placeholder="Header value"
                      style={{ ...inputStyle, flex: 1, minWidth: '120px' }}
                      disabled={!serverConnected || saving}
                    />
                    <button
                      type="button"
                      onClick={() => setMockHeaders(mockHeaders.filter((_, i) => i !== idx))}
                      className="btn btn-secondary"
                      style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </CriteriaSection>

              <div>
                {prefillWarning && (
                  <div
                    style={{
                      marginBottom: '8px',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(245, 158, 11, 0.12)',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      color: '#fcd34d',
                      fontSize: '0.74rem'
                    }}
                  >
                    ⚠️ {prefillWarning}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>Response Body</label>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,.xml,.html,.htm,.txt,.csv,.graphql,.yaml,.yml,application/json,application/xml,text/xml,text/html,text/plain"
                      onChange={handleFileUpload}
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={!serverConnected || saving}
                      className="btn btn-secondary"
                      style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                      title="Upload a response payload file (supports dynamic tokens)"
                    >
                      📁 Upload File
                    </button>
                    <button
                      type="button"
                      onClick={handleBeautifyBody}
                      disabled={!serverConnected || saving || mockBody.length > 200000}
                      className="btn btn-secondary"
                      style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                      title="Format JSON or XML response body"
                    >
                      ✨ Beautify
                    </button>
                    <button
                      type="button"
                      onClick={handleValidateBody}
                      disabled={!serverConnected || saving}
                      className="btn btn-secondary"
                      style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                      title="Validate JSON, XML, HTML, or text syntax (supports tokens)"
                    >
                      ✓ Validate
                    </button>
                  </div>
                </div>
                {mockBody.length > 50000 && !showFullLargeBody ? (
                  <div
                    style={{
                      padding: '10px',
                      borderRadius: '6px',
                      border: '1px solid rgba(245, 158, 11, 0.35)',
                      backgroundColor: 'rgba(245, 158, 11, 0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.75rem', color: '#fcd34d' }}>
                      <span>
                        <strong>Large Payload Loaded</strong>
                        {uploadedFileName ? ` (${uploadedFileName})` : ''}:{' '}
                        {mockBody.length.toLocaleString()} chars (~{(mockBody.length / 1024).toFixed(1)} KB). Showing preview of first 4,000 chars.
                      </span>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setShowFullLargeBody(true)}
                          className="btn btn-secondary"
                          style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                        >
                          Edit Full Text
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMockBody('');
                            setUploadedFileName(null);
                            setBodyValidation(null);
                          }}
                          className="btn btn-secondary"
                          style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <textarea
                      readOnly
                      value={mockBody.slice(0, 4000)}
                      rows={6}
                      style={{ ...inputStyle, fontFamily: 'monospace', opacity: 0.85, resize: 'vertical' }}
                    />
                  </div>
                ) : (
                  <textarea
                    value={mockBody}
                    onChange={e => {
                      setMockBody(e.target.value);
                      if (bodyValidation) setBodyValidation(null);
                    }}
                    rows={8}
                    placeholder={
                      mockContentType === 'application/xml'
                        ? '<response><id>{{request.body.xml.//id}}</id><date>{{date.now}}</date></response>'
                        : '{\n  "id": "{{request.body.json.$.id}}",\n  "createdAt": "{{date.now}}"\n}'
                    }
                    style={{ ...inputStyle, fontFamily: 'monospace', resize: 'vertical' }}
                    disabled={!serverConnected || saving}
                  />
                )}
                {bodyValidation && (
                  <div
                    style={{
                      marginTop: '4px',
                      fontSize: '0.74rem',
                      color: bodyValidation.ok ? '#4caf50' : '#fca5a5'
                    }}
                  >
                    {bodyValidation.message}
                  </div>
                )}
              </div>

              <TokenReferenceCard
                copiedToken={copiedToken}
                onTokenClick={(t) => insertOrCopyToken(t, true)}
                hint="Click a token to insert into Response Body and copy:"
              />
            </>
          )}

          {/* MODIFY MODE */}
          {ruleType === 'modify' && (
            <>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ width: '120px' }}>
                  <label style={labelStyle}>Response Status</label>
                  <input
                    type="number"
                    value={modifyStatus}
                    onChange={e => setModifyStatus(e.target.value)}
                    placeholder="Keep"
                    style={inputStyle}
                    disabled={!serverConnected || saving}
                  />
                </div>
                <div style={{ width: '120px' }}>
                  <label style={labelStyle}>Delay (ms)</label>
                  <input
                    type="number"
                    min={0}
                    value={delayMs}
                    onChange={e => setDelayMs(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    style={inputStyle}
                    disabled={!serverConnected || saving}
                  />
                </div>
                <div style={{ flex: 1, minWidth: '150px' }}>
                  <label style={labelStyle}>Body Format</label>
                  <select
                    value={modifyFormat}
                    onChange={e => setModifyFormat(e.target.value as 'json' | 'xml' | 'text')}
                    style={inputStyle}
                    disabled={!serverConnected || saving}
                  >
                    <option value="json">JSON (JSONPath $.path)</option>
                    <option value="xml">XML (XPath //node)</option>
                    <option value="text">Text (Find &amp; Replace)</option>
                  </select>
                </div>
              </div>

              {modifyFormat !== 'text' && (
                <CriteriaSection
                  title="Response Modifications"
                  addLabel="+ Add Modification"
                  onAdd={() => setModifications([...modifications, { path: '', operation: 'set', value: '' }])}
                  disabled={!serverConnected || saving}
                >
                  {modifications.map((mod, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        gap: '6px',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        padding: '8px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.08)'
                      }}
                    >
                      <input
                        type="text"
                        value={mod.path}
                        onChange={e => {
                          const copy = [...modifications];
                          copy[idx] = { ...copy[idx], path: e.target.value };
                          setModifications(copy);
                        }}
                        placeholder={modifyFormat === 'xml' ? '//user/status' : '$.data.items[0].price'}
                        style={{ ...inputStyle, flex: 1, minWidth: '140px', fontFamily: 'monospace' }}
                        disabled={!serverConnected || saving}
                      />
                      <select
                        value={mod.operation}
                        onChange={e => {
                          const copy = [...modifications];
                          copy[idx] = { ...copy[idx], operation: e.target.value as ModificationEntry['operation'] };
                          setModifications(copy);
                        }}
                        style={{ ...inputStyle, width: '100px' }}
                        disabled={!serverConnected || saving}
                      >
                        <option value="set">set</option>
                        <option value="replace">replace</option>
                        <option value="append">append</option>
                        <option value="delete">delete</option>
                      </select>
                      {mod.operation !== 'delete' && (
                        <input
                          type="text"
                          value={mod.value}
                          onChange={e => {
                            const copy = [...modifications];
                            copy[idx] = { ...copy[idx], value: e.target.value };
                            setModifications(copy);
                          }}
                          placeholder="New value or {{token}}"
                          style={{ ...inputStyle, flex: 1, minWidth: '140px' }}
                          disabled={!serverConnected || saving}
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setModifications(modifications.filter((_, i) => i !== idx))}
                        className="btn btn-secondary"
                        style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </CriteriaSection>
              )}

              <CriteriaSection
                title="Free Text Replacement (Find → Replace With)"
                addLabel="+ Add Text Replace"
                onAdd={() => setTextReplacements([...textReplacements, { find: '', replaceWith: '' }])}
                disabled={!serverConnected || saving}
              >
                {textReplacements.map((tr, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      gap: '6px',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      padding: '8px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.08)'
                    }}
                  >
                    <input
                      type="text"
                      value={tr.find}
                      onChange={e => {
                        const copy = [...textReplacements];
                        copy[idx] = { ...copy[idx], find: e.target.value };
                        setTextReplacements(copy);
                      }}
                      placeholder="Find text (text1)"
                      style={{ ...inputStyle, flex: 1, minWidth: '130px' }}
                      disabled={!serverConnected || saving}
                    />
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>→</span>
                    <input
                      type="text"
                      value={tr.replaceWith}
                      onChange={e => {
                        const copy = [...textReplacements];
                        copy[idx] = { ...copy[idx], replaceWith: e.target.value };
                        setTextReplacements(copy);
                      }}
                      placeholder="Replace with (text2 or {{token}})"
                      style={{ ...inputStyle, flex: 1, minWidth: '130px' }}
                      disabled={!serverConnected || saving}
                    />
                    <button
                      type="button"
                      onClick={() => setTextReplacements(textReplacements.filter((_, i) => i !== idx))}
                      className="btn btn-secondary"
                      style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </CriteriaSection>

              <CriteriaSection
                title="Response Header Modifications"
                addLabel="+ Add Header Modification"
                onAdd={() =>
                  setHeaderModifications([
                    ...headerModifications,
                    { name: '', operation: 'set', value: '' }
                  ])
                }
                disabled={!serverConnected || saving}
              >
                {headerModifications.map((hm, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      gap: '6px',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      padding: '8px',
                      borderRadius: '6px',
                      backgroundColor: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.08)'
                    }}
                  >
                    <select
                      value={hm.operation}
                      onChange={e => {
                        const copy = [...headerModifications];
                        copy[idx] = {
                          ...copy[idx],
                          operation: e.target.value as HeaderModificationEntry['operation']
                        };
                        setHeaderModifications(copy);
                      }}
                      style={{ ...inputStyle, width: '105px' }}
                      disabled={!serverConnected || saving}
                    >
                      <option value="set">set</option>
                      <option value="append">append</option>
                      <option value="delete">delete</option>
                    </select>
                    <input
                      type="text"
                      value={hm.name}
                      onChange={e => {
                        const copy = [...headerModifications];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setHeaderModifications(copy);
                      }}
                      placeholder="Header name (e.g. x-custom-header)"
                      style={{ ...inputStyle, flex: 1, minWidth: '140px', fontFamily: 'monospace' }}
                      disabled={!serverConnected || saving}
                    />
                    {hm.operation !== 'delete' && (
                      <input
                        type="text"
                        value={hm.value}
                        onChange={e => {
                          const copy = [...headerModifications];
                          copy[idx] = { ...copy[idx], value: e.target.value };
                          setHeaderModifications(copy);
                        }}
                        placeholder="Header value or {{token}}"
                        style={{ ...inputStyle, flex: 1, minWidth: '140px', fontFamily: 'monospace' }}
                        disabled={!serverConnected || saving}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setHeaderModifications(headerModifications.filter((_, i) => i !== idx))
                      }
                      className="btn btn-secondary"
                      style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </CriteriaSection>

              <TokenReferenceCard
                copiedToken={copiedToken}
                onTokenClick={(t) => insertOrCopyToken(t, false)}
                hint="Click a token to copy for use in modification values:"
              />
            </>
          )}

          {/* DELAY MODE */}
          {ruleType === 'delay' && (
            <div style={{ width: '180px' }}>
              <label style={labelStyle}>Fixed Delay (ms)</label>
              <input
                type="number"
                min={0}
                value={delayMs}
                onChange={e => setDelayMs(Math.max(0, parseInt(e.target.value, 10) || 0))}
                style={inputStyle}
                disabled={!serverConnected || saving}
              />
            </div>
          )}

          {/* VARIABLE DELAY MODE */}
          {ruleType === 'variable_delay' && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ width: '150px' }}>
                <label style={labelStyle}>Min Delay (ms)</label>
                <input
                  type="number"
                  min={0}
                  value={delayMinMs}
                  onChange={e => setDelayMinMs(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  style={inputStyle}
                  disabled={!serverConnected || saving}
                />
              </div>
              <div style={{ width: '150px' }}>
                <label style={labelStyle}>Max Delay (ms)</label>
                <input
                  type="number"
                  min={0}
                  value={delayMaxMs}
                  onChange={e => setDelayMaxMs(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  style={inputStyle}
                  disabled={!serverConnected || saving}
                />
              </div>
            </div>
          )}

          {/* TIMEOUT MODE */}
          {ruleType === 'timeout' && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ width: '160px' }}>
                <label style={labelStyle}>Timeout After (ms)</label>
                <input
                  type="number"
                  min={0}
                  value={delayMs}
                  onChange={e => setDelayMs(Math.max(0, parseInt(e.target.value, 10) || 0))}
                  style={inputStyle}
                  disabled={!serverConnected || saving}
                />
              </div>
              <div style={{ width: '140px' }}>
                <label style={labelStyle}>Timeout Status</label>
                <input
                  type="number"
                  value={timeoutStatus}
                  onChange={e => setTimeoutStatus(parseInt(e.target.value, 10) || 504)}
                  style={inputStyle}
                  disabled={!serverConnected || saving}
                />
              </div>
            </div>
          )}

          {/* REDIRECT MODE */}
          {ruleType === 'redirect' && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '200px' }}>
                <label style={labelStyle}>Redirect Target URL *</label>
                <input
                  type="text"
                  value={redirectUrl}
                  onChange={e => setRedirectUrl(e.target.value)}
                  placeholder="https://staging.example.com/v2/..."
                  style={{ ...inputStyle, fontFamily: 'monospace' }}
                  disabled={!serverConnected || saving}
                />
              </div>
              <div style={{ width: '110px' }}>
                <label style={labelStyle}>Status</label>
                <select
                  value={redirectStatus}
                  onChange={e => setRedirectStatus(parseInt(e.target.value, 10))}
                  style={inputStyle}
                  disabled={!serverConnected || saving}
                >
                  <option value={302}>302</option>
                  <option value={301}>301</option>
                  <option value={307}>307</option>
                  <option value={308}>308</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* End of tab content */}
    </form>
  );
}

function CriteriaSection({
  title,
  addLabel,
  onAdd,
  disabled,
  children
}: {
  title: string;
  addLabel?: string;
  onAdd?: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  const hasChildren = React.Children.count(children) > 0;
  return (
    <div className="card" style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{title}</span>
        {addLabel && onAdd && (
          <button
            type="button"
            disabled={disabled}
            onClick={onAdd}
            className="btn btn-secondary"
            style={{ padding: '3px 8px', fontSize: '0.72rem', color: '#93c5fd' }}
          >
            {addLabel}
          </button>
        )}
      </div>
      {hasChildren && <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>{children}</div>}
    </div>
  );
}

function KeyValueRow({
  keyPlaceholder,
  item,
  disabled,
  onChange,
  onRemove
}: {
  keyPlaceholder: string;
  item: KeyValueCriterion;
  disabled: boolean;
  onChange: (next: KeyValueCriterion) => void;
  onRemove: () => void;
}) {
  return (
    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
      <input
        type="text"
        value={item.key}
        onChange={e => onChange({ ...item, key: e.target.value })}
        placeholder={keyPlaceholder}
        style={{ ...inputStyle, flex: 1, minWidth: '120px' }}
        disabled={disabled}
      />
      <select
        value={item.operator}
        onChange={e => onChange({ ...item, operator: e.target.value })}
        style={{ ...inputStyle, width: '105px' }}
        disabled={disabled}
      >
        {OPERATORS.map(op => (
          <option key={op} value={op}>{op}</option>
        ))}
      </select>
      {item.operator !== 'exists' && (
        <input
          type="text"
          value={item.value}
          onChange={e => onChange({ ...item, value: e.target.value })}
          placeholder="Value"
          style={{ ...inputStyle, flex: 1, minWidth: '120px' }}
          disabled={disabled}
        />
      )}
      <button
        type="button"
        onClick={onRemove}
        className="btn btn-secondary"
        style={{ padding: '6px 9px', fontSize: '0.75rem', color: '#ef4444' }}
      >
        ×
      </button>
    </div>
  );
}

function TokenReferenceCard({
  hint,
  copiedToken,
  onTokenClick
}: {
  hint: string;
  copiedToken: string | null;
  onTokenClick: (token: string) => void;
}) {
  return (
    <div className="card" style={{ padding: '10px', backgroundColor: 'rgba(59, 130, 246, 0.08)', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.74rem', fontWeight: 600 }}>{hint}</span>
        {copiedToken && (
          <span style={{ fontSize: '0.7rem', color: '#4caf50' }}>Copied {copiedToken}</span>
        )}
      </div>
      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Date Tokens:</div>
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '8px' }}>
        {DATE_TOKENS.map(t => (
          <button
            key={t}
            type="button"
            onClick={() => onTokenClick(t)}
            className="btn btn-secondary"
            style={{ padding: '2px 6px', fontSize: '0.68rem', fontFamily: 'monospace' }}
          >
            {t}
          </button>
        ))}
      </div>
      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Request Extraction Tokens:</div>
      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
        {REQUEST_TOKENS.map(t => (
          <button
            key={t}
            type="button"
            onClick={() => onTokenClick(t)}
            className="btn btn-secondary"
            style={{ padding: '2px 6px', fontSize: '0.68rem', fontFamily: 'monospace' }}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}
