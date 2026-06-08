const page = document.body.dataset.page || 'timer';
let lastState = null;
let connected = false;
let reconnectTimer = 0;

const nodes = {
  timerView: document.getElementById('timerView'),
  clockView: document.getElementById('clockView'),
  blackView: document.getElementById('blackView'),
  testView: document.getElementById('testView'),
  title: document.getElementById('displayTitle'),
  next: document.getElementById('displayNext'),
  stateBadge: document.getElementById('stateBadge'),
  time: document.getElementById('timeValue'),
  progressWrap: document.getElementById('progressWrap'),
  progress: document.getElementById('progressBar'),
  messageOverlay: document.getElementById('messageOverlay'),
  messageText: document.getElementById('messageText'),
  connection: document.getElementById('connectionBadge'),
  clockTime: document.getElementById('clockTime'),
  clockDate: document.getElementById('clockDate'),
  testPattern: document.getElementById('testPattern'),
  testGrid: document.getElementById('testGrid'),
  testResolution: document.getElementById('testResolution'),
  testHost: document.getElementById('testHost'),
  testOperator: document.getElementById('testOperator'),
  testClock: document.getElementById('testClock'),
  testSocket: document.getElementById('testSocket')
};

connectWebSocket();
fetchState();
setInterval(updateLocalClock, 250);
window.addEventListener('resize', () => render(lastState));

function connectWebSocket() {
  clearTimeout(reconnectTimer);
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${location.host}/ws`);

  socket.addEventListener('open', () => {
    connected = true;
    updateConnectionBadge();
    fetchState();
  });

  socket.addEventListener('message', (event) => {
    render(JSON.parse(event.data));
  });

  socket.addEventListener('close', () => {
    connected = false;
    updateConnectionBadge();
    reconnectTimer = setTimeout(connectWebSocket, 1000);
  });

  socket.addEventListener('error', () => {
    connected = false;
    updateConnectionBadge();
  });
}

async function fetchState() {
  try {
    const response = await fetch('/api/state', { cache: 'no-store' });
    render(await response.json());
  } catch {
    connected = false;
    updateConnectionBadge();
  }
}

function render(state) {
  if (!state) return;
  state.config = normalizeConfig(state.config);
  lastState = state;

  applyCssConfig(state);

  document.body.classList.remove(
    'state-PLAYING',
    'state-PAUSED',
    'state-STOPPED',
    'alert-WARNING',
    'alert-DANGER',
    'is-overrun',
    'is-ended',
    'display-TIMER',
    'display-CLOCK',
    'display-BLACK',
    'display-TEST'
  );
  document.body.classList.add(`state-${state.state}`);

  const isOverrun = state.rawRemainingSeconds < 0;
  const progressPercent = state.progress * 100;
  if (progressPercent >= state.config.warningThresholdPercent) document.body.classList.add('alert-WARNING');
  if (progressPercent >= state.config.dangerThresholdPercent) document.body.classList.add('alert-DANGER');
  if (isOverrun) document.body.classList.add('is-overrun');
  if (state.time === '+00:00:00' && state.state !== 'PLAYING') document.body.classList.add('is-ended');

  const mode = page === 'clock' ? 'CLOCK' : state.display;
  document.body.classList.add(`display-${mode}`);
  setActiveView(mode);

  setText(nodes.title, state.config.title);
  setText(nodes.next, state.config.next);
  if (nodes.title) nodes.title.hidden = !state.config.showTitle;
  if (nodes.next) nodes.next.hidden = !state.config.showTitle || !state.config.next;
  setText(nodes.stateBadge, isOverrun ? 'OVERRUN' : state.state);
  setText(nodes.time, formatDisplayTime(state.time, state.config));

  if (nodes.progressWrap) nodes.progressWrap.hidden = !state.config.showProgressBar;
  if (nodes.progress) nodes.progress.style.width = `${Math.round(state.progress * 10000) / 100}%`;

  if (nodes.messageOverlay && nodes.messageText) {
    nodes.messageOverlay.hidden = !state.message.active;
    nodes.messageText.textContent = state.message.text;
  }

  updateLocalClock();
  updateTestView(state);
  updateConnectionBadge();
}

function applyCssConfig(state) {
  const root = document.documentElement;
  root.style.setProperty('--playing', state.config.colors.playing);
  root.style.setProperty('--paused', state.config.colors.paused);
  root.style.setProperty('--stopped', state.config.colors.stopped);
  root.style.setProperty('--warning', state.config.colors.warning);
  root.style.setProperty('--danger', state.config.colors.danger);
  root.style.setProperty('--overrun', state.config.colors.overrun);
  root.style.setProperty('--test-border-width', `${state.config.testPattern.borderWidth}px`);
  root.style.setProperty('--test-border-color', state.config.testPattern.borderColor);
  root.style.setProperty('--timer-background', backgroundValue(state.config.background));
}

function backgroundValue(background) {
  if (background.mode === 'black') return '#000000';
  if (background.mode === 'user') {
    const rgb = hexToRgb(background.color);
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${background.alpha})`;
  }
  return 'radial-gradient(circle at 52% 42%, rgba(255, 255, 255, 0.07), transparent 38%), linear-gradient(135deg, #05070a 0%, #111827 54%, #071017 100%)';
}

