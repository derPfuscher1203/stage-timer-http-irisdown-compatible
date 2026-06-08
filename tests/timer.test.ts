import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG } from '../src/config.js';
import { executeCommandLine } from '../src/protocol.js';
import { TimerController } from '../src/timer.js';
import type { AppConfig, Clock } from '../src/types.js';

class FakeClock implements Clock {
  current = 0;

  now(): number {
    return this.current;
  }

  advance(ms: number): void {
    this.current += ms;
  }
}

test('timer starts, pauses and resumes from a monotonic clock', () => {
  const clock = new FakeClock();
  const timer = new TimerController(testConfig(), clock);

  timer.reset(300);
  timer.start();
  clock.advance(5000);
  assert.equal(timer.getSnapshot().time, '+00:04:55');

  timer.pause();
  clock.advance(5000);
  assert.equal(timer.getSnapshot().time, '+00:04:55');
  assert.equal(timer.getSnapshot().state, 'PAUSED');

  timer.start();
  clock.advance(5000);
  assert.equal(timer.getSnapshot().time, '+00:04:50');
  assert.equal(timer.getSnapshot().state, 'PLAYING');
});

test('RESET accepts minutes, MM:SS and HH:MM:SS', () => {
  const timer = new TimerController(testConfig(), new FakeClock());

  assert.equal(executeCommandLine(timer, 'RESET 5').ok, true);
  assert.equal(timer.getSnapshot().durationSeconds, 300);
  assert.equal(timer.getSnapshot().time, '+00:05:00');

  assert.equal(executeCommandLine(timer, 'RESET 01:30').ok, true);
  assert.equal(timer.getSnapshot().durationSeconds, 90);
  assert.equal(timer.getSnapshot().time, '+00:01:30');

  assert.equal(executeCommandLine(timer, 'RESET 00:05:00').ok, true);
  assert.equal(timer.getSnapshot().durationSeconds, 300);
  assert.equal(timer.getSnapshot().time, '+00:05:00');
});

test('invalid RESET values are rejected without changing the current timer', () => {
  const timer = new TimerController(testConfig(), new FakeClock());
  executeCommandLine(timer, 'RESET 00:05:00');

  const result = executeCommandLine(timer, 'RESET $(custom:duration)');

  assert.equal(result.ok, false);
  assert.equal(timer.getSnapshot().durationSeconds, 300);
});

test('JOG adds and subtracts minutes from the current timer value', () => {
  const timer = new TimerController(testConfig(), new FakeClock());
  timer.reset(300);

  executeCommandLine(timer, 'JOG 1');
  assert.equal(timer.getSnapshot().remainingSeconds, 360);

  executeCommandLine(timer, 'JOG -1');
  assert.equal(timer.getSnapshot().remainingSeconds, 300);
});

test('negative overrun mode keeps counting below zero', () => {
  const clock = new FakeClock();
  const timer = new TimerController(testConfig({ timer: { overrunMode: 'negative' } }), clock);

  timer.reset(1);
  timer.start();
  clock.advance(13000);

  const snapshot = timer.getSnapshot();
  assert.equal(snapshot.time, '-00:00:12');
  assert.equal(snapshot.state, 'PLAYING');
});

test('stop overrun mode clamps at zero and sets STOPPED', () => {
  const clock = new FakeClock();
  const timer = new TimerController(testConfig({ timer: { overrunMode: 'stop', autoStopAtZero: true } }), clock);

  timer.reset(1);
  timer.start();
  clock.advance(13000);

  const snapshot = timer.getSnapshot();
  assert.equal(snapshot.time, '+00:00:00');
  assert.equal(snapshot.state, 'STOPPED');
});

test('MESSAGE supports UTF-8 text and can be cleared', () => {
  const timer = new TimerController(testConfig(), new FakeClock());

  executeCommandLine(timer, 'MESSAGE "Gleich geht’s los: Café Münster"');
  assert.equal(timer.getSnapshot().message.active, true);
  assert.equal(timer.getSnapshot().message.text, 'Gleich geht’s los: Café Münster');

  executeCommandLine(timer, 'MESSAGE CLEAR');
  assert.equal(timer.getSnapshot().message.active, false);
  assert.equal(timer.getSnapshot().message.text, '');
});

test('DISPLAY changes between Companion-compatible modes', () => {
  const timer = new TimerController(testConfig(), new FakeClock());

  for (const mode of ['TIMER', 'CLOCK', 'BLACK', 'TEST'] as const) {
    const result = executeCommandLine(timer, `DISPLAY ${mode}`);
    assert.equal(result.ok, true);
    assert.equal(timer.getSnapshot().display, mode);
  }
});

test('snapshot exposes default thresholds, presets and no ring progress option', () => {
  const timer = new TimerController(testConfig(), new FakeClock());
  const snapshot = timer.getSnapshot();

  assert.equal(snapshot.config.showProgressBar, true);
  assert.equal(snapshot.config.showTitle, false);
  assert.equal(snapshot.config.showSign, true);
  assert.equal(snapshot.config.hideZeroHours, false);
  assert.equal(snapshot.config.clockFormat, '24');
  assert.equal(snapshot.config.warningThresholdPercent, 80);
  assert.equal(snapshot.config.dangerThresholdPercent, 95);
  assert.ok(snapshot.config.presets.some((preset) => preset.label === '1 min'));
  assert.ok(snapshot.config.presets.some((preset) => preset.label === '60 min'));
  assert.equal('showRingProgress' in snapshot.config, false);
});

type TestConfigOverrides = {
  server?: Partial<AppConfig['server']>;
  timer?: Partial<AppConfig['timer']>;
  display?: Partial<AppConfig['display']> & {
    colors?: Partial<AppConfig['display']['colors']>;
  };
};

function testConfig(overrides: TestConfigOverrides = {}): AppConfig {
  return {
    ...structuredClone(DEFAULT_CONFIG),
    server: {
      ...DEFAULT_CONFIG.server,
      ...overrides.server
    },
    timer: {
      ...DEFAULT_CONFIG.timer,
      ...overrides.timer
    },
    display: {
      ...DEFAULT_CONFIG.display,
      ...overrides.display,
      colors: {
        ...DEFAULT_CONFIG.display.colors,
        ...overrides.display?.colors
      }
    }
  };
}
