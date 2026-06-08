let connected = false;
let reconnectTimer = 0;
let currentState = null;
let durationDirty = false;

const nodes = {
  connection: document.getElementById('operatorConnection'),
  clock: document.getElementById('operatorClock'),
  endTime: document.getElementById('operatorEndTime'),
  time: document.getElementById('operatorTime'),
  state: document.getElementById('operatorState'),
  display: document.getElementById('operatorDisplay'),
  progress: document.getElementById('operatorProgress'),
  companion: document.getElementById('operatorCompanion'),
  browsers: document.getElementById('operatorBrowsers'),
  duration: document.getElementById('durationInput'),
  message: document.getElementById('messageInput'),
  presetButtons: document.getElementById('presetButtons'),
  presetLabel: document.getElementById('presetLabelInput'),
  presetDuration: document.getElementById('presetDurationInput'),
  title: document.getElementById('titleInput'),
  showProgress: document.getElementById('showProgressInput'),
  showTitle: document.getElementById('showTitleInput'),
  showSign: document.getElementById('showSignInput'),
  hideZeroHours: document.getElementById('hideZeroHoursInput'),
  clockFormat: document.getElementById('clockFormatInput'),
  warningThreshold: document.getElementById('warningThresholdInput'),
  dangerThreshold: document.getElementById('dangerThresholdInput'),
  warningColor: document.getElementById('warningColorInput'),
  dangerColor: document.getElementById('dangerColorInput'),
  backgroundMode: document.getElementById('backgroundModeInput'),
  backgroundColor: document.getElementById('backgroundColorInput'),
  backgroundAlpha: document.getElementById('backgroundAlphaInput'),
  testBorderWidth: document.getElementById('testBorderWidthInput'),
  testBorderColor: document.getElementById('testBorderColorInput'),
  settingsDrawer: document.getElementById('settingsDrawer'),
  settingsBackdrop: document.getElementById('settingsBackdrop')
};

let settingsDirty = false;

bindControls();
connectWebSocket();
fetchState();
setInterval(updateHeaderClock, 250);

function bindControls() {
  document.getElementById('goButton')?.addEventListener('click', () => sendCommand('GO'));
  document.getElementById('pauseButton')?.addEventListener('click', () => sendCommand('PAUSE'));
  document.getElementById('toggleButton')?.addEventListener('click', () => sendCommand('TOGGLEPAUSE'));
  document.getElementById('resetButton')?.addEventListener('click', () => sendCommand('RESET', nodes.duration.value));
  document.getElementById('jogMinusButton')?.addEventListener('click', () => sendCommand('JOG', '-1'));
  document.getElementById('jogPlusButton')?.addEventListener('click', () => sendCommand('JOG', '1'));
  document.getElementById('messageButton')?.addEventListener('click', () => sendCommand('MESSAGE', nodes.message.value));
  document.getElementById('messageClearButton')?.addEventListener('click', () => sendCommand('MESSAGE', 'CLEAR'));
  document.getElementById('presetAddButton')?.addEventListener('click', addPreset);
  document.getElementById('appearanceSaveButton')?.addEventListener('click', saveAppearance);
  document.getElementById('settingsToggleButton')?.addEventListener('click', openSettings);
  document.getElementById('settingsCloseButton')?.addEventListener('click', closeSettings);
  document.getElementById('settingsBackdrop')?.addEventListener('click', closeSettings);

  nodes.duration.addEventListener('input', () => {
    durationDirty = true;
  });
  nodes.duration.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      resetToDurationField();
    }
  });
  nodes.presetDuration.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addPreset();
    }
  });
  document.addEventListener('keydown', handleShortcut);

  for (const input of document.querySelectorAll('#settingsDrawer input, #settingsDrawer select')) {
    input.addEventListener('input', () => {
      settingsDirty = true;
    });
    input.addEventListener('change', () => {
      settingsDirty = true;
    });
  }

  for (const button of document.querySelectorAll('[data-display]')) {
    button.addEventListener('click', () => sendCommand('DISPLAY', button.dataset.display));
  }
}

