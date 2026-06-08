import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config.js';
import { StageHttpServer } from '../src/httpServer.js';
import { TimerController } from '../src/timer.js';

test('HTTP API exposes health and state', async () => {
  const timer = new TimerController(structuredClone(DEFAULT_CONFIG));
  const server = new StageHttpServer(timer, structuredClone(DEFAULT_CONFIG));
  const address = await server.start('127.0.0.1', 0);

  try {
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const health = await fetchJson(`${baseUrl}/health`);
    assert.deepEqual(health, { ok: true, version: '0.1.0' });

    const state = await fetchJson(`${baseUrl}/api/state`);
    assert.equal(state.time, '+00:05:00');
    assert.equal(state.state, 'STOPPED');
    assert.equal(state.display, 'TIMER');
  } finally {
    await server.stop();
  }
});

test('HTTP /api/command accepts all TCP commands', async () => {
  const timer = new TimerController(structuredClone(DEFAULT_CONFIG));
  const server = new StageHttpServer(timer, structuredClone(DEFAULT_CONFIG));
  const address = await server.start('127.0.0.1', 0);

  try {
    const baseUrl = `http://127.0.0.1:${address.port}`;

    let response = await postCommand(baseUrl, { command: 'RESET', value: '00:05:00' });
    assert.equal(response.ok, true);
    assert.equal(response.state.durationSeconds, 300);

    response = await postCommand(baseUrl, { command: 'MESSAGE', value: 'Töne, Grüße, déjà vu' });
    assert.equal(response.ok, true);
    assert.equal(response.state.message.active, true);
    assert.equal(response.state.message.text, 'Töne, Grüße, déjà vu');

    response = await postCommand(baseUrl, { command: 'DISPLAY', value: 'BLACK' });
    assert.equal(response.ok, true);
    assert.equal(response.state.display, 'BLACK');

    response = await postCommand(baseUrl, { command: 'MESSAGE', value: 'CLEAR' });
    assert.equal(response.ok, true);
    assert.equal(response.state.message.active, false);
  } finally {
    await server.stop();
  }
});

test('HTTP config API updates display options and stores operator presets', async () => {
  const config = structuredClone(DEFAULT_CONFIG);
  const timer = new TimerController(config);
  const server = new StageHttpServer(timer, config);
  const address = await server.start('127.0.0.1', 0);

  try {
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const configResponse = await fetch(`${baseUrl}/api/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        display: {
          title: 'Custom Title',
          showProgressBar: false,
          showTitle: true,
          showSign: false,
          hideZeroHours: true,
          clockFormat: '12',
          warningThresholdPercent: 75,
          dangerThresholdPercent: 90,
          background: { mode: 'user', color: '#123456', alpha: 0.5 },
          testPattern: { borderWidth: 9, borderColor: '#00ff00' },
          colors: { warning: '#ff8800', danger: '#ff0000' }
        }
      })
    });
    assert.equal(configResponse.ok, true);
    const configPayload = await configResponse.json();
    assert.equal(configPayload.state.config.showProgressBar, false);
    assert.equal(configPayload.state.config.title, 'Custom Title');
    assert.equal(configPayload.state.config.showTitle, true);
    assert.equal(configPayload.state.config.showSign, false);
    assert.equal(configPayload.state.config.hideZeroHours, true);
    assert.equal(configPayload.state.config.clockFormat, '12');
    assert.equal(configPayload.state.config.warningThresholdPercent, 75);
    assert.equal(configPayload.state.config.dangerThresholdPercent, 90);
    assert.equal(configPayload.state.config.background.color, '#123456');
    assert.equal(configPayload.state.config.background.mode, 'user');
    assert.equal(configPayload.state.config.testPattern.borderWidth, 9);

    const presetResponse = await fetch(`${baseUrl}/api/presets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'Custom 12', duration: '00:12:00' })
    });
    assert.equal(presetResponse.ok, true);
    const presetPayload = await presetResponse.json();
    assert.ok(presetPayload.state.config.presets.some((preset: any) => preset.label === 'Custom 12'));

    const autoPresetResponse = await fetch(`${baseUrl}/api/presets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '', duration: '00:12:00' })
    });
    assert.equal(autoPresetResponse.ok, true);
    const autoPresetPayload = await autoPresetResponse.json();
    assert.ok(autoPresetPayload.state.config.presets.some((preset: any) => preset.label === '12 Min'));
  } finally {
    await server.stop();
  }
});

async function fetchJson(url: string): Promise<any> {
  const response = await fetch(url);
  assert.equal(response.ok, true);
  return response.json();
}

async function postCommand(baseUrl: string, payload: unknown): Promise<any> {
  const response = await fetch(`${baseUrl}/api/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  assert.equal(response.ok, true);
  return response.json();
}
