import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';

interface MobileSetupInfo {
  addresses: { name: string; address: string }[];
  apiPort: number;
  proxyPort: number;
}

function CopyValue({ label, value, labelAbove = false }: { label: string; value: string; labelAbove?: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => setStatus('idle'), [value]);

  const copy = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(value);
      } else {
        const previousFocus = document.activeElement;
        const input = document.createElement('textarea');
        input.value = value;
        input.readOnly = true;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        try {
          input.select();
          if (!document.execCommand('copy')) throw new Error('Copy failed');
        } finally {
          input.remove();
          if (previousFocus instanceof HTMLElement) previousFocus.focus();
        }
      }
      setStatus('copied');
    } catch {
      setStatus('error');
    }
  };

  const copyButton = (
    <button type="button" className="btn btn-secondary" aria-label={`Copy ${label}`} onClick={copy} style={{ flexShrink: 0, padding: '4px 8px', fontSize: '0.72rem' }}>
      {status === 'copied' ? 'Copied' : 'Copy'}
    </button>
  );

  return (
    <div style={{ minWidth: 0, marginTop: labelAbove ? 0 : '8px' }}>
      {labelAbove && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '6px', minWidth: 0, marginBottom: '6px' }}>
          <h4 style={{ fontSize: '0.8rem', minWidth: 0 }}>{label}</h4>
          {copyButton}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, padding: '7px 8px', borderRadius: 'var(--radius-sm)', background: 'var(--code-bg)', border: '1px solid var(--border-color)' }}>
        <code style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontSize: labelAbove ? '0.75rem' : '0.78rem', userSelect: 'text' }}>{value}</code>
        {!labelAbove && copyButton}
      </div>
      <div role="status" style={{ fontSize: '0.72rem', color: status === 'error' ? 'var(--error)' : 'var(--text-secondary)' }}>
        {status === 'error' ? 'Copy failed. Select the text and copy it manually.' : status === 'copied' ? `${label} copied.` : ''}
      </div>
    </div>
  );
}

function SetupQrCode({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', minWidth: 0 }}>
      <QRCodeSVG value={value} size={128} marginSize={2} title={`${label} QR code`} style={{ flexShrink: 0, maxWidth: '100%', height: 'auto', background: 'white' }} />
      <div style={{ flex: '1 1 120px', minWidth: 0 }}>
        <CopyValue label={label} value={value} labelAbove />
      </div>
    </div>
  );
}

