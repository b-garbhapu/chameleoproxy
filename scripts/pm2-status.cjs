#!/usr/bin/env node
const {
  getConfiguredApps,
  connectPm2,
  disconnectPm2,
  listProcesses,
  toProcessMap,
  printSection,
  printTable
} = require('./pm2-helper.cjs');

async function main() {
  const apps = getConfiguredApps();
  await connectPm2();

  try {
    const current = toProcessMap(await listProcesses());
    const running = [];
    const stoppedOrErrored = [];
    const notRegistered = [];

    for (const app of apps) {
      const proc = current.get(app.name);
      if (!proc) {
        notRegistered.push(app.name);
      } else if (proc.status === 'online') {
        running.push(`${app.name} (pid ${proc.pid}, restarts: ${proc.restarts})`);
      } else {
        stoppedOrErrored.push(`${app.name} (${proc.status}, restarts: ${proc.restarts})`);
      }
    }

    console.log('\n=== PM2 Status Summary ===');
    printSection('Running', running);
    printSection('Stopped / Errored', stoppedOrErrored);
    printSection('Not registered', notRegistered);
    printTable(apps, current);
  } finally {
    disconnectPm2();
  }
}

main().catch((err) => {
  console.error('Error checking PM2 status:', err);
  process.exit(1);
});
