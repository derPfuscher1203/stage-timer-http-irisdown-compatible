import { createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { TimerController } from './timer.js';
import { companionStatusLine, executeCommandLine } from './protocol.js';
import type { ServerInfo } from './types.js';

interface TcpClient {
  id: number;
  socket: Socket;
  buffer: string;
  updatesEnabled: boolean;
  updateMode: number;
  lastStatusLine: string;
}

export class IrisdownTcpServer {
  private server: Server;
  private clients = new Map<number, TcpClient>();
  private nextClientId = 1;
  private updateInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly timer: TimerController,
    private readonly getServerInfo: () => Partial<ServerInfo> = () => ({})
  ) {
    this.server = createServer((socket) => this.handleConnection(socket));
    this.timer.on('change', () => this.broadcastStatus(true));
  }

  async start(host: string, port: number): Promise<AddressInfo> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, host, () => {
        this.server.off('error', reject);
        resolve();
      });
    });

    this.updateInterval = setInterval(() => this.broadcastStatus(false), 250);
    return this.server.address() as AddressInfo;
  }

  async stop(): Promise<void> {
    if (this.updateInterval) clearInterval(this.updateInterval);
    for (const client of this.clients.values()) client.socket.destroy();
    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  getClientCount(): number {
    return this.clients.size;
  }

  private handleConnection(socket: Socket): void {
    const client: TcpClient = {
      id: this.nextClientId++,
      socket,
      buffer: '',
      updatesEnabled: false,
      updateMode: 1,
      lastStatusLine: ''
    };

    socket.setEncoding('utf8');
    socket.setNoDelay(true);
    this.clients.set(client.id, client);

    socket.on('data', (chunk) => this.handleData(client, chunk));
    socket.on('close', () => this.clients.delete(client.id));
    socket.on('error', () => this.clients.delete(client.id));
  }

  private handleData(client: TcpClient, chunk: Buffer | string): void {
    client.buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    let newlineIndex = client.buffer.search(/\r?\n/);

    while (newlineIndex !== -1) {
      const line = client.buffer.slice(0, newlineIndex).replace(/\r$/, '');
      const newlineMatch = client.buffer.slice(newlineIndex).match(/^\r?\n/);
      client.buffer = client.buffer.slice(newlineIndex + (newlineMatch?.[0].length ?? 1));
      this.handleLine(client, line);
      newlineIndex = client.buffer.search(/\r?\n/);
    }
  }

  private handleLine(client: TcpClient, line: string): void {
    const upperLine = line.trim().toUpperCase();

    if (upperLine === 'UPDATES ON') {
      client.updatesEnabled = true;
      this.sendStatus(client, true);
      return;
    }

    if (upperLine.startsWith('UPDATEMODE')) {
      const [, mode] = upperLine.split(/\s+/, 2);
      client.updateMode = Number(mode) || 1;
      this.sendStatus(client, true);
      return;
    }

    const result = executeCommandLine(this.timer, line);
    for (const responseLine of result.responseLines) this.writeLine(client, responseLine);
    if (!result.ok && result.error) this.writeLine(client, `ERROR ${result.error}`);
    if (result.changed) this.broadcastStatus(true);
  }

  private broadcastStatus(force: boolean): void {
    for (const client of this.clients.values()) {
      if (client.updatesEnabled) this.sendStatus(client, force);
    }
  }

  private sendStatus(client: TcpClient, force: boolean): void {
    const line = companionStatusLine(this.timer.getSnapshot(this.getServerInfo()));
    if (!force && line === client.lastStatusLine) return;
    client.lastStatusLine = line;
    this.writeLine(client, line);
  }

  private writeLine(client: TcpClient, line: string): void {
    if (client.socket.destroyed) return;
    client.socket.write(`${line}\r\n`, 'utf8');
  }
}
