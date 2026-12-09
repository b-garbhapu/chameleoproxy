# PM2 Usage for ChameleoProxy

## Starting the Apps

To start both server and UI apps using PM2:

```bash
npm run pm2:start
```

To stop all apps:

```bash
npm run pm2:stop
```

To restart all apps:

```bash
npm run pm2:restart
```

To check status:

```bash
npm run pm2:status
# or
pm2 list
```

## Ports

- **UI (Vite dev server)**: `http://localhost:3000/`
- **Server (Express/Mockttp)**: `http://localhost:3456/`
- **API Docs**: `http://localhost:3456/api`
- **Health Check**: `http://localhost:3456/health`

## Architecture

This is a monorepo with two apps:

1. **Server** (`apps/server`): Express server running on port 3456 that handles API requests and mocks other services.

2. **UI** (`apps/ui`): React + Vite frontend application running on port 3000. The UI proxies `/api` and `/health` requests to the server at `http://localhost:3456`.

## Windows Setup Notes

On Windows, PM2 uses PowerShell to run the Vite dev server because of how npm scripts work with Windows batch files. The ecosystem config uses:

```javascript
script: "powershell.exe",
args: "-Command \"& './node_modules/.bin/vite.js' --host 0.0.0.0 --port 3000\" -NoExit"
```

This avoids issues with `npm run dev` on Windows.

## Logs

- Server logs: `apps/server/logs/`
- UI logs: `apps/ui/logs/`

To view live logs:

```bash
pm2 logs server --lines 50
pm2 logs ui --lines 50
```
