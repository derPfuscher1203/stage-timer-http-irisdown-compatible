import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('timer frontend contains live update, progress and message targets', () => {
  const html = readFileSync('public/timer.html', 'utf8');
  const js = readFileSync('public/display.js', 'utf8');

  assert.match(html, /id="timeValue"/);
  assert.doesNotMatch(html, /ringProgress/);
  assert.match(html, /id="progressBar"/);
  assert.match(html, /id="progressWrap"/);
  assert.match(html, /id="messageOverlay" class="message-overlay" hidden/);
  assert.match(js, /new WebSocket/);
  assert.match(js, /progress\.style\.width/);
  assert.match(js, /showProgressBar/);
  assert.match(js, /formatDisplayTime/);
  assert.match(js, /message\.active/);
});

test('timer frontend applies configurable warning and danger thresholds', () => {
  const js = readFileSync('public/display.js', 'utf8');
  const css = readFileSync('public/styles.css', 'utf8');

  assert.match(js, /warningThresholdPercent/);
  assert.match(js, /dangerThresholdPercent/);
  assert.match(css, /\.alert-WARNING/);
  assert.match(css, /\.alert-DANGER/);
});

test('black mode hides visible display chrome', () => {
  const html = readFileSync('public/timer.html', 'utf8');
  const css = readFileSync('public/styles.css', 'utf8');
  const js = readFileSync('public/display.js', 'utf8');

  assert.match(html, /id="blackView"/);
  assert.match(css, /\.display-BLACK \.connection-badge\s*\{\s*display:\s*none;/);
  assert.match(js, /mode === 'BLACK'/);
});

test('connection loss is surfaced in the browser UI', () => {
  const html = readFileSync('public/timer.html', 'utf8');
  const css = readFileSync('public/styles.css', 'utf8');
  const js = readFileSync('public/display.js', 'utf8');

  assert.match(html, /id="connectionBadge"/);
  assert.match(css, /\.is-disconnected \.connection-badge/);
  assert.match(js, /disconnected/);
});

test('stage display hides live badge and empty message overlay', () => {
  const css = readFileSync('public/styles.css', 'utf8');

  assert.match(css, /\.message-overlay\[hidden\]/);
  assert.match(css, /\.display-TIMER \.connection-badge/);
  assert.match(css, /\.display-CLOCK \.connection-badge/);
});

test('clock mode does not render countdown status text', () => {
  const html = readFileSync('public/clock.html', 'utf8');
  const js = readFileSync('public/display.js', 'utf8');

  assert.doesNotMatch(html, /clockStatus/);
  assert.doesNotMatch(js, /lastState\.state.*lastState\.time/);
});

test('test view uses Stagetimer title, operator URL and SMPTE-style bars', () => {
  const html = readFileSync('public/timer.html', 'utf8');
  const js = readFileSync('public/display.js', 'utf8');
  const css = readFileSync('public/styles.css', 'utf8');

  assert.match(html, /Stagetimer/);
  assert.match(html, /id="testOperator"/);
  assert.match(js, /Operator:/);
  assert.match(css, /grid-template-columns:\s*repeat\(7,\s*1fr\)/);
  assert.match(css, /--test-border-width/);
  assert.match(css, /#e5e5e5/);
});

test('operator frontend exposes preset and appearance controls', () => {
  const html = readFileSync('public/operator.html', 'utf8');
  const js = readFileSync('public/operator.js', 'utf8');
  const css = readFileSync('public/styles.css', 'utf8');

  assert.match(html, /id="presetButtons"/);
  assert.match(html, /id="operatorClock"/);
  assert.match(html, /id="operatorEndTime"/);
  assert.match(html, /shortcuts-panel/);
  assert.match(html, /id="showProgressInput"/);
  assert.match(html, /id="titleInput"/);
  assert.match(html, /id="showTitleInput"/);
  assert.match(html, /id="showSignInput"/);
  assert.match(html, /id="hideZeroHoursInput"/);
  assert.match(html, /id="clockFormatInput"/);
  assert.match(html, /id="backgroundModeInput"/);
  assert.match(html, /User Color/);
  assert.match(html, /id="testBorderWidthInput"/);
  assert.match(html, /id="settingsDrawer"/);
  assert.match(js, /\/api\/presets/);
  assert.match(js, /\/api\/config/);
  assert.match(js, /defaultPresets/);
  assert.match(js, /settingsDirty/);
  assert.match(js, /handleShortcut/);
  assert.match(js, /updateHeaderClock/);
  assert.match(css, /operator-workspace/);
  assert.match(css, /settings-drawer/);
  assert.match(css, /Roboto Mono/);
});
