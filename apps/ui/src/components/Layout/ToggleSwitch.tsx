import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (nextChecked: boolean) => void;
  disabled?: boolean;
  label?: string;
  size?: 'sm' | 'md';
  title?: string;
}

export default function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  label,
  size = 'md',
  title
}: ToggleSwitchProps) {
  const isSm = size === 'sm';
  const trackW = isSm ? 30 : 38;
  const trackH = isSm ? 16 : 20;
  const thumbSize = isSm ? 12 : 16;
  const thumbOffset = checked ? trackW - thumbSize - 2 : 2;

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!disabled) {
      onChange(!checked);
    }
  };

  return (
    <span
      onClick={(e) => e.stopPropagation()}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        flexShrink: 0
      }}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label || title || (checked ? 'Enabled' : 'Disabled')}
        disabled={disabled}
        onClick={handleClick}
        title={title || (checked ? 'Enabled (click to disable)' : 'Disabled (click to enable)')}
        style={{
          position: 'relative',
          width: `${trackW}px`,
          height: `${trackH}px`,
          borderRadius: `${trackH}px`,
          border: 'none',
          padding: 0,
          backgroundColor: checked ? '#22c55e' : 'rgba(148, 163, 184, 0.35)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.45 : 1,
          transition: 'background-color 0.18s ease',
          flexShrink: 0
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: '2px',
            left: `${thumbOffset}px`,
            width: `${thumbSize}px`,
            height: `${thumbSize}px`,
            borderRadius: '50%',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 2px rgba(0, 0, 0, 0.35)',
            transition: 'left 0.18s ease'
          }}
        />
      </button>
      {label && (
        <span
          onClick={() => {
            if (!disabled) onChange(!checked);
          }}
          style={{
            fontSize: isSm ? '0.72rem' : '0.78rem',
            color: 'var(--text-primary)',
            cursor: disabled ? 'not-allowed' : 'pointer',
            userSelect: 'none',
            whiteSpace: 'nowrap'
          }}
        >
          {label}
        </span>
      )}
    </span>
  );
}
