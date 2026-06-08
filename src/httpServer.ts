import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { extname, resolve } from 'node:path';
import { hostname, networkInterfaces } from 'node:os';
import type { AppConfig, DisplayBackgroundMode, ServerInfo, TimerPreset } from './types.js';
import type { TimerController } from './timer.js';
import { buildHttpCommandLine, executeCommandLine } from './protocol.js';
import { parseDurationInput } from './time.js';
import { WebSocketHub } from './webSocketHub.js';

export class StageHttpServer {
  private readonly server: Server;
  private readonly ws = new WebSocketHub();
  private readonly publicDir = resolve('public');
  private updateInterval: NodeJS.Timeout | null = null;
  private lastBroadcast = '';

  constructor(
    private readonly timer: TimerController,
    private readonly config: AppConfig,
    private readonly getCompanionClientCount: () => number = () => 0,
    private readonly persistConfig: (config: AppConfig) => void = () => {}
  ) {
    this.server = createServer((request, response) => {
      void this.handleRequest(request, response);
    });
    this.server.on('upgrade', (request, socket) => {
      if (!this.ws.handleUpgrade(request, socket as Socket)) socket.destroy();
    });
    this.ws.onMessage((text) => this.handleWebSocketMessage(text));
    this.timer.on('change', () => this.broadcastState(true));
  }

  async start(host: string, port: number): Promise<AddressInfo> {
    await new Promise<void>((resolveStart, rejectStart) => {
      this.server.once('error', rejectStart);
      this.server.listen(port, host, () => {
        this.server.off('error', rejectStart);
        resolveStart();
      });
    });

    this.updateInterval = setInterval(() => this.broadcastState(false), 250);
    return this.server.address() as AddressInfo;
  }

  async stop(): Promise<void> {
    if (this.updateInterval) clearInterval(this.updateInterval);
    await new Promise<void>((resolveStop, rejectStop) => {
      this.server.close((error) => (error ? rejectStop(error) : resolveStop()));
    });
  }

  getServerInfo(): ServerInfo {
    return {
      hostname: hostname(),
      addresses: getLocalIPv4Addresses(),
      companionClients: this.getCompanionClientCount(),
      webClients: this.ws.getClientCount()
    };
  }

  private async handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://localhost');
    setCorsHeaders(response);

    if (request.method === 'OPTIONS') {
      response.writeHead(204);
      response.end();
      return;
    }

    if (request.method === 'GET' && url.pathname === '/health') {
      this.sendJson(response, 200, { ok: true, version: this.timer.getSnapshot().version });
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/state') {
      this.sendJson(response, 200, this.timer.getSnapshot(this.getServerInfo()));
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/config') {
      this.sendJson(response, 200, this.config);
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/command') {
      await this.handleApiCommand(request, response);
      return;
    }

    if ((request.method === 'POST' || request.method === 'PATCH') && url.pathname === '/api/config') {
      await this.handleConfigPatch(request, response);
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/presets') {
      await this.handlePresetCreate(request, response);
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      this.sendJson(response, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    await this.serveStaticRoute(url.pathname, request, response);
  }

  private async handleApiCommand(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const body = await readBody(request);
      const payload = body ? JSON.parse(body) as { command?: string; value?: unknown } : {};
      if (!payload.command) {
        this.sendJson(response, 400, { ok: false, error: 'Missing command' });
        return;
      }

      const line = buildHttpCommandLine(payload.command, payload.value);
      const result = executeCommandLine(this.timer, line);
      const status = result.ok ? 200 : 400;
      this.sendJson(response, status, {
        ok: result.ok,
        error: result.error,
        responses: result.responseLines,
        state: this.timer.getSnapshot(this.getServerInfo())
      });
    } catch (error) {
      this.sendJson(response, 400, {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid request'
      });
    }
  }

