#!/usr/bin/env node
const {
  getConfiguredApps,
  connectPm2,
  disconnectPm2,
  listProcesses,
  startApp,
  deleteApp,
  saveProcessList,
  toProcessMap,
  printSection,
  printTable
} = require('./pm2-helper.cjs');

async function main() {
  const apps = getConfiguredApps();
  await connectPm2();

  try {
    const before = toProcessMap(await listProcesses());
    const started = [];
    const alreadyRunning = [];
    const failed = [];

    for (const app of apps) {
      const existing = before.get(app.name);
      if (existing && existing.status === 'online') {
        alreadyRunning.push(`${app.name} (pid ${existing.pid})`);
        continue;
      }

      try {
        if (existing) {
          await deleteApp(app.name);
        }
        await startApp(app);
        started.push(app.name);
      } catch (err) {
        failed.push(`${app.name} (${err.message})`);
      }
    }

    const after = toProcessMap(await listProcesses());
    const verifiedStarted = [];
    for (const name of started) {
      const proc = after.get(name);
      if (proc && proc.status === 'online') {
        verifiedStarted.push(`${name} (pid ${proc.pid})`);
      } else {
        failed.push(`${name} (status: ${proc?.status || 'unknown'})`);
      }
    }

    await saveProcessList();

    console.log('\n=== PM2 Start Summary ===');
    printSection('Started', verifiedStarted);
    printSection('Already running', alreadyRunning);
    if (failed.length > 0) {
      printSection('Failed', failed);
    }
    printTable(apps, after);

    if (failed.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    disconnectPm2();
  }
}

main().catch((err) => {
  console.error('Error starting PM2 services:', err);
  process.exit(1);
});
