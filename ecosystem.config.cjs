const fs = require('fs');
const path = require('path');

function loadRootEnv() {
  const envPath = path.join(__dirname, '.env');
  const values = {};
  if (!fs.existsSync(envPath)) return values;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    values[key] = val;
  }
  return values;
}

const fileEnv = loadRootEnv();
const UI_PORT = process.env.UI_PORT || fileEnv.UI_PORT || '3000';
const SERVER_PORT = process.env.PORT || fileEnv.PORT || '3456';
const PROXY_PORT = process.env.PROXY_PORT || fileEnv.PROXY_PORT || '3457';
const LOG_LIMIT = process.env.LOG_LIMIT || fileEnv.LOG_LIMIT || '100';

module.exports = {
  apps: [
    {
      name: "server",
      cwd: "./apps/server",
      script: "node",
      args: "--import=tsx src/index.ts",
      instances: 1,
      exec_mode: "fork",
      windowsHide: true,
      autorestart: true,
      max_restarts: 10,
      min_uptime: "5s",
      restart_delay: 2000,
      env: {
        NODE_ENV: "development",
        PORT: SERVER_PORT,
        PROXY_PORT: PROXY_PORT,
        UI_PORT: UI_PORT,
        LOG_LIMIT: LOG_LIMIT
      },
      error_file: "./logs/server-error.log",
      out_file: "./logs/server-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      max_memory_restart: "500M"
    },
    {
      name: "ui",
      cwd: "./apps/ui",
      script: "node",
      args: `../../node_modules/vite/bin/vite.js --host 0.0.0.0 --port ${UI_PORT}`,
      instances: 1,
      exec_mode: "fork",
      windowsHide: true,
      autorestart: true,
      max_restarts: 10,
      min_uptime: "5s",
      restart_delay: 2000,
      env: {
        NODE_ENV: "development",
        UI_PORT: UI_PORT,
        PORT: SERVER_PORT,
        VITE_LOG_LIMIT: LOG_LIMIT
      },
      error_file: "./logs/ui-error.log",
      out_file: "./logs/ui-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      max_memory_restart: "500M"
    }
  ]
};
