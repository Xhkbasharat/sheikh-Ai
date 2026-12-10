import { GoogleGenAI, Type } from '@google/genai';
import type { ScheduleConfig, ScheduleType } from '../types/database.ts';

export interface ZonedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  weekday: number; // 0 (Sun) - 6 (Sat)
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const SHORT_DAY_FROM_FMT: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(tz?: string | null): string {
  if (tz && isValidTimeZone(tz.trim())) return tz.trim();
  return 'UTC';
}

export function getZonedDateParts(date: Date, rawTimeZone: string): ZonedDateParts {
  const timeZone = normalizeTimeZone(rawTimeZone);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });

  const parts = fmt.formatToParts(date);
  const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const weekdayStr = parts.find((p) => p.type === 'weekday')?.value || 'Sun';

  return {
    year: getNum('year'),
    month: getNum('month'),
    day: getNum('day'),
    hour: getNum('hour') % 24,
    minute: getNum('minute'),
    second: getNum('second'),
    weekday: SHORT_DAY_FROM_FMT[weekdayStr] ?? 0,
  };
}

/**
 * Converts a wall-clock date/time in an IANA timezone into a UTC Date.
 * Uses two-pass offset adjustment so DST boundaries resolve cleanly.
 */
export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  rawTimeZone: string
): Date {
  const timeZone = normalizeTimeZone(rawTimeZone);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  let guess = targetAsUtc;
  for (let i = 0; i < 3; i++) {
    const p = getZonedDateParts(new Date(guess), timeZone);
    const currentAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
    const diff = targetAsUtc - currentAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

function parseTimeOfDay(timeOfDay?: string): { hour: number; minute: number } {
  if (typeof timeOfDay === 'string') {
    const m = timeOfDay.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (m) {
      const hour = Math.min(23, Math.max(0, Number(m[1])));
      const minute = Math.min(59, Math.max(0, Number(m[2])));
      return { hour, minute };
    }
  }
  return { hour: 9, minute: 0 };
}

function parseCronField(expr: string, min: number, max: number): Set<number> | null {
  const values = new Set<number>();
  const trimmed = expr.trim();
  if (!trimmed) return null;

  for (const part of trimmed.split(',')) {
    const segment = part.trim();
    if (!segment) return null;

    if (segment === '*') {
      for (let v = min; v <= max; v++) values.add(v);
      continue;
    }

    const stepMatch = segment.match(/^(\*|\d+-\d+)\/(\d+)$/);
    if (stepMatch) {
      const step = Math.max(1, Number(stepMatch[2]));
      let start = min;
      let end = max;
      if (stepMatch[1] !== '*') {
        const [a, b] = stepMatch[1].split('-').map(Number);
        start = Math.max(min, a);
        end = Math.min(max, b);
      }
      for (let v = start; v <= end; v += step) values.add(v);
      continue;
    }

    const rangeMatch = segment.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const a = Math.max(min, Number(rangeMatch[1]));
      const b = Math.min(max, Number(rangeMatch[2]));
      for (let v = a; v <= b; v++) values.add(v);
      continue;
    }

    if (/^\d+$/.test(segment)) {
      const num = Number(segment);
      if (num >= min && num <= max) values.add(num);
      else return null;
      continue;
    }

    return null;
  }

  return values.size > 0 ? values : null;
}

export function computeNextRunAt(
  scheduleType: ScheduleType,
  scheduleConfig: ScheduleConfig = {},
  rawTimeZone = 'UTC',
  fromDate: Date = new Date()
): Date | null {
  const timeZone = normalizeTimeZone(rawTimeZone);

  if (scheduleType === 'once') {
    if (!scheduleConfig.runAtIso) return null;
    const parsed = new Date(scheduleConfig.runAtIso);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed;
  }

  if (scheduleType === 'interval') {
    const mins = Math.max(1, Math.min(10080, Number(scheduleConfig.intervalMinutes) || 60));
    return new Date(fromDate.getTime() + mins * 60_000);
  }

  if (scheduleType === 'daily') {
    const { hour, minute } = parseTimeOfDay(scheduleConfig.timeOfDay);
    const nowParts = getZonedDateParts(fromDate, timeZone);
    let candidate = zonedWallTimeToUtc(nowParts.year, nowParts.month, nowParts.day, hour, minute, timeZone);
    if (candidate.getTime() <= fromDate.getTime()) {
      const tomorrow = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + 1, 12, 0, 0));
      const tParts = getZonedDateParts(tomorrow, timeZone);
      candidate = zonedWallTimeToUtc(tParts.year, tParts.month, tParts.day, hour, minute, timeZone);
    }
    return candidate;
  }

  if (scheduleType === 'weekly') {
    const { hour, minute } = parseTimeOfDay(scheduleConfig.timeOfDay);
    const days = Array.isArray(scheduleConfig.daysOfWeek) && scheduleConfig.daysOfWeek.length > 0
      ? scheduleConfig.daysOfWeek.map((d) => ((Number(d) % 7) + 7) % 7)
      : [1]; // Default Monday

    const nowParts = getZonedDateParts(fromDate, timeZone);
    for (let offset = 0; offset <= 14; offset++) {
      const refUtc = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + offset, 12, 0, 0));
      const dParts = getZonedDateParts(refUtc, timeZone);
      if (days.includes(dParts.weekday)) {
        const candidate = zonedWallTimeToUtc(dParts.year, dParts.month, dParts.day, hour, minute, timeZone);
        if (candidate.getTime() > fromDate.getTime()) {
          return candidate;
        }
      }
    }
    return null;
  }

  if (scheduleType === 'monthly') {
    const { hour, minute } = parseTimeOfDay(scheduleConfig.timeOfDay);
    const targetDom = Math.min(28, Math.max(1, Number(scheduleConfig.dayOfMonth) || 1));
    const nowParts = getZonedDateParts(fromDate, timeZone);
    let candidate = zonedWallTimeToUtc(nowParts.year, nowParts.month, targetDom, hour, minute, timeZone);
    if (candidate.getTime() <= fromDate.getTime()) {
      const nextMonth = nowParts.month === 12 ? 1 : nowParts.month + 1;
      const nextYear = nowParts.month === 12 ? nowParts.year + 1 : nowParts.year;
      candidate = zonedWallTimeToUtc(nextYear, nextMonth, targetDom, hour, minute, timeZone);
    }
    return candidate;
  }

  if (scheduleType === 'cron') {
    const expr = String(scheduleConfig.cronExpression || '').trim();
    const fields = expr.split(/\s+/);
    if (fields.length !== 5) return null;

    const mins = parseCronField(fields[0], 0, 59);
    const hours = parseCronField(fields[1], 0, 23);
    const doms = parseCronField(fields[2], 1, 31);
    const months = parseCronField(fields[3], 1, 12);
    const dows = parseCronField(fields[4], 0, 7);
    if (!mins || !hours || !doms || !months || !dows) return null;
    if (dows.has(7)) dows.add(0);

    // Search forward minute-by-minute cleanly across next 14 days, or hour/day scan up to 366 days
    let cursorMs = Math.ceil((fromDate.getTime() + 1000) / 60_000) * 60_000;
    const maxMinutes = 60 * 24 * 35; // 35 days minute search bound
    for (let i = 0; i < maxMinutes; i++) {
      const candidate = new Date(cursorMs + i * 60_000);
      const p = getZonedDateParts(candidate, timeZone);
      if (
        months.has(p.month) &&
        doms.has(p.day) &&
        dows.has(p.weekday) &&
        hours.has(p.hour) &&
        mins.has(p.minute)
      ) {
        return candidate;
      }
    }
    return null;
  }

  return null;
}

