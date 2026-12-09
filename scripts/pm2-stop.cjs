#!/usr/bin/env node
const {
  getConfiguredApps,
  connectPm2,
  disconnectPm2,
  listProcesses,
  stopApp,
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
    const stopped = [];
    const alreadyStopped = [];
    const failed = [];

    for (const app of apps) {
      const existing = before.get(app.name);
      if (!existing) {
        alreadyStopped.push(`${app.name} (not registered)`);
        continue;
      }

      try {
        if (existing.status === 'online' || existing.status === 'launching') {
          await stopApp(app.name);
          stopped.push(`${app.name} (was ${existing.status})`);
        } else {
          alreadyStopped.push(`${app.name} (was ${existing.status})`);
        }
        await deleteApp(app.name);
      } catch (err) {
        failed.push(`${app.name} (${err.message})`);
      }
    }

    const after = toProcessMap(await listProcesses());
    await saveProcessList();

    console.log('\n=== PM2 Stop Summary ===');
    printSection('Stopped & removed', stopped);
    printSection('Already stopped / not running', alreadyStopped);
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
  console.error('Error stopping PM2 services:', err);
  process.exit(1);
});
