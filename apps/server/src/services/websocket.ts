import { WebSocketServer, WebSocket } from 'ws';
import type http from 'http';
import { getRecentLogs, trimLogBodies } from './database';
import { getConsoleBuffer, getConsoleBufferLimit, type ConsoleLogEntry } from './console-logger';
import { getHealthStatus, setOnHealthChange } from './health';

const wssClients = new Set<WebSocket>();

export function setupWebSocket(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });
  setOnHealthChange(broadcastHealthStatus);

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    if (!reqUrl.startsWith('/ws')) {
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    wssClients.add(ws);
    console.log(`[WS] Client connected (total: ${wssClients.size})`);

    try {
      const logLimit = Number(process.env.LOG_LIMIT || 300) || 300;
      const recent = getRecentLogs(logLimit);
      ws.send(JSON.stringify({ type: 'init', data: recent }));
      ws.send(JSON.stringify({ type: 'console_init', data: getConsoleBuffer(), limit: getConsoleBufferLimit() }));
      ws.send(JSON.stringify({ type: 'health', data: getHealthStatus() }));
    } catch (err) {
      console.error('[WS] Failed to send initial logs:', err);
    }

    ws.on('close', () => {
      wssClients.delete(ws);
    });

    ws.on('error', () => {
      wssClients.delete(ws);
    });
  });

  return wss;
}

function broadcastPayload(payload: string): void {
  if (wssClients.size === 0) return;
  for (const client of wssClients) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(payload);
      } catch {
        // Ignore individual socket send errors
      }
    }
  }
}

export function broadcastLog(logEntry: any): void {
  if (wssClients.size === 0) return;
  const trimmed = trimLogBodies(logEntry);
  broadcastPayload(JSON.stringify({ type: 'log', data: trimmed }));
}

export function broadcastTrafficDeleted(deleteThroughId: number): void {
  broadcastPayload(JSON.stringify({ type: 'traffic_clear', data: { deleteThroughId } }));
}

export function broadcastConsoleLog(entry: ConsoleLogEntry): void {
  if (wssClients.size === 0) return;
  broadcastPayload(JSON.stringify({ type: 'console_log', data: entry }));
}

export function broadcastHealthStatus(): void {
  if (wssClients.size === 0) return;
  broadcastPayload(JSON.stringify({ type: 'health', data: getHealthStatus() }));
}
