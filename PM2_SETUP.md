# PM2 Process Manager Setup

## Overview
This project uses PM2 to manage all services (server and UI) with proper process management, logging, and auto-restart capabilities.

## Files Created/Modified

### 1. `ecosystem.config.cjs`
PM2 configuration file that defines how each app should be run.

### 2. `package.json`
Added PM2 scripts:
- `npm run pm2:start` - Start all services with PM2
- `npm run pm2:stop` - Stop and remove all services from PM2
- `npm run pm2:restart` - Restart all services
- `npm run pm2:status` - Check status of all services

### 3. All `package.json` files updated with `"pm2": "^5.3.0"` in devDependencies

## Usage

### Start all services
```bash
npm run pm2:start
```

This will:
- Start the server (Node.js + tsx)
- Start the UI (Vite dev server)
- Save the process list to PM2
- Show running processes

### Stop all services (replaces taskkill)
```bash
npm run pm2:stop
```

This will:
- Gracefully stop all Node.js processes
- Remove apps from PM2 management
- Flush PM2 state

### Restart all services
```bash
npm run pm2:restart
```

### Check status
```bash
npm run pm2:status
```

## Configuration Details

The ecosystem config uses:
- **Server**: `node --import=tsx src/index.ts` for hot reloading with TypeScript
- **UI**: `npm run dev` (Vite's built-in dev server)
- Both apps run in fork mode (single instance for development)
- Logs are stored in `logs/` subdirectories of each app

## Logging

All logs are stored in:
- `apps/server/logs/`
- `apps/ui/logs/`

You can view logs with:
```bash
pm2 logs server --lines 50
pm2 logs ui --lines 50
```

## Why PM2?

PM2 provides:
- Process supervision (auto-restart on crash)
- Cluster mode for production scaling
- Load balancing
- Logging and monitoring
- Graceful shutdown (no taskkill needed)
- Zero-downtime deployments
