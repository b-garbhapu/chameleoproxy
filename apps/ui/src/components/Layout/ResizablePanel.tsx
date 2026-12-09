import React, { useEffect, useRef, useState } from 'react';

interface ResizablePanelProps {
  title?: string;
  headerRight?: React.ReactNode;
  headerBottom?: React.ReactNode;
  children: React.ReactNode;
  style?: React.CSSProperties;
  contentStyle?: React.CSSProperties;
}

/**
 * Fixed-header, independently vertically-scrolling pane container.
 * Keeps its heading and top-level toolbar pinned while only the body scrolls.
 */
export default function ResizablePanel({
  title,
  headerRight,
  headerBottom,
  children,
  style,
  contentStyle
}: ResizablePanelProps) {
  const hasHeader = Boolean(title || headerRight || headerBottom);

  return (
    <section
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        backgroundColor: 'var(--bg-primary)',
        ...style
      }}
    >
      {hasHeader && (
        <div
          style={{
            flexShrink: 0,
            backgroundColor: 'var(--bg-secondary)',
            borderBottom: '1px solid var(--border-color, var(--bg-card))',
            zIndex: 10
          }}
        >
          {(title || headerRight) && (
            <div
              style={{
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                minWidth: 0
              }}
            >
              {title && (
                <h2
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}
                >
                  {title}
                </h2>
              )}
              {headerRight && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {headerRight}
                </div>
              )}
            </div>
          )}
          {headerBottom && (
            <div
              style={{
                padding: '0 12px 10px 12px',
                minWidth: 0
              }}
            >
              {headerBottom}
            </div>
          )}
        </div>
      )}

      <div
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding: '12px',
          overflowWrap: 'anywhere',
          ...contentStyle
        }}
      >
        {children}
      </div>
    </section>
  );
}

interface ResizeHandleProps {
  /** 'vertical' splits left/right panes (col-resize); 'horizontal' splits top/bottom panes (row-resize) */
  orientation: 'vertical' | 'horizontal';
  onDragStart?: () => void;
  onDrag: (delta: number) => void;
  onDragEnd?: () => void;
  onDoubleClick?: () => void;
  ariaLabel?: string;
}

/**
 * Interactive drag splitter between adjacent panes.
 * Uses window-level mouse listeners so dragging stays smooth across the viewport.
 */
export function ResizeHandle({
  orientation,
  onDragStart,
  onDrag,
  onDragEnd,
  onDoubleClick,
  ariaLabel
}: ResizeHandleProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const lastPosRef = useRef(0);
  const onDragRef = useRef(onDrag);
  const onDragEndRef = useRef(onDragEnd);

  useEffect(() => {
    onDragRef.current = onDrag;
  }, [onDrag]);

  useEffect(() => {
    onDragEndRef.current = onDragEnd;
  }, [onDragEnd]);

  useEffect(() => {
    if (!isDragging) return;

    const cursor = orientation === 'vertical' ? 'col-resize' : 'row-resize';
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;

    document.body.style.cursor = cursor;
    document.body.style.userSelect = 'none';

    const handleMouseMove = (e: MouseEvent) => {
      const currentPos = orientation === 'vertical' ? e.clientX : e.clientY;
      const delta = currentPos - lastPosRef.current;
      if (delta !== 0) {
        lastPosRef.current = currentPos;
        onDragRef.current(delta);
      }
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      onDragEndRef.current?.();
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, orientation]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    lastPosRef.current = orientation === 'vertical' ? e.clientX : e.clientY;
    setIsDragging(true);
    onDragStart?.();
  };

  const isVertical = orientation === 'vertical';
  const active = isDragging || isHovered;

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={ariaLabel || (isVertical ? 'Resize columns' : 'Resize rows')}
      onMouseDown={handleMouseDown}
      onDoubleClick={onDoubleClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      title="Drag to resize (double-click to reset)"
      style={{
        flexShrink: 0,
        width: isVertical ? '6px' : '100%',
        height: isVertical ? '100%' : '6px',
        cursor: isVertical ? 'col-resize' : 'row-resize',
        backgroundColor: active ? 'rgba(59, 130, 246, 0.35)' : 'var(--bg-secondary)',
        borderLeft: isVertical ? '1px solid var(--border-color, var(--bg-card))' : undefined,
        borderRight: isVertical ? '1px solid var(--border-color, var(--bg-card))' : undefined,
        borderTop: !isVertical ? '1px solid var(--border-color, var(--bg-card))' : undefined,
        borderBottom: !isVertical ? '1px solid var(--border-color, var(--bg-card))' : undefined,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: isDragging ? 'none' : 'background-color 0.15s ease',
        zIndex: 25
      }}
    >
      <div
        style={{
          width: isVertical ? '2px' : '36px',
          height: isVertical ? '36px' : '2px',
          borderRadius: '2px',
          backgroundColor: active ? 'var(--primary, #3b82f6)' : 'rgba(255, 255, 255, 0.2)',
          transition: isDragging ? 'none' : 'background-color 0.15s ease'
        }}
      />
    </div>
  );
}
