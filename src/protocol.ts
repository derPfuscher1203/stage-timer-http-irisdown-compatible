import { IRISDOWN_COMPAT_VERSION, type DisplayMode, type TimerSnapshot } from './types.js';
import { parseDurationInput, quoteForCommand, stripOptionalQuotes } from './time.js';
import type { TimerController } from './timer.js';

export interface CommandResult {
  ok: boolean;
  changed: boolean;
  responseLines: string[];
  error?: string;
}

export function executeCommandLine(timer: TimerController, line: string): CommandResult {
  const trimmed = line.trim();
  if (!trimmed) return { ok: true, changed: false, responseLines: [] };

  const firstSpace = trimmed.search(/\s/);
  const verb = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toUpperCase();
  const rest = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1).trim();

  switch (verb) {
    case 'VERSION':
      return { ok: true, changed: false, responseLines: [`VERSION ${IRISDOWN_COMPAT_VERSION}`] };

    case 'UPDATES':
    case 'UPDATEMODE':
      return { ok: true, changed: false, responseLines: [] };

    case 'GO':
      timer.start();
      return { ok: true, changed: true, responseLines: [] };

    case 'PAUSE':
      timer.pause();
      return { ok: true, changed: true, responseLines: [] };

    case 'TOGGLEPAUSE':
      timer.togglePause();
      return { ok: true, changed: true, responseLines: [] };

    case 'RESET': {
      if (!rest) {
        timer.reset();
        return { ok: true, changed: true, responseLines: [] };
      }
      const seconds = parseDurationInput(rest);
      if (seconds === null) {
        return {
          ok: false,
          changed: false,
          responseLines: [],
          error: `Invalid RESET value: ${rest}`
        };
      }
      timer.reset(seconds);
      return { ok: true, changed: true, responseLines: [] };
    }

    case 'JOG': {
      const minutes = Number(stripOptionalQuotes(rest).replace(',', '.'));
      if (!Number.isFinite(minutes)) {
        return {
          ok: false,
          changed: false,
          responseLines: [],
          error: `Invalid JOG value: ${rest}`
        };
      }
      timer.jog(minutes);
      return { ok: true, changed: true, responseLines: [] };
    }

    case 'MESSAGE': {
      if (rest.toUpperCase() === 'CLEAR') {
        timer.clearMessage();
        return { ok: true, changed: true, responseLines: [] };
      }
      timer.setMessage(stripOptionalQuotes(rest));
      return { ok: true, changed: true, responseLines: [] };
    }

    case 'DISPLAY': {
      const display = rest.toUpperCase() as DisplayMode;
      if (!isDisplayMode(display)) {
        return {
          ok: false,
          changed: false,
          responseLines: [],
          error: `Invalid DISPLAY value: ${rest}`
        };
      }
      timer.setDisplay(display);
      return { ok: true, changed: true, responseLines: [] };
    }

    default:
      return {
        ok: false,
        changed: false,
        responseLines: [],
        error: `Unknown command: ${verb}`
      };
  }
}

export function companionStatusLine(snapshot: Pick<TimerSnapshot, 'time' | 'state' | 'display' | 'message'>): string {
  return [
    `TIME=${snapshot.time}`,
    `STATE=${snapshot.state}`,
    `DISPLAY=${snapshot.display}`,
    `MESSAGE=${snapshot.message.active ? 'TRUE' : 'FALSE'}`
  ].join('&');
}

export function buildHttpCommandLine(command: string, value?: unknown): string {
  const normalizedCommand = command.trim();
  if (value === undefined || value === null || value === '') return normalizedCommand;

  const upperCommand = normalizedCommand.toUpperCase();
  const stringValue = String(value);
  if (upperCommand === 'MESSAGE') {
    if (stringValue.trim().toUpperCase() === 'CLEAR') return 'MESSAGE CLEAR';
    return `MESSAGE ${quoteForCommand(stringValue)}`;
  }

  return `${normalizedCommand} ${stringValue}`;
}

function isDisplayMode(value: string): value is DisplayMode {
  return value === 'TIMER' || value === 'CLOCK' || value === 'BLACK' || value === 'TEST';
}