  private async handleConfigPatch(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const body = await readBody(request);
      const payload = JSON.parse(body) as { display?: Partial<AppConfig['display']> };
      if (!payload.display) {
        this.sendJson(response, 400, { ok: false, error: 'Missing display config' });
        return;
      }

      applyDisplayPatch(this.config, payload.display);
      this.persistConfig(this.config);
      this.timer.notifyConfigChanged();
      this.sendJson(response, 200, { ok: true, config: this.config, state: this.timer.getSnapshot(this.getServerInfo()) });
    } catch (error) {
      this.sendJson(response, 400, {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid config request'
      });
    }
  }

  private async handlePresetCreate(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      const body = await readBody(request);
      const payload = JSON.parse(body) as Partial<TimerPreset>;
      const requestedLabel = String(payload.label ?? '').trim();
      const duration = String(payload.duration ?? '').trim();
      const seconds = parseDurationInput(duration);

      if (seconds === null) {
        this.sendJson(response, 400, { ok: false, error: 'A valid preset duration is required' });
        return;
      }

      const label = requestedLabel || presetLabelFromSeconds(seconds);
      const preset = { label, duration: secondsToDuration(seconds) };
      this.config.display.presets = [
        ...this.config.display.presets.filter((existing) => existing.label !== label),
        preset
      ];
      this.persistConfig(this.config);
      this.timer.notifyConfigChanged();
      this.sendJson(response, 200, { ok: true, preset, config: this.config, state: this.timer.getSnapshot(this.getServerInfo()) });
    } catch (error) {
      this.sendJson(response, 400, {
        ok: false,
        error: error instanceof Error ? error.message : 'Invalid preset request'
      });
    }
  }

  private async serveStaticRoute(pathname: string, request: IncomingMessage, response: ServerResponse): Promise<void> {
    const routeMap: Record<string, string> = {
      '/': 'timer.html',
      '/timer': 'timer.html',
      '/clock': 'clock.html',
      '/operator': 'operator.html',
      '/styles.css': 'styles.css',
      '/display.js': 'display.js',
      '/operator.js': 'operator.js'
    };

    const fileName = routeMap[pathname];
    if (!fileName) {
      this.sendJson(response, 404, { ok: false, error: 'Not found' });
      return;
    }

    const filePath = resolve(this.publicDir, fileName);
    if (!filePath.startsWith(this.publicDir) || !existsSync(filePath) || !statSync(filePath).isFile()) {
      this.sendJson(response, 404, { ok: false, error: 'Not found' });
      return;
    }

    response.writeHead(200, {
      'Content-Type': mimeType(filePath),
      'Cache-Control': 'no-store'
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(filePath).pipe(response);
  }

  private sendJson(response: ServerResponse, status: number, value: unknown): void {
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    response.end(`${JSON.stringify(value)}\n`, 'utf8');
  }

  private broadcastState(force: boolean): void {
    const snapshot = this.timer.getSnapshot(this.getServerInfo());
    const serialized = JSON.stringify(snapshot);
    if (!force && serialized === this.lastBroadcast) return;
    this.lastBroadcast = serialized;
    this.ws.broadcast(snapshot);
  }

  private handleWebSocketMessage(text: string): void {
    try {
      const payload = JSON.parse(text) as { command?: string; value?: unknown };
      if (!payload.command) return;
      executeCommandLine(this.timer, buildHttpCommandLine(payload.command, payload.value));
    } catch {
      // Browser clients are not required to send commands; malformed frames are ignored.
    }
  }
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let totalLength = 0;

    request.on('data', (chunk: Buffer) => {
      totalLength += chunk.length;
      if (totalLength > 64 * 1024) {
        rejectBody(new Error('Request body too large'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    request.on('error', rejectBody);
  });
}

function setCorsHeaders(response: ServerResponse): void {
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function mimeType(filePath: string): string {
  switch (extname(filePath)) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
      return 'text/javascript; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function getLocalIPv4Addresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((interfaces) => interfaces ?? [])
    .filter((entry) => entry.family === 'IPv4' && !entry.internal)
    .map((entry) => entry.address);
}

function applyDisplayPatch(config: AppConfig, patch: Partial<AppConfig['display']>): void {
  if (typeof patch.title === 'string') {
    config.display.title = patch.title.trim() || 'Stage Timer';
  }
  if (typeof patch.next === 'string') {
    config.display.next = patch.next.trim();
  }
  if (typeof patch.showProgressBar === 'boolean') {
    config.display.showProgressBar = patch.showProgressBar;
  }
  if (typeof patch.showTitle === 'boolean') {
    config.display.showTitle = patch.showTitle;
  }
  if (typeof patch.showSign === 'boolean') {
    config.display.showSign = patch.showSign;
  }
  if (typeof patch.hideZeroHours === 'boolean') {
    config.display.hideZeroHours = patch.hideZeroHours;
  }
  if (patch.clockFormat === '24' || patch.clockFormat === '12') {
    config.display.clockFormat = patch.clockFormat;
  }
  if (typeof patch.warningThresholdPercent === 'number') {
    config.display.warningThresholdPercent = clampPercent(patch.warningThresholdPercent);
  }
  if (typeof patch.dangerThresholdPercent === 'number') {
    config.display.dangerThresholdPercent = clampPercent(patch.dangerThresholdPercent);
  }
  if (patch.background) {
    const mode = patch.background.mode;
    if (mode && isBackgroundMode(mode)) config.display.background.mode = normalizeBackgroundMode(mode);
    if (typeof patch.background.color === 'string' && isHexColor(patch.background.color)) {
      config.display.background.color = patch.background.color;
    }
    if (typeof patch.background.alpha === 'number') {
      config.display.background.alpha = Math.min(1, Math.max(0, patch.background.alpha));
    }
  }
  if (patch.testPattern) {
    if (typeof patch.testPattern.borderWidth === 'number') {
      config.display.testPattern.borderWidth = Math.max(0, Math.min(80, Math.round(patch.testPattern.borderWidth)));
    }
    if (typeof patch.testPattern.borderColor === 'string' && isHexColor(patch.testPattern.borderColor)) {
      config.display.testPattern.borderColor = patch.testPattern.borderColor;
    }
  }
  if (patch.colors) {
    for (const key of ['playing', 'paused', 'stopped', 'warning', 'danger', 'overrun'] as const) {
      if (typeof patch.colors[key] === 'string' && isHexColor(patch.colors[key])) {
        config.display.colors[key] = patch.colors[key];
      }
    }
  }
  if (Array.isArray(patch.presets)) {
    config.display.presets = patch.presets
      .filter((preset) => preset.label && preset.duration && parseDurationInput(preset.duration) !== null)
      .map((preset) => ({ label: preset.label, duration: preset.duration }));
  }

  if (config.display.warningThresholdPercent > config.display.dangerThresholdPercent) {
    config.display.warningThresholdPercent = config.display.dangerThresholdPercent;
  }
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isBackgroundMode(value: string): value is DisplayBackgroundMode | 'alpha' | 'color' {
  return value === 'gradient' || value === 'black' || value === 'user' || value === 'alpha' || value === 'color';
}

function normalizeBackgroundMode(value: DisplayBackgroundMode | 'alpha' | 'color'): DisplayBackgroundMode {
  if (value === 'black') return 'black';
  if (value === 'alpha' || value === 'color' || value === 'user') return 'user';
  return 'gradient';
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function secondsToDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}

function presetLabelFromSeconds(totalSeconds: number): string {
  if (totalSeconds % 3600 === 0 && totalSeconds >= 3600) {
    const hours = totalSeconds / 3600;
    return `${hours} ${hours === 1 ? 'Hour' : 'Hours'}`;
  }
  if (totalSeconds % 60 === 0) {
    return `${totalSeconds / 60} Min`;
  }
  return secondsToDuration(totalSeconds);
}