function connectWebSocket() {
  clearTimeout(reconnectTimer);
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${location.host}/ws`);

  socket.addEventListener('open', () => {
    connected = true;
    updateConnection();
    fetchState();
  });
  socket.addEventListener('message', (event) => render(JSON.parse(event.data)));
  socket.addEventListener('close', () => {
    connected = false;
    updateConnection();
    reconnectTimer = setTimeout(connectWebSocket, 1000);
  });
  socket.addEventListener('error', () => {
    connected = false;
    updateConnection();
  });
}

async function fetchState() {
  try {
    const response = await fetch('/api/state', { cache: 'no-store' });
    render(await response.json());
  } catch {
    connected = false;
    updateConnection();
  }
}

async function sendCommand(command, value) {
  const response = await fetch('/api/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ command, value })
  });
  const payload = await response.json();
  if (!payload.ok) {
    showError(payload.error || 'command failed');
    return;
  }
  if (command === 'RESET') durationDirty = false;
  render(payload.state);
}

async function saveAppearance() {
  const display = {
    title: nodes.title.value,
    showProgressBar: nodes.showProgress.checked,
    showTitle: nodes.showTitle.checked,
    showSign: nodes.showSign.checked,
    hideZeroHours: nodes.hideZeroHours.checked,
    clockFormat: nodes.clockFormat.value,
    warningThresholdPercent: Number(nodes.warningThreshold.value),
    dangerThresholdPercent: Number(nodes.dangerThreshold.value),
    background: {
      mode: nodes.backgroundMode.value,
      color: nodes.backgroundColor.value,
      alpha: Number(nodes.backgroundAlpha.value)
    },
    testPattern: {
      borderWidth: Number(nodes.testBorderWidth.value),
      borderColor: nodes.testBorderColor.value
    },
    colors: {
      warning: nodes.warningColor.value,
      danger: nodes.dangerColor.value
    }
  };

  const response = await fetch('/api/config', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ display })
  });
  const payload = await response.json();
  if (!payload.ok) {
    showError(payload.error || 'config update failed');
    return;
  }
  settingsDirty = false;
  render(payload.state);
}

async function addPreset() {
  const duration = nodes.presetDuration.value.trim() || nodes.duration.value.trim();
  const response = await fetch('/api/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      label: nodes.presetLabel.value,
      duration
    })
  });
  const payload = await response.json();
  if (!payload.ok) {
    showError(payload.error || 'preset update failed');
    return;
  }
  nodes.presetLabel.value = '';
  nodes.presetDuration.value = '';
  render(payload.state);
}

function render(state) {
  state.config = normalizeConfig(state.config);
  currentState = state;
  applyRootColors(state);

  document.body.classList.remove('state-PLAYING', 'state-PAUSED', 'state-STOPPED', 'is-overrun');
  document.body.classList.add(`state-${state.state}`);
  if (state.rawRemainingSeconds < 0) document.body.classList.add('is-overrun');

  nodes.time.textContent = formatDisplayTime(state.time, state.config);
  updateHeaderClock();
  nodes.state.textContent = state.state;
  nodes.display.textContent = state.display;
  nodes.progress.textContent = `${Math.round(state.progress * 100)}%`;
  nodes.companion.textContent = state.server.companionClients;
  nodes.browsers.textContent = state.server.webClients;

  if (!durationDirty && document.activeElement !== nodes.duration) {
    nodes.duration.value = secondsToDuration(state.durationSeconds);
  }
  if (state.message.active && document.activeElement !== nodes.message) {
    nodes.message.value = state.message.text;
  }

  hydrateAppearance(state);
  renderPresets(state.config.presets);

  for (const button of document.querySelectorAll('[data-display]')) {
    button.classList.toggle('is-active', button.dataset.display === state.display);
  }

  updateConnection();
}

function applyRootColors(state) {
  document.documentElement.style.setProperty('--playing', state.config.colors.playing);
  document.documentElement.style.setProperty('--paused', state.config.colors.paused);
  document.documentElement.style.setProperty('--stopped', state.config.colors.stopped);
  document.documentElement.style.setProperty('--warning', state.config.colors.warning);
  document.documentElement.style.setProperty('--danger', state.config.colors.danger);
  document.documentElement.style.setProperty('--overrun', state.config.colors.overrun);
}

function hydrateAppearance(state) {
  if (settingsDirty) return;
  nodes.title.value = state.config.title;
  nodes.showProgress.checked = state.config.showProgressBar;
  nodes.showTitle.checked = state.config.showTitle;
  nodes.showSign.checked = state.config.showSign;
  nodes.hideZeroHours.checked = state.config.hideZeroHours;
  nodes.clockFormat.value = state.config.clockFormat;
  nodes.warningThreshold.value = state.config.warningThresholdPercent;
  nodes.dangerThreshold.value = state.config.dangerThresholdPercent;
  nodes.warningColor.value = state.config.colors.warning;
  nodes.dangerColor.value = state.config.colors.danger;
  nodes.backgroundMode.value = state.config.background.mode;
  nodes.backgroundColor.value = state.config.background.color;
  nodes.backgroundAlpha.value = state.config.background.alpha;
  nodes.testBorderWidth.value = state.config.testPattern.borderWidth;
  nodes.testBorderColor.value = state.config.testPattern.borderColor;
}

function openSettings() {
  nodes.settingsDrawer.classList.add('is-open');
  nodes.settingsDrawer.setAttribute('aria-hidden', 'false');
  nodes.settingsBackdrop.hidden = false;
}

function closeSettings() {
  settingsDirty = false;
  nodes.settingsDrawer.classList.remove('is-open');
  nodes.settingsDrawer.setAttribute('aria-hidden', 'true');
  nodes.settingsBackdrop.hidden = true;
  fetchState();
}

function renderPresets(presets) {
  nodes.presetButtons.replaceChildren();
  for (const preset of presets) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = preset.label;
    button.title = preset.duration;
    button.addEventListener('click', () => {
      durationDirty = false;
      nodes.duration.value = preset.duration;
      sendCommand('RESET', preset.duration);
    });
    nodes.presetButtons.append(button);
  }
}

function handleShortcut(event) {
  if (event.key === 'Escape' && nodes.settingsDrawer.classList.contains('is-open')) {
    event.preventDefault();
    closeSettings();
    return;
  }
  if (isEditableTarget(event.target)) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  const key = event.key.toLowerCase();
  const actions = {
    ' ': () => sendCommand('TOGGLEPAUSE'),
    g: () => sendCommand('GO'),
    p: () => sendCommand('PAUSE'),
    r: () => resetToDurationField(),
    '+': () => sendCommand('JOG', '1'),
    '=': () => sendCommand('JOG', '1'),
    arrowup: () => sendCommand('JOG', '1'),
    '-': () => sendCommand('JOG', '-1'),
    '_': () => sendCommand('JOG', '-1'),
    arrowdown: () => sendCommand('JOG', '-1'),
    t: () => sendCommand('DISPLAY', 'TIMER'),
    c: () => sendCommand('DISPLAY', 'CLOCK'),
    b: () => sendCommand('DISPLAY', 'BLACK'),
    x: () => sendCommand('DISPLAY', 'TEST'),
    m: () => nodes.message.focus(),
    s: () => openSettings()
  };

  const action = actions[key];
  if (!action) return;
  event.preventDefault();
  action();
}

function isEditableTarget(target) {
  const tagName = target?.tagName?.toLowerCase();
  return tagName === 'input' || tagName === 'textarea' || tagName === 'select' || target?.isContentEditable;
}

function resetToDurationField() {
  sendCommand('RESET', nodes.duration.value);
}

function updateHeaderClock() {
  const config = currentState?.config ?? normalizeConfig({});
  const now = new Date();
  nodes.clock.textContent = formatClock(now, config.clockFormat);
  if (!currentState) {
    nodes.endTime.textContent = '--:--:--';
    return;
  }

  const endDate = new Date(now.getTime() + currentState.rawRemainingSeconds * 1000);
  const dayLabel = endDate.toDateString() === now.toDateString()
    ? ''
    : `${endDate.toLocaleDateString([], { month: 'short', day: '2-digit' })} `;
  nodes.endTime.textContent = `${dayLabel}${formatClock(endDate, config.clockFormat)}`;
}

function updateConnection() {
  nodes.connection.textContent = connected ? 'live' : 'disconnected';
  nodes.connection.classList.toggle('is-disconnected', !connected);
}

function showError(text) {
  nodes.connection.textContent = text;
  nodes.connection.classList.add('is-disconnected');
}

function formatDisplayTime(time, config) {
  let sign = time[0] === '-' ? '-' : '+';
  let [hours, minutes, seconds] = time.slice(1).split(':');

  if (config.hideZeroHours) {
    if (hours === '00') {
      hours = '';
    } else {
      hours = String(Number(hours));
    }
  }

  const body = hours ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
  return config.showSign ? `${sign}${body}` : body;
}

function secondsToDuration(totalSeconds) {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

function formatClock(date, clockFormat) {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: clockFormat === '12'
  });
}

function normalizeConfig(config) {
  const colors = config.colors ?? {};
  const backgroundMode = normalizeBackgroundMode(config.background?.mode);
  return {
    ...config,
    showTitle: config.showTitle === true,
    showProgressBar: config.showProgressBar !== false,
    showSign: config.showSign !== false,
    hideZeroHours: config.hideZeroHours === true,
    clockFormat: config.clockFormat === '12' ? '12' : '24',
    warningThresholdPercent: config.warningThresholdPercent ?? 80,
    dangerThresholdPercent: config.dangerThresholdPercent ?? 95,
    background: {
      mode: backgroundMode,
      color: config.background?.color ?? '#05070a',
      alpha: config.background?.alpha ?? 0.82
    },
    testPattern: {
      borderWidth: config.testPattern?.borderWidth ?? 5,
      borderColor: config.testPattern?.borderColor ?? '#00ff00'
    },
    presets: config.presets ?? defaultPresets(),
    colors: {
      ...colors,
      playing: colors.playing ?? '#2fd16b',
      paused: colors.paused ?? '#ffd166',
      stopped: colors.stopped ?? '#6ba4ff',
      warning: colors.warning ?? '#ff9f1c',
      danger: colors.danger ?? '#ff2d2d',
      overrun: colors.overrun ?? '#ff4d5e'
    }
  };
}

function normalizeBackgroundMode(mode) {
  if (mode === 'black') return 'black';
  if (mode === 'user' || mode === 'alpha' || mode === 'color') return 'user';
  return 'gradient';
}

function defaultPresets() {
  return [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60].map((minutes) => ({
    label: `${minutes} min`,
    duration: secondsToDuration(minutes * 60)
  }));
}