function setActiveView(mode) {
  for (const node of [nodes.timerView, nodes.clockView, nodes.blackView, nodes.testView]) {
    node?.classList.remove('active');
  }
  if (mode === 'CLOCK') nodes.clockView?.classList.add('active');
  else if (mode === 'BLACK') nodes.blackView?.classList.add('active');
  else if (mode === 'TEST') nodes.testView?.classList.add('active');
  else nodes.timerView?.classList.add('active');
}

function updateLocalClock() {
  const now = new Date();
  const timeText = formatClock(now, lastState?.config.clockFormat ?? '24');
  const dateText = now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  setText(nodes.clockTime, timeText);
  setText(nodes.clockDate, lastState?.config.showDate === false ? '' : dateText);
  setText(nodes.testClock, timeText);
}

function updateTestView(state) {
  setText(nodes.testResolution, `${window.innerWidth} x ${window.innerHeight}`);
  setText(nodes.testHost, [state.server.hostname, ...state.server.addresses].filter(Boolean).join(' - '));
  setText(nodes.testOperator, `Operator: ${operatorUrl(state)}`);
  setText(nodes.testSocket, connected ? 'WebSocket connected' : 'WebSocket disconnected');
  fitWholeSquareGrid();
}

function fitWholeSquareGrid() {
  if (!nodes.testPattern || !nodes.testGrid) return;
  const pattern = nodes.testPattern.getBoundingClientRect();
  const bars = nodes.testPattern.querySelector('.test-bars')?.getBoundingClientRect();
  const availableWidth = Math.max(1, Math.floor(pattern.width));
  const availableHeight = Math.max(1, Math.floor(pattern.height - (bars?.height ?? 0)));
  const square = Math.max(24, Math.floor(Math.min(availableWidth / 16, availableHeight / 9)));
  nodes.testGrid.style.width = `${square * 16}px`;
  nodes.testGrid.style.height = `${square * 9}px`;
  nodes.testGrid.style.setProperty('--test-square', `${square}px`);
}

function updateConnectionBadge() {
  document.body.classList.toggle('is-disconnected', !connected);
  setText(nodes.connection, connected ? 'live' : 'disconnected');
}

function operatorUrl(state) {
  const host = state.server.addresses[0] || location.hostname;
  const port = location.port ? `:${location.port}` : '';
  return `${location.protocol}//${host}${port}/operator`;
}

function hexToRgb(hex) {
  const value = hex.replace('#', '');
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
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

function formatClock(date, clockFormat) {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: clockFormat === '12'
  });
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

function setText(node, value) {
  if (node) node.textContent = value ?? '';
}
