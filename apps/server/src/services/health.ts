import { isDatabaseConnected } from './database';

export interface ServiceHealthPayload {
  status: 'ok' | 'degraded';
  timestamp: string;
  services: {
    api: boolean;
    proxy: boolean;
    db: boolean;
    pac: boolean;
  };
}

let proxyRunning = false;
let onHealthChange: (() => void) | null = null;

export function setOnHealthChange(listener: () => void): void {
  onHealthChange = listener;
}

export function notifyHealthChange(): void {
  onHealthChange?.();
}

export function setProxyRunning(running: boolean): void {
  if (proxyRunning !== running) {
    proxyRunning = running;
    notifyHealthChange();
  }
}

export function isProxyRunning(): boolean {
  return proxyRunning;
}

export function getHealthStatus(): ServiceHealthPayload {
  const dbOk = isDatabaseConnected();
  const proxyOk = proxyRunning;
  return {
    status: dbOk && proxyOk ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    services: {
      api: true,
      proxy: proxyOk,
      db: dbOk,
      pac: dbOk
    }
  };
}
