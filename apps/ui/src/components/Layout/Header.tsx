import React, { useCallback, useEffect, useState } from 'react';
import ChameleoLogo from './ChameleoLogo';
import MobileSetup from './MobileSetup';

export interface ServiceHealth {
  api: boolean;
  proxy: boolean;
  db: boolean;
  pac: boolean;
}

interface HeaderProps {
  onLogoClick?: () => void;
  onInterceptUrlsClick?: () => void;
  onResetLayout?: () => void;
  onConsoleLogToggle?: () => void;
  showConsoleLogs?: boolean;
  showInterceptUrls?: boolean;
  serverConnected?: boolean;
  serviceHealth?: ServiceHealth;
  pacVersion?: number;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export default function Header({
  onLogoClick,
  onInterceptUrlsClick,
  onResetLayout,
  onConsoleLogToggle,
  showConsoleLogs = false,
  showInterceptUrls = false,
  serverConnected = true,
  serviceHealth,
  pacVersion = 0,
  theme = 'dark',
  onToggleTheme
}: HeaderProps) {
  const apiUp = serviceHealth ? serviceHealth.api : serverConnected;
  const proxyUp = serviceHealth ? serviceHealth.proxy : serverConnected;
  const dbUp = serviceHealth ? serviceHealth.db : serverConnected;
  const pacUp = serviceHealth ? serviceHealth.pac : serverConnected;
  const [pacHoverOpen, setPacHoverOpen] = useState(false);
  const [pacContent, setPacContent] = useState<string>('');
  const [pacLoading, setPacLoading] = useState(false);
  const [pacCopied, setPacCopied] = useState(false);
  const [launchingChrome, setLaunchingChrome] = useState(false);
  const [launchStatus, setLaunchStatus] = useState<string | null>(null);
  const [mobileSetupOpen, setMobileSetupOpen] = useState(false);
  const closeMobileSetup = useCallback(() => setMobileSetupOpen(false), []);

  const handleConnectToPac = async () => {
    if (!serverConnected || launchingChrome) return;
    setLaunchingChrome(true);
    setLaunchStatus(null);
    try {
      const res = await fetch('/api/pac/launch-chrome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || `Failed (${res.status})`);
      }
      setLaunchStatus('launched');
      setTimeout(() => setLaunchStatus(null), 2500);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to launch Chrome with PAC');
    } finally {
      setLaunchingChrome(false);
    }
  };

  const loadPacPreview = async () => {
    if (!serverConnected) return;
    setPacLoading(true);
    try {
      const res = await fetch(`/api/pac?v=${pacVersion}`);
      if (res.ok) {
        setPacContent(await res.text());
      } else {
        setPacContent(`// Failed to load PAC file (HTTP ${res.status})`);
      }
    } catch {
      setPacContent('// Unable to reach PAC service');
    } finally {
      setPacLoading(false);
    }
  };

  useEffect(() => {
    if (pacHoverOpen && serverConnected) {
      loadPacPreview();
    }
  }, [pacHoverOpen, pacVersion, serverConnected]);

  const handleCopyPac = async () => {
    if (!pacContent) return;
    try {
      await navigator.clipboard.writeText(pacContent);
      setPacCopied(true);
      setTimeout(() => setPacCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };
  return (
    <header
      style={{
        flexShrink: 0,
        backgroundColor: 'var(--bg-secondary)',
        borderBottom: '1px solid var(--border-color, var(--bg-card))',
        padding: '10px 16px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '10px',
        zIndex: 100
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', minWidth: 0 }}>
        <button
          type="button"
          onClick={onLogoClick}
          title="Show initial overview in Context Panel"
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            margin: 0,
            cursor: 'pointer',
            color: 'var(--text-primary)',
            fontSize: '1.15rem',
            fontWeight: 700,
            whiteSpace: 'nowrap',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <ChameleoLogo size={26} />
          <span>ChameleoProxy</span>
        </button>

        {/* Service Status Indicators */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <ServiceStatus label="API server" status={apiUp ? 'running' : 'disconnected'} />
          <ServiceStatus label="Proxy" status={proxyUp ? 'running' : 'disconnected'} />
          <ServiceStatus label="UI server" status="running" />
          <ServiceStatus label="DB" status={dbUp ? 'connected' : 'disconnected'} />
          <div
            style={{ position: 'relative', display: 'inline-block' }}
            onMouseEnter={() => setPacHoverOpen(true)}
            onMouseLeave={() => setPacHoverOpen(false)}
          >
            <div style={{ cursor: 'help' }}>
              <ServiceStatus label="PAC Service" status={pacUp ? 'ready' : 'disconnected'} />
            </div>

            {pacHoverOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  paddingTop: '6px',
                  zIndex: 250
                }}
              >
                <div
                  style={{
                    width: '440px',
                    maxWidth: '85vw',
                    backgroundColor: '#0f172a',
                    border: '1px solid var(--border-color, #334155)',
                    borderRadius: '8px',
                    boxShadow: '0 12px 28px rgba(0, 0, 0, 0.45)',
                    overflow: 'hidden'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      backgroundColor: 'var(--bg-secondary)',
                      borderBottom: '1px solid var(--border-color, #334155)',
                      fontSize: '0.75rem',
                      fontWeight: 600
                    }}
                  >
                    <span>Live PAC File (/api/pac)</span>
                    {serverConnected && pacContent && (
                      <button
                        type="button"
                        onClick={handleCopyPac}
                        className="btn btn-secondary"
                        style={{ padding: '2px 8px', fontSize: '0.7rem' }}
                      >
                        {pacCopied ? 'Copied!' : 'Copy'}
                      </button>
                    )}
                  </div>
                  <div style={{ maxHeight: '260px', overflowY: 'auto', overflowX: 'hidden', padding: '10px' }}>
                    {!serverConnected ? (
                      <div style={{ fontSize: '0.78rem', color: '#fca5a5' }}>
                        PAC service is offline. Start the backend server to inspect the generated PAC file.
                      </div>
                    ) : pacLoading && !pacContent ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        Loading PAC file...
                      </div>
                    ) : (
                      <pre
                        style={{
                          margin: 0,
                          fontSize: '0.72rem',
                          lineHeight: 1.45,
                          fontFamily: 'monospace',
                          color: '#e2e8f0',
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere'
                        }}
                      >
                        {pacContent}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Center: Launch Chrome with PAC */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: '1 1 auto' }}>
        <button
          type="button"
          disabled={!serverConnected || launchingChrome}
          onClick={handleConnectToPac}
          className={`btn ${serverConnected ? 'btn-primary btn-launch-browser' : 'btn-secondary'}`}
          style={{
            padding: '6px 14px',
            fontSize: '0.8rem',
            gap: '7px',
            opacity: serverConnected ? 1 : 0.45,
            cursor: serverConnected ? (launchingChrome ? 'wait' : 'pointer') : 'not-allowed',
            whiteSpace: 'nowrap'
          }}
          title={
            serverConnected
              ? 'Launch an isolated Chrome session using the proxy PAC (certificate checks disabled)'
              : 'Backend server is offline'
          }
        >
          <ChromeIcon size={16} />
          <span>
            {launchingChrome
              ? 'Launching Chrome...'
              : launchStatus === 'launched'
                ? '✓ Chrome Launched'
                : 'Launch Proxy Browser'}
          </span>
        </button>
      </div>

      {/* Right: Panel & Layout Controls */}
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>

        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          onClick={() => setMobileSetupOpen(true)}
        >
          Mobile Setup
        </button>
        {mobileSetupOpen && <MobileSetup onClose={closeMobileSetup} />}

        <button
          type="button"
          className={`btn ${showInterceptUrls ? 'btn-primary' : 'btn-secondary'}`}
          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          onClick={onInterceptUrlsClick}
          title="Show Intercept URLs in context panel"
        >
          📡 Intercept URLs
        </button>

        <button
          type="button"
          className={`btn ${showConsoleLogs ? 'btn-primary' : 'btn-secondary'}`}
          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          onClick={onConsoleLogToggle}
          title="Toggle full-width Console Log panel"
        >
          {showConsoleLogs ? '🔽 Console Log' : '📜 Console Log'}
        </button>

        <div style={{ width: '1px', height: '22px', backgroundColor: 'var(--border-color, var(--bg-card))' }} />

        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: '6px 10px', fontSize: '0.8rem' }}
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to Chameleon Light theme' : 'Switch to Chameleon Dark theme'}
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>

        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
          onClick={onResetLayout}
          title="Reset all panel widths and console height to default"
        >
          ⟲ Reset Layout
        </button>
      </div>
    </header>
  );
}

function ChromeIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="10" fill="#ffffff" />
      <path d="M12 2a10 10 0 0 1 8.66 5H12a5 5 0 0 0-4.33 2.5L4.34 3.74A9.96 9.96 0 0 1 12 2z" fill="#EA4335" />
      <path d="M3.34 7a10 10 0 0 0 4.33 13.66l4.33-7.5A5 5 0 0 1 7 12c0-.91.25-1.77.67-2.5L4.34 3.74A10.02 10.02 0 0 0 3.34 7z" fill="#34A853" />
      <path d="M12 22a10 10 0 0 0 8.66-15H12a5 5 0 0 1 4.33 7.5L12 22z" fill="#FBBC05" />
      <circle cx="12" cy="12" r="4.2" fill="#4285F4" stroke="#ffffff" strokeWidth="1.2" />
    </svg>
  );
}

interface ServiceStatusProps {
  label: string;
  status: 'running' | 'ready' | 'connected' | 'disconnected' | 'error';
}

function ServiceStatus({ label, status }: ServiceStatusProps) {
  const getStatusColor = (value: string) => {
    switch (value) {
      case 'running':
      case 'ready':
      case 'connected':
        return '#4caf50';
      case 'disconnected':
        return '#f44336';
      case 'error':
        return '#ff9800';
      default:
        return '#777';
    }
  };

  const color = getStatusColor(status);

  return (
    <div
      className="card"
      title={`${label}: ${status}`}
      style={{
        padding: '3px 8px',
        fontSize: '0.72rem',
        borderRadius: 'var(--radius-sm)',
        whiteSpace: 'nowrap',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px'
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: color,
          boxShadow: `0 0 6px ${color}88`,
          flexShrink: 0
        }}
      />
      <span style={{ fontWeight: 600 }}>{label}</span>
    </div>
  );
}
