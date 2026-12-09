#!/usr/bin/env node
const {
  getConfiguredApps,
  connectPm2,
  disconnectPm2,
  listProcesses,
  startApp,
  restartApp,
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
    const restarted = [];
    const started = [];
    const failed = [];

    for (const app of apps) {
      const existing = before.get(app.name);
      try {
        if (existing && existing.status === 'online') {
          await restartApp(app.name);
          restarted.push({ name: app.name, prevStatus: existing.status });
        } else if (existing) {
          await deleteApp(app.name);
          await startApp(app);
          restarted.push({ name: app.name, prevStatus: existing.status });
        } else {
          await startApp(app);
          started.push(app.name);
        }
      } catch (err) {
        failed.push(`${app.name} (${err.message})`);
      }
    }

    const after = toProcessMap(await listProcesses());
    const restartedLabels = [];
    for (const item of restarted) {
      const proc = after.get(item.name);
      if (proc && proc.status === 'online') {
        restartedLabels.push(`${item.name} (was ${item.prevStatus} -> online, pid ${proc.pid})`);
      } else {
        failed.push(`${item.name} (status: ${proc?.status || 'unknown'})`);
      }
    }

    const startedLabels = [];
    for (const name of started) {
      const proc = after.get(name);
      if (proc && proc.status === 'online') {
        startedLabels.push(`${name} (pid ${proc.pid})`);
      } else {
        failed.push(`${name} (status: ${proc?.status || 'unknown'})`);
      }
    }

    await saveProcessList();

    console.log('\n=== PM2 Restart Summary ===');
    printSection('Restarted', restartedLabels);
    printSection('Started (was not running)', startedLabels);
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
  console.error('Error restarting PM2 services:', err);
  process.exit(1);
});
