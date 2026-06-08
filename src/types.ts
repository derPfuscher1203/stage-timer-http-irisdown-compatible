export const APP_VERSION = '0.1.0';
export const IRISDOWN_COMPAT_VERSION = '2.0.9.4';

export type TimerRunState = 'PLAYING' | 'PAUSED' | 'STOPPED';
export type DisplayMode = 'TIMER' | 'CLOCK' | 'BLACK' | 'TEST';
export type OverrunMode = 'negative' | 'stop' | 'hold';
export type DisplayBackgroundMode = 'gradient' | 'black' | 'user';
export type ClockFormat = '24' | '12';

export interface TimerPreset {
  label: string;
  duration: string;
}

export interface AppConfig {
  server: {
    httpPort: number;
    tcpPort: number;
    host: string;
  };
  timer: {
    defaultDuration: string;
    overrunMode: OverrunMode;
    autoStopAtZero: boolean;
    restoreState: boolean;
    resumeRunningOnStart: boolean;
  };
  display: {
    title: string;
    next: string;
    showTitle: boolean;
    showProgressBar: boolean;
    showSeconds: boolean;
    showDate: boolean;
    showSign: boolean;
    hideZeroHours: boolean;
    clockFormat: ClockFormat;
    warningThresholdPercent: number;
    dangerThresholdPercent: number;
    theme: 'dark' | 'light';
    background: {
      mode: DisplayBackgroundMode;
      color: string;
      alpha: number;
    };
    testPattern: {
      borderWidth: number;
      borderColor: string;
    };
    presets: TimerPreset[];
    colors: {
      playing: string;
      paused: string;
      stopped: string;
      warning: string;
      danger: string;
      overrun: string;
    };
  };
}

export interface MessageState {
  active: boolean;
  text: string;
}

export interface ServerInfo {
  hostname: string;
  addresses: string[];
  companionClients: number;
  webClients: number;
}

export interface TimerSnapshot {
  version: string;
  compatVersion: string;
  time: string;
  time_hm: string;
  time_h: string;
  time_m: string;
  time_s: string;
  durationSeconds: number;
  remainingSeconds: number;
  rawRemainingSeconds: number;
  elapsedSeconds: number;
  progress: number;
  state: TimerRunState;
  display: DisplayMode;
  message: MessageState;
  config: {
    title: string;
    next: string;
    showTitle: boolean;
    showProgressBar: boolean;
    showSeconds: boolean;
    showDate: boolean;
    showSign: boolean;
    hideZeroHours: boolean;
    clockFormat: ClockFormat;
    warningThresholdPercent: number;
    dangerThresholdPercent: number;
    theme: 'dark' | 'light';
    background: AppConfig['display']['background'];
    testPattern: AppConfig['display']['testPattern'];
    presets: TimerPreset[];
    colors: AppConfig['display']['colors'];
  };
  server: ServerInfo;
}

export interface PersistedTimerState {
  durationSeconds: number;
  remainingSeconds: number;
  state: TimerRunState;
  display: DisplayMode;
  message: MessageState;
  savedAt: string;
}

export interface Clock {
  now(): number;
}
