export function parseDurationInput(input: string): number | null {
  const cleaned = stripOptionalQuotes(input.trim());
  if (!cleaned) return null;

  if (/^[+-]?\d+(?:[.,]\d+)?$/.test(cleaned)) {
    const minutes = Number(cleaned.replace(',', '.'));
    if (!Number.isFinite(minutes) || minutes < 0) return null;
    return Math.round(minutes * 60);
  }

  const parts = cleaned.split(':');
  if (parts.length === 2 || parts.length === 3) {
    if (!parts.every((part) => /^\d+$/.test(part))) return null;
    const values = parts.map((part) => Number(part));
    if (values.some((value) => !Number.isInteger(value) || value < 0)) return null;

    if (parts.length === 2) {
      const [minutes, seconds] = values;
      if (seconds > 59) return null;
      return minutes * 60 + seconds;
    }

    const [hours, minutes, seconds] = values;
    if (minutes > 59 || seconds > 59) return null;
    return hours * 3600 + minutes * 60 + seconds;
  }

  return null;
}

export function formatSignedTime(seconds: number): string {
  const wholeSeconds = roundSecondsForDisplay(seconds);
  const sign = wholeSeconds < 0 ? '-' : '+';
  const absolute = Math.abs(wholeSeconds);
  const hours = Math.floor(absolute / 3600);
  const minutes = Math.floor((absolute % 3600) / 60);
  const secs = absolute % 60;
  return `${sign}${pad2(hours)}:${pad2(minutes)}:${pad2(secs)}`;
}

export function splitTimeParts(signedTime: string): {
  time_hm: string;
  time_h: string;
  time_m: string;
  time_s: string;
} {
  const withoutSign = signedTime.slice(1);
  const [hours, minutes, seconds] = withoutSign.split(':');
  return {
    time_hm: `${signedTime[0]}${hours}:${minutes}`,
    time_h: hours,
    time_m: minutes,
    time_s: seconds
  };
}

export function roundSecondsForDisplay(seconds: number): number {
  if (seconds === 0) return 0;
  return seconds > 0 ? Math.ceil(seconds) : Math.floor(seconds);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function stripOptionalQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return unescapeQuoted(trimmed.slice(1, -1));
  }
  return trimmed;
}

export function quoteForCommand(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function unescapeQuoted(value: string): string {
  let result = '';
  let escaping = false;
  for (const char of value) {
    if (escaping) {
      result += char;
      escaping = false;
    } else if (char === '\\') {
      escaping = true;
    } else {
      result += char;
    }
  }
  if (escaping) result += '\\';
  return result;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}
