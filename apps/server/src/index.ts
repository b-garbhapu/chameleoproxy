import './load-env.js';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import morgan from 'morgan';
import { startMockServer, startProxyServer } from './app';
import { setupRoutes } from './routes/index';
import { initDatabase, deleteLogs } from './services/database';
import { setupWebSocket, broadcastConsoleLog } from './services/websocket';
import { initConsoleLogger } from './services/console-logger';
import { loadCertificateAuthority } from './services/ca';

const PORT = process.env.PORT || 3456;
const PROXY_PORT = Number(process.env.PROXY_PORT || 3457);
const HOST = '0.0.0.0';

async function startServer() {
  initConsoleLogger(broadcastConsoleLog);

  // Initialize database first and clear previous session's network traffic logs
  await initDatabase();
  deleteLogs();
  console.log('✅ Database initialized (network traffic logs cleared)');
  const ca = await loadCertificateAuthority();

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
  setupRoutes(expressApp, ca);

  // Start HTTP API server and attach WebSocket
  const httpServer = await startMockServer(expressApp, PORT, HOST);
  setupWebSocket(httpServer);
  console.log(`✅ API & WebSocket server running on http://${HOST}:${PORT}`);

  // Start HTTP/HTTPS MITM proxy server for PAC traffic
  await startProxyServer(PROXY_PORT, HOST, ca);

  return httpServer;
}

startServer().catch((error) => {
  console.error('Server startup failed:', error);
  process.exitCode = 1;
});
