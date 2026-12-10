const pm2 = require('pm2');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ECOSYSTEM_PATH = path.join(ROOT_DIR, 'ecosystem.config.cjs');

function getConfiguredApps() {
  const config = require(ECOSYSTEM_PATH);
  return config.apps || [];
}

function connectPm2() {
  return new Promise((resolve, reject) => {
    pm2.connect((err) => (err ? reject(err) : resolve()));
  });
}

function disconnectPm2() {
  pm2.disconnect();
}

function listProcesses() {
  return new Promise((resolve, reject) => {
    pm2.list((err, list) => (err ? reject(err) : resolve(list || [])));
  });
}

function startApp(appConfig) {
  return new Promise((resolve, reject) => {
    pm2.start(
      {
        ...appConfig,
        cwd: path.resolve(ROOT_DIR, appConfig.cwd || '.'),
        windowsHide: true
      },
      (err) => (err ? reject(err) : resolve())
    );
  });
}

function restartApp(appConfig) {
  return new Promise((resolve, reject) => {
    pm2.restart(
      {
        ...appConfig,
        cwd: path.resolve(ROOT_DIR, appConfig.cwd || '.'),
        windowsHide: true
      },
      (err) => (err ? reject(err) : resolve())
    );
  });
}

function stopApp(name) {
  return new Promise((resolve, reject) => {
    pm2.stop(name, (err) => (err ? reject(err) : resolve()));
  });
}

function deleteApp(name) {
  return new Promise((resolve, reject) => {
    pm2.delete(name, (err) => (err ? reject(err) : resolve()));
  });
}

function saveProcessList() {
  return new Promise((resolve) => {
    pm2.dump(() => resolve());
  });
}

function toProcessMap(list) {
  const map = new Map();
  for (const proc of list) {
    if (proc && proc.name) {
      map.set(proc.name, {
        name: proc.name,
        status: proc.pm2_env?.status || 'unknown',
        pid: proc.pid || null,
        restarts: proc.pm2_env?.restart_time ?? 0
      });
    }
  }
  return map;
}

function printSection(label, items) {
  console.log(`  ${label}: ${items.length > 0 ? items.join(', ') : 'none'}`);
}

function printTable(apps, procMap) {
  console.log('  Services:');
  for (const app of apps) {
    const proc = procMap.get(app.name);
    if (!proc) {
      console.log(`    - ${app.name.padEnd(10)} not registered`);
    } else {
      const pidLabel = proc.pid ? `pid ${proc.pid}` : 'no pid';
      console.log(
        `    - ${app.name.padEnd(10)} ${proc.status.padEnd(10)} (${pidLabel}, restarts: ${proc.restarts})`
      );
    }
  }
  console.log('');
}

module.exports = {
  getConfiguredApps,
  connectPm2,
  disconnectPm2,
  listProcesses,
  startApp,
  restartApp,
  stopApp,
  deleteApp,
  saveProcessList,
  toProcessMap,
  printSection,
  printTable
};
