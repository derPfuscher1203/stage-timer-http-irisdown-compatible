import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnection, type Socket } from 'node:net';
import { DEFAULT_CONFIG } from '../src/config.js';
import { companionStatusLine, executeCommandLine } from '../src/protocol.js';
import { TimerController } from '../src/timer.js';
import { IrisdownTcpServer } from '../src/tcpServer.js';

test('VERSION returns a Companion-compatible Irisdown version', () => {
  const timer = new TimerController(structuredClone(DEFAULT_CONFIG));
  const result = executeCommandLine(timer, 'VERSION');

  assert.deepEqual(result.responseLines, ['VERSION 2.0.9.4']);
});

test('extended update format contains TIME, STATE, DISPLAY and MESSAGE', () => {
  const timer = new TimerController(structuredClone(DEFAULT_CONFIG));
  executeCommandLine(timer, 'RESET 00:05:00');
  executeCommandLine(timer, 'GO');

  const line = companionStatusLine(timer.getSnapshot());

  assert.match(line, /^TIME=\+00:05:00&STATE=PLAYING&DISPLAY=TIMER&MESSAGE=FALSE$/);
});

test('all required Companion commands are accepted', () => {
  const timer = new TimerController(structuredClone(DEFAULT_CONFIG));
  const commands = [
    'UPDATES ON',
    'UPDATEMODE 2',
    'GO',
    'PAUSE',
    'TOGGLEPAUSE',
    'RESET',
    'RESET 10',
    'RESET 01:30',
    'RESET 00:05:00',
    'JOG 1',
    'JOG -1',
    'MESSAGE "Hallo Bühne"',
    'MESSAGE CLEAR',
    'DISPLAY TIMER',
    'DISPLAY CLOCK',
    'DISPLAY BLACK',
    'DISPLAY TEST'
  ];

  for (const command of commands) {
    assert.equal(executeCommandLine(timer, command).ok, true, command);
  }
});

test('TCP server speaks the line-based Irisdown protocol with CRLF', async () => {
  const timer = new TimerController(structuredClone(DEFAULT_CONFIG));
  const server = new IrisdownTcpServer(timer);
  const address = await server.start('127.0.0.1', 0);
  const socket = createConnection({ host: '127.0.0.1', port: address.port });

  try {
    socket.setEncoding('utf8');
    await once(socket, 'connect');

    socket.write('VERSION\r\n', 'utf8');
    assert.equal(await readLine(socket), 'VERSION 2.0.9.4');

    socket.write('UPDATES ON\r\nUPDATEMODE 2\r\nRESET 00:05:00\r\nGO\r\n', 'utf8');
    const updates = await readUntil(socket, (line) => line.includes('STATE=PLAYING'));
    assert.ok(updates.some((line) => line.includes('TIME=+00:05:00')));
    assert.ok(updates.some((line) => line.includes('DISPLAY=TIMER')));

    socket.write('MESSAGE "Café déjà vu äöü"\r\n', 'utf8');
    const messageLine = await readUntil(socket, (line) => line.includes('MESSAGE=TRUE'));
    assert.ok(messageLine.at(-1)?.includes('MESSAGE=TRUE'));
    assert.equal(timer.getSnapshot().message.text, 'Café déjà vu äöü');
  } finally {
    socket.destroy();
    await server.stop();
  }
});

function once(socket: Socket, event: 'connect'): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once(event, () => resolve());
    socket.once('error', reject);
  });
}

function readLine(socket: Socket): Promise<string> {
  return readUntil(socket, () => true).then((lines) => lines[0]);
}

function readUntil(socket: Socket, predicate: (line: string) => boolean): Promise<string[]> {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const lines: string[] = [];
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for TCP line. Got: ${lines.join(' | ')}`));
    }, 1500);

    const onData = (chunk: string) => {
      buffer += chunk;
      let index = buffer.search(/\r?\n/);
      while (index !== -1) {
        const line = buffer.slice(0, index).replace(/\r$/, '');
        const newline = buffer.slice(index).match(/^\r?\n/)?.[0] ?? '\n';
        buffer = buffer.slice(index + newline.length);
        lines.push(line);
        if (predicate(line)) {
          cleanup();
          resolve(lines);
          return;
        }
        index = buffer.search(/\r?\n/);
      }
    };

    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };

    const cleanup = () => {
      clearTimeout(timeout);
      socket.off('data', onData);
      socket.off('error', onError);
    };

    socket.on('data', onData);
    socket.on('error', onError);
  });
}
