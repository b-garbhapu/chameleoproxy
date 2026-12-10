import express from 'express';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';
import fs from 'fs';
import path from 'path';
import { startMockServer, startProxyServer } from './app';
import { setupRoutes } from './routes/index';
import { initDatabase, clearLogs } from './services/database';
import { setupWebSocket, broadcastConsoleLog } from './services/websocket';
import { initConsoleLogger } from './services/console-logger';

// Load root .env if variables are not already set in process.env
function loadEnvFile() {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env')
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const idx = line.indexOf('=');
        if (idx === -1) continue;
        const key = line.slice(0, idx).trim();
        let value = line.slice(idx + 1).trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = value;
        }
      }
      break;
    } catch {
      // Ignore .env read errors
    }
  }
}

loadEnvFile();

const PORT = process.env.PORT || 3456;
const PROXY_PORT = Number(process.env.PROXY_PORT || 3457);
const HOST = '0.0.0.0';

async function startServer() {
  initConsoleLogger(broadcastConsoleLog);

  // Initialize database first and clear previous session's network traffic logs
  await initDatabase();
  clearLogs();
  console.log('✅ Database initialized (network traffic logs cleared)');

  // Create Express app
  const expressApp = express();

  // Middleware
  expressApp.use(cors());
  expressApp.use(compression());
  expressApp.use(express.json({ limit: '50mb' }));
  expressApp.use(
    morgan(':method :url :status :response-time ms', {
      skip: (req) => (req.originalUrl || req.url || '').startsWith('/api/logs'),
      stream: {
        write: (message: string) => {
          const trimmed = message.trim();
          if (trimmed) console.log(`[API] ${trimmed}`);
        }
      }
    })
  );

  // Setup routes
  setupRoutes(expressApp);

  // Start HTTP API server and attach WebSocket
  const httpServer = await startMockServer(expressApp, PORT, HOST);
  setupWebSocket(httpServer);
  console.log(`✅ API & WebSocket server running on http://${HOST}:${PORT}`);

  // Start HTTP/HTTPS MITM proxy server for PAC traffic
  await startProxyServer(PROXY_PORT, HOST);

  return httpServer;
}

startServer().catch(console.error);
