import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { AppConfig, TimerPreset } from './types.js';

const DEFAULT_PRESETS: TimerPreset[] = [
  ...[1, 2, 3, 4, 5].map((minutes) => preset(minutes)),
  ...Array.from({ length: 11 }, (_, index) => preset((index + 2) * 5))
];

export const DEFAULT_CONFIG: AppConfig = {
  server: {
    httpPort: 8080,
    tcpPort: 61002,
    host: '0.0.0.0'
  },
  timer: {
    defaultDuration: '00:05:00',
    overrunMode: 'negative',
    autoStopAtZero: false,
    restoreState: true,
    resumeRunningOnStart: false
  },
  display: {
    title: 'Stage Timer',
    next: '',
    showTitle: false,
    showProgressBar: true,
    showSeconds: true,
    showDate: true,
    showSign: true,
    hideZeroHours: false,
    clockFormat: '24',
    warningThresholdPercent: 80,
    dangerThresholdPercent: 95,
    theme: 'dark',
    background: {
      mode: 'gradient',
      color: '#05070a',
      alpha: 0.82
    },
    testPattern: {
      borderWidth: 5,
      borderColor: '#00ff00'
    },
    presets: DEFAULT_PRESETS,
    colors: {
      playing: '#2fd16b',
      paused: '#ffd166',
      stopped: '#6ba4ff',
      warning: '#ff9f1c',
      danger: '#ff2d2d',
      overrun: '#ff4d5e'
    }
  }
};

export function loadOrCreateConfig(configPath = 'config.json'): AppConfig {
  const absolutePath = resolve(configPath);
  if (!existsSync(absolutePath)) {
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, `${JSON.stringify(DEFAULT_CONFIG, null, 2)}\n`, 'utf8');
    return structuredClone(DEFAULT_CONFIG);
  }

  const raw = readFileSync(absolutePath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<AppConfig>;
  return mergeConfig(DEFAULT_CONFIG, parsed);
}

export function saveConfig(config: AppConfig, configPath = 'config.json'): void {
  writeFileSync(resolve(configPath), `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

export function mergeConfig(base: AppConfig, override: Partial<AppConfig>): AppConfig {
  const merged: AppConfig = {
    server: {
      ...base.server,
      ...override.server
    },
    timer: {
      ...base.timer,
      ...override.timer,
      overrunMode: override.timer?.autoStopAtZero
        ? 'stop'
        : override.timer?.overrunMode ?? base.timer.overrunMode
    },
    display: {
      ...base.display,
      ...override.display,
      background: {
        ...base.display.background,
        ...override.display?.background
      },
      testPattern: {
        ...base.display.testPattern,
        ...override.display?.testPattern
      },
      presets: override.display?.presets ?? base.display.presets,
      colors: {
        ...base.display.colors,
        ...override.display?.colors
      }
    }
  };
  merged.display.background.mode = normalizeBackgroundMode(String(merged.display.background.mode));
  return merged;
}

function preset(minutes: number): TimerPreset {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  const duration = `${String(hours).padStart(2, '0')}:${String(remainingMinutes).padStart(2, '0')}:00`;
  return {
    label: `${minutes} min`,
    duration
  };
}

function normalizeBackgroundMode(mode: string): AppConfig['display']['background']['mode'] {
  if (mode === 'black') return 'black';
  if (mode === 'alpha' || mode === 'color' || mode === 'user') return 'user';
  return 'gradient';
}
