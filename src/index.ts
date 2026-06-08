import { loadOrCreateConfig, saveConfig } from './config.js';
import { readPersistedState, writePersistedState } from './persistence.js';
import { StageHttpServer } from './httpServer.js';
import { TimerController } from './timer.js';
import { IrisdownTcpServer } from './tcpServer.js';

const configPath = process.argv[2] ?? 'config.json';
const config = loadOrCreateConfig(configPath);
const persistedState = config.timer.restoreState ? readPersistedState() : null;
const timer = new TimerController(config, undefined, persistedState);

let httpServer: StageHttpServer;
let tcpServer: IrisdownTcpServer;

tcpServer = new IrisdownTcpServer(timer, () => httpServer?.getServerInfo() ?? {});
httpServer = new StageHttpServer(timer, config, () => tcpServer.getClientCount(), (nextConfig) => saveConfig(nextConfig, configPath));

if (config.timer.restoreState) {
  timer.on('change', () => writePersistedState(timer.toPersistedState()));
}

const persistInterval = config.timer.restoreState
  ? setInterval(() => writePersistedState(timer.toPersistedState()), 5000)
  : null;

const httpAddress = await httpServer.start(config.server.host, config.server.httpPort);
const tcpAddress = await tcpServer.start(config.server.host, config.server.tcpPort);

console.log(`Stage Timer HTTP/Irisdown compatible ${timer.getSnapshot().version}`);
console.log(`HTTP display: http://localhost:${httpAddress.port}/timer`);
console.log(`Operator UI:   http://localhost:${httpAddress.port}/operator`);
console.log(`TCP control:   ${tcpAddress.address}:${tcpAddress.port}`);

const shutdown = async (): Promise<void> => {
  if (persistInterval) clearInterval(persistInterval);
  if (config.timer.restoreState) writePersistedState(timer.toPersistedState());
  await Promise.allSettled([
    httpServer.stop(),
    tcpServer.stop()
  ]);
  process.exit(0);
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
