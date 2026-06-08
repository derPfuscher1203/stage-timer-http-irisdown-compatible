import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
import { APP_VERSION, IRISDOWN_COMPAT_VERSION, type AppConfig, type Clock, type DisplayMode, type PersistedTimerState, type ServerInfo, type TimerRunState, type TimerSnapshot } from './types.js';
import { clamp, formatSignedTime, parseDurationInput, roundSecondsForDisplay, splitTimeParts } from './time.js';

const DEFAULT_SERVER_INFO: ServerInfo = {
  hostname: '',
  addresses: [],
  companionClients: 0,
  webClients: 0
};

export class PerformanceClock implements Clock {
  now(): number {
    return performance.now();
  }
}

export class TimerController extends EventEmitter {
  private durationSeconds: number;
  private remainingBaseSeconds: number;
  private startedAtMs: number | null = null;
  private runState: TimerRunState = 'STOPPED';
  private displayMode: DisplayMode = 'TIMER';
  private message = { active: false, text: '' };

  constructor(
    private readonly config: AppConfig,
    private readonly clock: Clock = new PerformanceClock(),
    persisted?: PersistedTimerState | null
  ) {
    super();
    const defaultDuration = parseDurationInput(config.timer.defaultDuration) ?? 300;
    this.durationSeconds = defaultDuration;
    this.remainingBaseSeconds = defaultDuration;

    if (persisted) {
      this.restore(persisted);
    }
  }

  start(): void {
    if (this.runState === 'PLAYING') return;
    this.startedAtMs = this.clock.now();
    this.runState = 'PLAYING';
    this.emitChange();
  }

  pause(): void {
    if (this.runState !== 'PLAYING') return;
    this.remainingBaseSeconds = this.currentRawRemainingSeconds();
    this.startedAtMs = null;
    this.runState = 'PAUSED';
    this.emitChange();
  }

  togglePause(): void {
    if (this.runState === 'PLAYING') {
      this.pause();
    } else {
      this.start();
    }
  }

  reset(seconds?: number): void {
    if (typeof seconds === 'number') {
      this.durationSeconds = Math.max(0, seconds);
    }
    this.remainingBaseSeconds = this.durationSeconds;
    this.startedAtMs = null;
    this.runState = 'STOPPED';
    this.emitChange();
  }

  jog(minutes: number): void {
    const deltaSeconds = minutes * 60;
    const rawRemaining = this.currentRawRemainingSeconds() + deltaSeconds;
    const nextRemaining = this.config.timer.overrunMode === 'negative'
      ? rawRemaining
      : Math.max(0, rawRemaining);

    this.remainingBaseSeconds = nextRemaining;
    if (this.runState === 'PLAYING') {
      this.startedAtMs = this.clock.now();
    }
    this.emitChange();
  }

  setMessage(text: string): void {
    this.message = { active: true, text };
    this.emitChange();
  }

  clearMessage(): void {
    this.message = { active: false, text: '' };
    this.emitChange();
  }

  setDisplay(display: DisplayMode): void {
    this.displayMode = display;
    this.emitChange();
  }

  notifyConfigChanged(): void {
    this.emitChange();
  }

  getSnapshot(serverInfo: Partial<ServerInfo> = {}): TimerSnapshot {
    this.settleZeroIfNeeded();
    const rawRemaining = this.currentRawRemainingSeconds();
    const roundedRemaining = roundSecondsForDisplay(rawRemaining);
    const displayRemaining = this.config.timer.overrunMode === 'negative'
      ? roundedRemaining
      : Math.max(0, roundedRemaining);
    const time = formatSignedTime(displayRemaining);
    const elapsedSeconds = Math.max(0, Math.floor(this.durationSeconds - rawRemaining));
    const progress = this.durationSeconds > 0
      ? clamp((this.durationSeconds - rawRemaining) / this.durationSeconds, 0, 1)
      : 1;

    return {
      version: APP_VERSION,
      compatVersion: IRISDOWN_COMPAT_VERSION,
      time,
      ...splitTimeParts(time),
      durationSeconds: this.durationSeconds,
      remainingSeconds: displayRemaining,
      rawRemainingSeconds: rawRemaining,
      elapsedSeconds,
      progress,
      state: this.runState,
      display: this.displayMode,
      message: { ...this.message },
      config: {
        title: this.config.display.title,
        next: this.config.display.next,
        showTitle: this.config.display.showTitle,
        showProgressBar: this.config.display.showProgressBar,
        showSeconds: this.config.display.showSeconds,
        showDate: this.config.display.showDate,
        showSign: this.config.display.showSign,
        hideZeroHours: this.config.display.hideZeroHours,
        clockFormat: this.config.display.clockFormat,
        warningThresholdPercent: this.config.display.warningThresholdPercent,
        dangerThresholdPercent: this.config.display.dangerThresholdPercent,
        theme: this.config.display.theme,
        background: { ...this.config.display.background },
        testPattern: { ...this.config.display.testPattern },
        presets: this.config.display.presets.map((preset) => ({ ...preset })),
        colors: { ...this.config.display.colors }
      },
      server: {
        ...DEFAULT_SERVER_INFO,
        ...serverInfo
      }
    };
  }

  toPersistedState(): PersistedTimerState {
    const snapshot = this.getSnapshot();
    return {
      durationSeconds: snapshot.durationSeconds,
      remainingSeconds: snapshot.remainingSeconds,
      state: snapshot.state,
      display: snapshot.display,
      message: snapshot.message,
      savedAt: new Date().toISOString()
    };
  }

  private restore(persisted: PersistedTimerState): void {
    this.durationSeconds = validSeconds(persisted.durationSeconds, this.durationSeconds);
    this.remainingBaseSeconds = validSeconds(persisted.remainingSeconds, this.durationSeconds);
    this.displayMode = persisted.display ?? 'TIMER';
    this.message = persisted.message ?? { active: false, text: '' };

    if (persisted.state === 'PLAYING' && this.config.timer.resumeRunningOnStart) {
      this.runState = 'PLAYING';
      this.startedAtMs = this.clock.now();
    } else if (persisted.state === 'PAUSED' || persisted.state === 'PLAYING') {
      this.runState = 'PAUSED';
      this.startedAtMs = null;
    } else {
      this.runState = 'STOPPED';
      this.startedAtMs = null;
    }
  }

  private currentRawRemainingSeconds(): number {
    if (this.runState !== 'PLAYING' || this.startedAtMs === null) {
      return this.remainingBaseSeconds;
    }
    const elapsedSeconds = (this.clock.now() - this.startedAtMs) / 1000;
    return this.remainingBaseSeconds - elapsedSeconds;
  }

  private settleZeroIfNeeded(): void {
    if (this.runState !== 'PLAYING') return;
    if (this.config.timer.overrunMode === 'negative') return;
    if (this.currentRawRemainingSeconds() > 0) return;

    this.remainingBaseSeconds = 0;
    this.startedAtMs = null;
    this.runState = 'STOPPED';
  }

  private emitChange(): void {
    this.emit('change', this.getSnapshot());
  }
}

function validSeconds(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}