export interface ParsedReminderPlan {
  title: string;
  recurrenceType: 'once' | 'daily' | 'weekly' | 'monthly' | 'custom' | 'deadline' | 'task';
  scheduleType: ScheduleType;
  scheduleConfig: ScheduleConfig;
  scheduleLabel: string;
  timezone: string;
  nextTriggerAt: string | null;
}

function extractClockTime(text: string): { hour: number; minute: number; matched: boolean } {
  // Match "at 9 AM", "9:30 pm", "at 14:15", "08:00"
  const amPmMatch = text.match(/(?:at\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (amPmMatch) {
    let hour = Number(amPmMatch[1]);
    const minute = Number(amPmMatch[2] || 0);
    const mer = amPmMatch[3].toLowerCase();
    if (mer === 'pm' && hour < 12) hour += 12;
    if (mer === 'am' && hour === 12) hour = 0;
    return { hour: Math.min(23, hour), minute: Math.min(59, minute), matched: true };
  }

  const h24Match = text.match(/(?:at\s*)(\d{1,2}):(\d{2})\b/);
  if (h24Match) {
    return {
      hour: Math.min(23, Number(h24Match[1])),
      minute: Math.min(59, Number(h24Match[2])),
      matched: true,
    };
  }

  return { hour: 9, minute: 0, matched: false };
}

function cleanReminderTitle(raw: string): string {
  let title = raw
    .replace(/^remind\s+me\s*/i, '')
    .replace(/\bto\b\s+/i, '')
    .replace(/\bevery\s+(day|daily|morning|evening|night|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, '')
    .replace(/\bon\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, '')
    .replace(/\b(today|tomorrow)\b/gi, '')
    .replace(/\bin\s+\d+\s+(minute|minutes|min|mins|hour|hours|hr|hrs|day|days)\b/gi, '')
    .replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b/gi, '')
    .replace(/^\s*(?:to|about|that)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title) title = raw.trim();
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export async function parseNaturalLanguageReminder(
  rawText: string,
  rawTimeZone = 'UTC',
  ai: GoogleGenAI | null = null,
  referenceDate: Date = new Date()
): Promise<ParsedReminderPlan> {
  const timeZone = normalizeTimeZone(rawTimeZone);
  const input = rawText.trim();
  const lower = input.toLowerCase();

  // 1. Relative offset: "in 15 minutes", "in 2 hours"
  const relMatch = lower.match(/\bin\s+(\d+)\s+(minute|minutes|min|mins|hour|hours|hr|hrs|day|days)\b/);
  if (relMatch) {
    const qty = Math.max(1, Number(relMatch[1]));
    const unit = relMatch[2];
    const mult = unit.startsWith('hour') || unit.startsWith('hr') ? 3600_000 : unit.startsWith('day') ? 86400_000 : 60_000;
    const runDate = new Date(referenceDate.getTime() + qty * mult);
    return {
      title: cleanReminderTitle(input),
      recurrenceType: 'once',
      scheduleType: 'once',
      scheduleConfig: { runAtIso: runDate.toISOString() },
      scheduleLabel: `Once in ${qty} ${unit} (${timeZone})`,
      timezone: timeZone,
      nextTriggerAt: runDate.toISOString(),
    };
  }

  // 2. Interval: "every 30 minutes", "every 2 hours"
  const everyIntervalMatch = lower.match(/\bevery\s+(\d+)\s+(minute|minutes|min|mins|hour|hours|hr|hrs)\b/);
  if (everyIntervalMatch) {
    const qty = Math.max(1, Number(everyIntervalMatch[1]));
    const unit = everyIntervalMatch[2];
    const intervalMinutes = unit.startsWith('hour') || unit.startsWith('hr') ? qty * 60 : qty;
    const nextRun = computeNextRunAt('interval', { intervalMinutes }, timeZone, referenceDate);
    return {
      title: cleanReminderTitle(input),
      recurrenceType: 'custom',
      scheduleType: 'interval',
      scheduleConfig: { intervalMinutes },
      scheduleLabel: `Every ${qty} ${unit} (${timeZone})`,
      timezone: timeZone,
      nextTriggerAt: nextRun ? nextRun.toISOString() : null,
    };
  }

  const clock = extractClockTime(input);
  const hh = String(clock.hour).padStart(2, '0');
  const mm = String(clock.minute).padStart(2, '0');
  const timeOfDay = `${hh}:${mm}`;

  // 3. Weekly: "every Monday at 9 AM" / "on Fridays at 5pm"
  for (const [dayToken, dayIdx] of Object.entries(WEEKDAY_MAP)) {
    const dayRegex = new RegExp(`\\b(?:every|on)\\s+${dayToken}s?\\b`, 'i');
    if (dayRegex.test(lower)) {
      const nextRun = computeNextRunAt('weekly', { daysOfWeek: [dayIdx], timeOfDay }, timeZone, referenceDate);
      const dayTitle = dayToken.charAt(0).toUpperCase() + dayToken.slice(1);
      if (lower.includes('every')) {
        return {
          title: cleanReminderTitle(input),
          recurrenceType: 'weekly',
          scheduleType: 'weekly',
          scheduleConfig: { daysOfWeek: [dayIdx], timeOfDay },
          scheduleLabel: `Every ${dayTitle} at ${timeOfDay} (${timeZone})`,
          timezone: timeZone,
          nextTriggerAt: nextRun ? nextRun.toISOString() : null,
        };
      }
      return {
        title: cleanReminderTitle(input),
        recurrenceType: 'once',
        scheduleType: 'once',
        scheduleConfig: { runAtIso: nextRun ? nextRun.toISOString() : undefined },
        scheduleLabel: `On ${dayTitle} at ${timeOfDay} (${timeZone})`,
        timezone: timeZone,
        nextTriggerAt: nextRun ? nextRun.toISOString() : null,
      };
    }
  }

  // 4. Daily: "every day", "daily", "every morning", "every evening"
  if (/\b(every\s+day|daily|every\s+morning|every\s+evening|every\s+night)\b/i.test(lower)) {
    const effectiveTime = clock.matched
      ? timeOfDay
      : lower.includes('evening') || lower.includes('night')
        ? '19:00'
        : '08:00';
    const nextRun = computeNextRunAt('daily', { timeOfDay: effectiveTime }, timeZone, referenceDate);
    return {
      title: cleanReminderTitle(input),
      recurrenceType: 'daily',
      scheduleType: 'daily',
      scheduleConfig: { timeOfDay: effectiveTime },
      scheduleLabel: `Daily at ${effectiveTime} (${timeZone})`,
      timezone: timeZone,
      nextTriggerAt: nextRun ? nextRun.toISOString() : null,
    };
  }

  // 5. Monthly: "every month" / "monthly"
  if (/\b(every\s+month|monthly)\b/i.test(lower)) {
    const domMatch = lower.match(/\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/);
    const dayOfMonth = domMatch ? Math.min(28, Math.max(1, Number(domMatch[1]))) : 1;
    const nextRun = computeNextRunAt('monthly', { dayOfMonth, timeOfDay }, timeZone, referenceDate);
    return {
      title: cleanReminderTitle(input),
      recurrenceType: 'monthly',
      scheduleType: 'monthly',
      scheduleConfig: { dayOfMonth, timeOfDay },
      scheduleLabel: `Monthly on day ${dayOfMonth} at ${timeOfDay} (${timeZone})`,
      timezone: timeZone,
      nextTriggerAt: nextRun ? nextRun.toISOString() : null,
    };
  }

  // 6. Tomorrow / Today at HH:mm
  if (lower.includes('tomorrow') || lower.includes('today')) {
    const nowParts = getZonedDateParts(referenceDate, timeZone);
    const dayShift = lower.includes('tomorrow') ? 1 : 0;
    const targetRef = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + dayShift, 12, 0, 0));
    const tParts = getZonedDateParts(targetRef, timeZone);
    let runDate = zonedWallTimeToUtc(tParts.year, tParts.month, tParts.day, clock.hour, clock.minute, timeZone);
    if (runDate.getTime() <= referenceDate.getTime()) {
      runDate = new Date(referenceDate.getTime() + 3600_000);
    }
    return {
      title: cleanReminderTitle(input),
      recurrenceType: 'once',
      scheduleType: 'once',
      scheduleConfig: { runAtIso: runDate.toISOString() },
      scheduleLabel: `${lower.includes('tomorrow') ? 'Tomorrow' : 'Today'} at ${timeOfDay} (${timeZone})`,
      timezone: timeZone,
      nextTriggerAt: runDate.toISOString(),
    };
  }

  // 7. Optional Gemini structured parse fallback for ambiguous phrasing
  if (ai) {
    try {
      const resp = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: `Parse this personal reminder into a schedule.\nCurrent UTC time: ${referenceDate.toISOString()}\nUser IANA timezone: ${timeZone}\nRequest: "${input}"`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              recurrenceType: { type: Type.STRING },
              scheduleType: { type: Type.STRING },
              timeOfDay: { type: Type.STRING },
              daysOfWeek: { type: Type.ARRAY, items: { type: Type.INTEGER } },
              dayOfMonth: { type: Type.INTEGER },
              intervalMinutes: { type: Type.INTEGER },
              runAtIso: { type: Type.STRING },
            },
          },
        },
      });
      const parsed = JSON.parse(resp.text || '{}');
      const sType: ScheduleType = ['once', 'daily', 'weekly', 'monthly', 'interval'].includes(parsed.scheduleType)
        ? parsed.scheduleType
        : 'once';
      const sCfg: ScheduleConfig = {
        timeOfDay: parsed.timeOfDay || timeOfDay,
        daysOfWeek: Array.isArray(parsed.daysOfWeek) ? parsed.daysOfWeek : undefined,
        dayOfMonth: typeof parsed.dayOfMonth === 'number' ? parsed.dayOfMonth : undefined,
        intervalMinutes: typeof parsed.intervalMinutes === 'number' ? parsed.intervalMinutes : undefined,
        runAtIso: parsed.runAtIso || new Date(referenceDate.getTime() + 3600_000).toISOString(),
      };
      const next = computeNextRunAt(sType, sCfg, timeZone, referenceDate);
      return {
        title: String(parsed.title || cleanReminderTitle(input)).slice(0, 160),
        recurrenceType: ['once', 'daily', 'weekly', 'monthly', 'custom', 'deadline', 'task'].includes(parsed.recurrenceType)
          ? parsed.recurrenceType
          : 'once',
        scheduleType: sType,
        scheduleConfig: sCfg,
        scheduleLabel: `${sType} (${timeZone})`,
        timezone: timeZone,
        nextTriggerAt: next ? next.toISOString() : null,
      };
    } catch {
      // Fallback below
    }
  }

  // Default: 1 hour from reference time if no explicit schedule token detected
  const defaultRun = clock.matched
    ? computeNextRunAt('daily', { timeOfDay }, timeZone, referenceDate)!
    : new Date(referenceDate.getTime() + 3600_000);
  return {
    title: cleanReminderTitle(input),
    recurrenceType: 'once',
    scheduleType: 'once',
    scheduleConfig: { runAtIso: defaultRun.toISOString() },
    scheduleLabel: clock.matched ? `At ${timeOfDay} (${timeZone})` : `In 1 hour (${timeZone})`,
    timezone: timeZone,
    nextTriggerAt: defaultRun.toISOString(),
  };
}
