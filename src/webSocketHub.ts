import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';

type MessageHandler = (text: string) => void;

export class WebSocketHub {
  private clients = new Set<Socket>();
  private buffers = new Map<Socket, Buffer>();
  private onMessageHandler: MessageHandler | null = null;

  getClientCount(): number {
    return this.clients.size;
  }

  onMessage(handler: MessageHandler): void {
    this.onMessageHandler = handler;
  }

  handleUpgrade(request: IncomingMessage, socket: Socket): boolean {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/ws') return false;

    const key = request.headers['sec-websocket-key'];
    if (typeof key !== 'string') {
      socket.destroy();
      return true;
    }

    const accept = createHash('sha1')
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest('base64');

    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n'
    ].join('\r\n'));

    socket.setNoDelay(true);
    this.clients.add(socket);
    this.buffers.set(socket, Buffer.alloc(0));

    socket.on('data', (chunk) => this.handleData(socket, chunk));
    socket.on('close', () => this.remove(socket));
    socket.on('error', () => this.remove(socket));
    return true;
  }

  broadcast(payload: unknown): void {
    const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const frame = encodeTextFrame(text);
    for (const client of this.clients) {
      if (!client.destroyed && client.writable) client.write(frame);
    }
  }

  private handleData(socket: Socket, chunk: Buffer): void {
    const current = this.buffers.get(socket) ?? Buffer.alloc(0);
    let buffer = Buffer.concat([current, chunk]);

    while (buffer.length >= 2) {
      const firstByte = buffer[0];
      const opcode = firstByte & 0x0f;
      const masked = (buffer[1] & 0x80) === 0x80;
      let length = buffer[1] & 0x7f;
      let offset = 2;

      if (length === 126) {
        if (buffer.length < offset + 2) break;
        length = buffer.readUInt16BE(offset);
        offset += 2;
      } else if (length === 127) {
        if (buffer.length < offset + 8) break;
        const wideLength = buffer.readBigUInt64BE(offset);
        if (wideLength > BigInt(Number.MAX_SAFE_INTEGER)) {
          socket.destroy();
          return;
        }
        length = Number(wideLength);
        offset += 8;
      }

      const maskOffset = offset;
      if (masked) offset += 4;
      if (buffer.length < offset + length) break;

      let payload = buffer.subarray(offset, offset + length);
      if (masked) {
        const mask = buffer.subarray(maskOffset, maskOffset + 4);
        payload = Buffer.from(payload.map((byte, index) => byte ^ mask[index % 4]));
      }

      buffer = buffer.subarray(offset + length);

      if (opcode === 0x8) {
        socket.end(encodeCloseFrame());
        this.remove(socket);
        return;
      }
      if (opcode === 0x9) {
        socket.write(encodePongFrame(payload));
        continue;
      }
      if (opcode === 0x1) {
        this.onMessageHandler?.(payload.toString('utf8'));
      }
    }

    this.buffers.set(socket, buffer);
  }

  private remove(socket: Socket): void {
    this.clients.delete(socket);
    this.buffers.delete(socket);
  }
}

function encodeTextFrame(text: string): Buffer {
  return encodeFrame(0x1, Buffer.from(text, 'utf8'));
}

function encodeCloseFrame(): Buffer {
  return encodeFrame(0x8, Buffer.alloc(0));
}

function encodePongFrame(payload: Buffer): Buffer {
  return encodeFrame(0xA, payload);
}

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  if (payload.length < 126) {
    return Buffer.concat([Buffer.from([0x80 | opcode, payload.length]), payload]);
  }

  if (payload.length <= 0xffff) {
    const header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(payload.length, 2);
    return Buffer.concat([header, payload]);
  }

  const header = Buffer.alloc(10);
  header[0] = 0x80 | opcode;
  header[1] = 127;
  header.writeBigUInt64BE(BigInt(payload.length), 2);
  return Buffer.concat([header, payload]);
}
