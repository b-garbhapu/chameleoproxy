import React, { useState } from 'react';
import type { Group, Rule } from './ResizableGridLayout';
import ToggleSwitch from './ToggleSwitch';
import { getRuleTypeColor } from '../../utils/helpers';

interface CollapsibleGroupProps {
  group: Group;
  onSelectGroup?: (group: Group) => void;
  onAddRuleToGroup?: (group: Group) => void;
  onEditGroup: (group: Group) => void;
  onDeleteGroup: (id: number) => void;
  onToggleGroup: (id: number, enabled: boolean) => void;
  rules?: Rule[];
  onRuleClick?: (rule: Rule) => void;
  onToggleRule?: (rule: Rule) => void;
  selectedGroupId?: number | null;
  selectedRuleId?: number | null;
  disabled?: boolean;
}

export default function CollapsibleGroup({
  group,
  onSelectGroup,
  onAddRuleToGroup,
  onEditGroup,
  onDeleteGroup,
  onToggleGroup,
  rules = [],
  onRuleClick,
  onToggleRule,
  selectedGroupId,
  selectedRuleId,
  disabled = false
}: CollapsibleGroupProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const hasRules = rules.length > 0;
  const isGroupSelected = selectedGroupId === group.id;

  return (
    <div
      style={{
        padding: '10px',
        borderRadius: '8px',
        backgroundColor: isGroupSelected ? `${group.color}25` : `${group.color}12`,
        border: `1px solid ${isGroupSelected ? group.color : `${group.color}35`}`,
        transition: 'background-color 0.15s ease, border-color 0.15s ease',
        minWidth: 0
      }}
    >
      <div
        onClick={() => onSelectGroup?.(group)}
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '8px',
          cursor: 'pointer',
          minWidth: 0
        }}
      >
        {/* Expand/Collapse Toggle */}
        <button
          type="button"
          aria-label={isExpanded ? 'Collapse group' : 'Expand group'}
          onClick={(e) => {
            e.stopPropagation();
            if (hasRules) setIsExpanded(!isExpanded);
          }}
          style={{
            flexShrink: 0,
            background: 'transparent',
            border: 'none',
            padding: '2px',
            cursor: hasRules ? 'pointer' : 'default',
            color: group.color,
            opacity: hasRules ? 1 : 0.35,
            transform: isExpanded && hasRules ? 'rotate(90deg)' : 'rotate(0deg)',
            transition: 'transform 0.15s ease'
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>

        {/* Group Header */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px', flexWrap: 'wrap' }}>
            <h3
              style={{
                fontSize: '0.92rem',
                fontWeight: 600,
                margin: 0,
                color: group.enabled ? group.color : 'var(--text-secondary)',
                opacity: group.enabled ? 1 : 0.6,
                overflowWrap: 'anywhere',
                wordBreak: 'break-word'
              }}
            >
              {group.name}
            </h3>
            <ToggleSwitch
              size="sm"
              checked={group.enabled}
              onChange={(next) => onToggleGroup(group.id, next)}
              disabled={disabled}
              title={disabled ? 'Backend server is offline' : (group.enabled ? 'Disable group' : 'Enable group')}
            />
            <span
              style={{
                marginLeft: 'auto',
                fontSize: '0.7rem',
                color: 'var(--text-secondary)',
                backgroundColor: 'rgba(107, 114, 128, 0.15)',
                padding: '1px 6px',
                borderRadius: '4px',
                flexShrink: 0
              }}
            >
              {rules.length} {rules.length === 1 ? 'rule' : 'rules'}
            </span>
          </div>

          <p
            style={{
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '8px',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word'
            }}
          >
            {group.description || 'No description'}
          </p>

          {/* Action Icons */}
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onAddRuleToGroup?.(group);
              }}
              className="btn btn-secondary"
              style={{
                padding: '3px 8px',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#93c5fd',
                opacity: disabled ? 0.45 : 1,
                cursor: disabled ? 'not-allowed' : 'pointer'
              }}
              title={disabled ? 'Backend server is offline' : 'Add rule to this group'}
            >
              + Rule
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onEditGroup(group);
              }}
              className="btn btn-secondary"
              style={{
                padding: '3px 7px',
                fontSize: '0.72rem',
                opacity: disabled ? 0.45 : 1,
                cursor: disabled ? 'not-allowed' : 'pointer'
              }}
              title={disabled ? 'Backend server is offline' : 'Edit group'}
            >
              ✏️
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                if (rules.length > 0) {
                  alert(
                    `Cannot delete group "${group.name}" because it still contains ${rules.length} rule(s). Please delete the rules first.`
                  );
                  return;
                }
                if (confirm(`Delete group "${group.name}"?`)) onDeleteGroup(group.id);
              }}
              className="btn btn-secondary"
              style={{
                padding: '3px 7px',
                fontSize: '0.72rem',
                color: '#ef4444',
                opacity: disabled ? 0.45 : 1,
                cursor: disabled ? 'not-allowed' : 'pointer'
              }}
              title={
                disabled
                  ? 'Backend server is offline'
                  : rules.length > 0
                    ? 'Delete all rules in this group before deleting the group'
                    : 'Delete group'
              }
            >
              🗑️
            </button>
          </div>
        </div>
      </div>

      {/* Expanded Rules Section */}
      {isExpanded && hasRules && (
        <div
          style={{
            marginTop: '8px',
            paddingTop: '8px',
            paddingLeft: '8px',
            borderTop: '1px solid var(--border-color, var(--bg-card))',
            minWidth: 0
          }}
        >
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 500,
              marginBottom: '6px',
              color: 'var(--text-secondary)',
              cursor: 'pointer'
            }}
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded(!isExpanded);
            }}
          >
            Rules ({rules.filter(r => r.enabled).length} enabled of {rules.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: 0 }}>
            {rules.map((rule, idx) => (
              <RuleItem
                key={rule.id ?? `${rule.name}-${idx}`}
                rule={rule}
                groupEnabled={group.enabled}
                onClick={() => onRuleClick?.(rule)}
                onToggleRule={onToggleRule ? () => onToggleRule(rule) : undefined}
                disabled={disabled}
                isSelected={selectedRuleId != null && selectedRuleId === rule.id}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface RuleItemProps {
  rule: Rule;
  groupEnabled: boolean;
  onClick: () => void;
  onToggleRule?: () => void;
  disabled?: boolean;
  isSelected: boolean;
}

function RuleItem({ rule, groupEnabled, onClick, onToggleRule, disabled = false, isSelected }: RuleItemProps) {
  const typeColor = getRuleTypeColor(rule.rule_type);
  const isDimmed = !rule.enabled || !groupEnabled;

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      style={{
        padding: '8px',
        borderRadius: '6px',
        backgroundColor: isSelected ? `${typeColor}24` : 'rgba(255, 255, 255, 0.04)',
        border: `1px solid ${isSelected ? typeColor : 'rgba(255, 255, 255, 0.08)'}`,
        cursor: 'pointer',
        transition: 'background-color 0.15s, border-color 0.15s, opacity 0.15s',
        fontSize: '0.78rem',
        opacity: isDimmed ? 0.55 : 1,
        minWidth: 0
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px', minWidth: 0 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 500, marginBottom: '2px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
            <span
              style={{
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
                color: isDimmed ? 'var(--text-secondary)' : 'var(--text-primary)'
              }}
            >
              {rule.name || 'Untitled'}
            </span>
            <ToggleSwitch
              size="sm"
              checked={rule.enabled}
              onChange={() => onToggleRule?.()}
              disabled={disabled || !onToggleRule}
              title={disabled ? 'Backend server is offline' : (rule.enabled ? 'Disable rule' : 'Enable rule')}
            />
          </div>
          <div
            style={{
              fontSize: '0.7rem',
              color: 'var(--text-secondary)',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word'
            }}
          >
            {rule.intercept_url} • {rule.rule_type.toUpperCase()}
          </div>
        </div>
      </div>
    </div>
  );
}