function InstructionPopover({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number; width: number; maxHeight: number } | null>(null);
  const open = hovered || pinned;

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const button = buttonRef.current;
      const popover = popoverRef.current;
      const panel = button?.closest('[role="tabpanel"]');
      if (!button || !popover || !panel) return;
      const anchor = button.getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      const width = Math.min(560, Math.max(0, bounds.width - 32));
      popover.style.width = `${width}px`;
      const maxHeight = Math.max(0, Math.min(400, window.innerHeight * 0.55, bounds.height - 8));
      const above = Math.max(0, anchor.top - bounds.top);
      const below = Math.max(0, bounds.bottom - anchor.bottom);
      const showBelow = below >= maxHeight || below >= above;
      const available = Math.min(maxHeight, showBelow ? below : above);
      const height = Math.min(available, popover.scrollHeight + 2);
      setPosition({
        left: bounds.left + 16,
        top: showBelow ? anchor.bottom : anchor.top - height,
        width,
        maxHeight: available
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    document.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setHovered(false);
        setPinned(false);
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrapperRef.current?.contains(event.target)) {
        setHovered(false);
        setPinned(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      style={{ display: 'inline-flex', alignItems: 'center' }}
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHovered(false); }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (pinned) {
            setHovered(false);
            setPinned(false);
          } else {
            setPinned(true);
          }
        }}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', padding: 0, border: '1px solid var(--text-secondary)', borderRadius: '50%', background: 'transparent', color: 'var(--text-primary)', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}
      >
        i
      </button>
      {open && (
        <div
          id={id}
          ref={popoverRef}
          role="region"
          aria-label={label}
          style={{ position: 'fixed', top: position?.top ?? 0, left: position?.left ?? 0, zIndex: 1001, width: position?.width ?? '100%', maxHeight: position?.maxHeight ?? 400, visibility: position ? 'visible' : 'hidden', overflowY: 'auto', padding: '12px 14px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', background: '#0f172a', color: '#e2e8f0', boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)', fontFamily: 'monospace', fontSize: '0.72rem', lineHeight: 1.45 }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function AndroidCertificateInstructions({ emulator = false }: { emulator?: boolean }) {
  return (
    <>
      <strong>{emulator ? 'Install the CA certificate' : 'Android'}</strong>
      <ol style={{ paddingLeft: '20px', marginTop: '6px' }}>
        <li>{emulator ? 'Open the certificate URL below in the emulator browser and download the file.' : 'Scan the certificate QR code or open its URL on your phone and download the file.'}</li>
        <li>Open Settings &gt; Security &amp; privacy &gt; More security &amp; privacy &gt; Encryption &amp; credentials &gt; Install a certificate.</li>
        <li>Select CA certificate, then choose Install anyway when prompted.</li>
        <li>Select the downloaded certificate file.</li>
      </ol>
      <p style={{ marginTop: '8px', color: '#cbd5e1' }}>Settings names may vary by Android version. You may be asked to set a screen lock.</p>
    </>
  );
}

function AndroidProxyInstructions() {
  return (
    <>
      <strong>Android</strong>
      <ol style={{ paddingLeft: '20px', marginTop: '6px' }}>
        <li>Open Settings &gt; Network &amp; internet &gt; Internet, then select your connected Wi-Fi network.</li>
        <li>Tap the edit icon in the top-right corner, then select Advanced options to find Proxy.</li>
        <li>Set Proxy to Proxy Auto-config and enter the PAC URL below. Or set Proxy to Manual and enter the proxy host and port</li>
        <li>Tap Save.</li>
      </ol>
      <p style={{ marginTop: '8px', color: '#cbd5e1' }}>Manual proxying sends proxy-aware HTTP/HTTPS traffic through ChameleoProxy, except hosts in the bypass list. Some apps ignore proxy settings.</p>
    </>
  );
}

export default function MobileSetup({ onClose }: { onClose: () => void }) {
  const [info, setInfo] = useState<MobileSetupInfo | null>(null);
  const [address, setAddress] = useState('');
  const [target, setTarget] = useState<'device' | 'android-emulator'>('device');
  const [error, setError] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);
  const deviceTabRef = useRef<HTMLButtonElement>(null);
  const emulatorTabRef = useRef<HTMLButtonElement>(null);

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    let next: 'device' | 'android-emulator';
    if (event.key === 'Home') next = 'device';
    else if (event.key === 'End') next = 'android-emulator';
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      next = target === 'device' ? 'android-emulator' : 'device';
    } else return;
    event.preventDefault();
    setTarget(next);
    (next === 'device' ? deviceTabRef : emulatorTabRef).current?.focus();
  };

  useEffect(() => {
    const controller = new AbortController();
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    async function load() {
      try {
        const response = await fetch('/api/mobile-setup', { signal: controller.signal });
        if (!response.ok) throw new Error(`Failed to load mobile setup (HTTP ${response.status})`);
        const data: MobileSetupInfo = await response.json();
        setInfo(data);
        setAddress(data.addresses[0]?.address || '');
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to load mobile setup');
        }
      }
    }
    void load();
    return () => {
      controller.abort();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const apiUrl = info && address ? `http://${address}:${info.apiPort}` : '';

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-setup-title"
        onClick={(event) => event.stopPropagation()}
        style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, background: 'var(--bg-secondary)', color: 'var(--text-primary)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '20px', width: '900px', maxWidth: '100%', height: 'min(720px, calc(100vh - 32px))', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', flexShrink: 0, justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <h2 id="mobile-setup-title" style={{ margin: 0 }}>Mobile Setup</h2>
          <button ref={closeRef} type="button" className="btn btn-secondary" onClick={onClose} aria-label="Close mobile setup">Close</button>
        </div>
        <p style={{ flexShrink: 0, marginTop: '10px', padding: '8px 10px', borderLeft: '3px solid var(--warning)', background: 'var(--surface-subtle)', fontSize: '0.75rem', lineHeight: 1.4 }}>
          <strong>Security note:</strong> Use only on trusted networks and devices, and inspect only traffic you have permission to access. The API and proxy have no authentication; trusting the CA allows HTTPS traffic to be inspected. After testing, restore your previous Wi-Fi proxy settings and remove the CA. Also set your computer network profile type back to its original configuration.
        </p>
        <div role="tablist" aria-label="Setup for" style={{ display: 'flex', flexShrink: 0, flexWrap: 'wrap', gap: '4px', borderBottom: '1px solid var(--border-color)', marginTop: '16px' }}>
          {([
            { value: 'device', label: 'Mobile device on LAN', ref: deviceTabRef },
            { value: 'android-emulator', label: 'Android Studio emulator', ref: emulatorTabRef }
          ] as const).map((tab) => (
            <button
              key={tab.value}
              ref={tab.ref}
              id={`mobile-setup-tab-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={target === tab.value}
              aria-controls="mobile-setup-panel"
              tabIndex={target === tab.value ? 0 : -1}
              onClick={() => setTarget(tab.value)}
              onKeyDown={handleTabKeyDown}
              style={{
                padding: '8px 16px',
                fontSize: '0.8rem',
                fontWeight: target === tab.value ? 600 : 500,
                cursor: 'pointer',
                border: '1px solid',
                borderColor: target === tab.value ? 'var(--border-color) var(--border-color) transparent' : 'transparent',
                borderBottom: target === tab.value ? '2px solid var(--primary)' : '1px solid transparent',
                borderTopLeftRadius: '6px',
                borderTopRightRadius: '6px',
                marginBottom: '-1px',
                backgroundColor: target === tab.value ? 'var(--bg-secondary)' : 'transparent',
                color: target === tab.value ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div id="mobile-setup-panel" role="tabpanel" aria-labelledby={`mobile-setup-tab-${target}`} tabIndex={0} style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '16px 2px' }}>
          {error && <p role="alert">{error}</p>}
          {!error && !info && <p>Loading mobile setup...</p>}
          {info && (
            <>
            {target === 'android-emulator' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="card" style={{ padding: '14px', minWidth: 0 }}>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <h3 style={{ fontSize: '0.9rem' }}><span style={{ color: 'var(--primary)' }}>1.</span> Install the certificate</h3>
                    <InstructionPopover id="emulator-certificate-instructions" label="Certificate installation instructions">
                      <AndroidCertificateInstructions emulator />
                    </InstructionPopover>
                  </div>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Open this URL in the emulator, then install and trust the CA in Android settings.</p>
                  <CopyValue label="CA certificate URL" value={`http://10.0.2.2:${info.apiPort}/api/ca.crt`} />
                </div>
                <div className="card" style={{ padding: '14px', minWidth: 0 }}>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <h3 style={{ fontSize: '0.9rem' }}><span style={{ color: 'var(--primary)' }}>2.</span> Configure the proxy</h3>
                    <InstructionPopover id="emulator-proxy-instructions" label="Proxy configuration instructions">
                      <AndroidProxyInstructions />
                    </InstructionPopover>
                  </div>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>In the emulator Wi-Fi settings, choose automatic proxy configuration and enter this PAC URL.</p>
                  <CopyValue label="PAC URL" value={`http://10.0.2.2:${info.apiPort}/api/pac?target=android-emulator`} />
                  <p style={{ marginTop: '12px', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Or choose a manual proxy and enter:</p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '8px' }}>
                    <div><span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Host</span><CopyValue label="proxy host" value="10.0.2.2" /></div>
                    <div><span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Port</span><CopyValue label="proxy port" value={String(info.proxyPort)} /></div>
                  </div>
                  <p style={{ marginTop: '8px', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>PAC routes enabled Intercept URLs only; manual proxying routes proxy-aware HTTP/HTTPS traffic unless bypassed.</p>
                </div>
                <div className="card" style={{ padding: '14px', minWidth: 0 }}>
                  <h3 style={{ fontSize: '0.9rem', marginBottom: '4px' }}><span style={{ color: 'var(--primary)' }}>3.</span> Check traffic</h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Open a matching URL in the emulator and check Network Traffic. Apps that reject user-installed CAs or use certificate pinning may not work.</p>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="card" style={{ padding: '14px', minWidth: 0 }}>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <h3 style={{ fontSize: '0.9rem' }}><span style={{ color: 'var(--primary)' }}>1.</span> Connect to the network</h3>
                    <InstructionPopover id="device-network-instructions" label="Network connection instructions">
                      <strong>Connect your phone and computer</strong>
                      <ol style={{ paddingLeft: '20px', marginTop: '6px' }}>
                        <li>Connect your computer and phone to the same network.</li>
                        <li>On Windows, if the phone cannot reach the computer, set the network profile to Private as below.
                          <ul style={{ paddingLeft: '25px', marginTop: '3px' }}>
                            <li>Open Settings &gt; Network &amp; internet.</li>
                            <li>For Wi-Fi, select Wi-Fi &gt; your network; for a wired connection, select Ethernet.</li>
                            <li>Set Network profile type to Private, only if you trust the network.</li>
                          </ul>
                        </li>
                        <li>If it still cannot connect, check the firewall and whether the network isolates devices from each other.</li>
                      </ol>
                      <p style={{ marginTop: '8px', color: '#cbd5e1' }}>Only expose the API and proxy on trusted networks.</p>
                    </InstructionPopover>
                  </div>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '8px' }}>Connect your phone and computer to the same network. Your computer can use Wi-Fi or a wired connection. </p>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '4px' }}>Select the computer's connection to the network below:</p>
                  {info.addresses.length === 0 ? (
                    <p role="alert">No LAN IPv4 address found. Connect the host to a network and reopen Mobile Setup.</p>
                  ) : (
                    <label style={{ fontSize: '0.8rem' }}>
                      Computer's network connection{' '}
                      <select value={address} onChange={(event) => setAddress(event.target.value)} style={{ maxWidth: '100%' }}>
                        {info.addresses.map((item) => (
                          <option key={`${item.name}-${item.address}`} value={item.address}>{item.name} ({item.address})</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <p style={{ marginTop: '8px', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Note: On Windows, a trusted network may need the <u>Private profile</u> for your phone to connect.</p>
                  <p style={{ marginTop: '8px', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Allow the API and proxy ports through your firewall only on trusted networks.</p>
                </div>
                {address && (
                  <>
                    <div className="card" style={{ padding: '14px', minWidth: 0 }}>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <h3 style={{ fontSize: '0.9rem' }}><span style={{ color: 'var(--primary)' }}>2.</span> Install the certificate</h3>
                        <InstructionPopover id="device-certificate-instructions" label="Certificate installation instructions">
                          <AndroidCertificateInstructions />
                          <strong style={{ display: 'block', marginTop: '10px' }}>iOS</strong>
                          <ol style={{ paddingLeft: '20px', marginTop: '6px' }}>
                            <li>Scan the certificate QR code or open its URL in Safari. Allow the download if prompted.</li>
                            <li>If the certificate downloads as a file, open it from Files and follow any installation prompts.</li>
                            <li>Open Settings &gt; Profile Downloaded, or Settings &gt; General &gt; VPN &amp; Device Management, and install the downloaded certificate profile.</li>
                            <li>Open Settings &gt; General &gt; About &gt; Certificate Trust Settings and enable full trust for the installed CA.</li>
                          </ol>
                          <p style={{ marginTop: '8px', color: '#cbd5e1' }}>Steps and prompts may vary by iOS version. If no profile appears, your device may not support installing the certificate directly from this download.</p>
                        </InstructionPopover>
                      </div>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '10px' }}>Scan the QR code on your device to download the CA, then install and trust it in your device settings. The steps vary by Android or iOS version.</p>
                      <SetupQrCode label="CA certificate" value={`${apiUrl}/api/ca.crt`} />
                    </div>
                    <div className="card" style={{ padding: '14px', minWidth: 0 }}>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                        <h3 style={{ fontSize: '0.9rem' }}><span style={{ color: 'var(--primary)' }}>3.</span> Configure the Wi-Fi proxy</h3>
                        <InstructionPopover id="device-proxy-instructions" label="Proxy configuration instructions">
                          <AndroidProxyInstructions />
                          <strong style={{ display: 'block', marginTop: '10px' }}>iOS</strong>
                          <ol style={{ paddingLeft: '20px', marginTop: '6px' }}>
                            <li>Open Settings &gt; Wi-Fi and tap the information button next to your connected network.</li>
                            <li>Under HTTP Proxy, select Configure Proxy.</li>
                            <li>Choose Automatic and enter the PAC URL, or choose Manual and enter the proxy host and port.</li>
                            <li>Tap Save.</li>
                          </ol>
                        </InstructionPopover>
                      </div>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '10px' }}>In your device's Wi-Fi proxy settings, choose automatic and enter the PAC URL. Or choose manual and enter the proxy host and port separately.</p>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: '16px' }}>
                        <SetupQrCode label="PAC URL" value={`${apiUrl}/api/pac`} />
                        <SetupQrCode label="Proxy address (host:port)" value={`${address}:${info.proxyPort}`} />
                      </div>
                      <p style={{ marginTop: '8px', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>The QR codes provide the values; enter them in Wi-Fi settings. PAC routes enabled Intercept URLs only; manual proxying routes proxy-aware HTTP/HTTPS traffic unless bypassed.</p>
                    </div>
                    <div className="card" style={{ padding: '14px', minWidth: 0 }}>
                      <h3 style={{ fontSize: '0.9rem', marginBottom: '4px' }}><span style={{ color: 'var(--primary)' }}>4.</span> Check traffic</h3>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>Open a matching URL on your device and check Network Traffic. Apps that reject user-installed CAs or use certificate pinning may not work.</p>
                    </div>
                  </>
                )}
              </div>
            )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
