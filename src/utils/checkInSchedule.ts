import type { UserPreferences } from '../types';

export interface CheckInScheduleEvaluation {
  allowed: boolean;
  reason: string;
  activeSlot: string | null;
  nextScheduledTime: string | null;
}

function parseMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function isWithinQuietHours(
  nowMinutes: number,
  quietStart?: string,
  quietEnd?: string
): boolean {
  const start = parseMinutes(quietStart);
  const end = parseMinutes(quietEnd);
  if (start === null || end === null || start === end) return false;
  if (start < end) {
    return nowMinutes >= start && nowMinutes < end;
  }
  // Overnight quiet hours (e.g. 22:00 -> 07:30)
  return nowMinutes >= start || nowMinutes < end;
}

export function evaluateCheckInSchedule(
  preferences: UserPreferences,
  killSwitchActive: boolean,
  now: Date = new Date()
): CheckInScheduleEvaluation {
  if (killSwitchActive) {
    return {
      allowed: false,
      reason: 'Paused globally by the creator kill switch.',
      activeSlot: null,
      nextScheduledTime: null,
    };
  }

  if (!preferences.outsideAppEnabled) {
    return {
      allowed: false,
      reason: 'Outside-app check-ins are turned off.',
      activeSlot: null,
      nextScheduledTime: null,
    };
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (
    isWithinQuietHours(
      nowMinutes,
      preferences.quietHoursStart,
      preferences.quietHoursEnd
    )
  ) {
    return {
      allowed: false,
      reason: `Quiet hours active (${preferences.quietHoursStart}–${preferences.quietHoursEnd}).`,
      activeSlot: null,
      nextScheduledTime: preferences.quietHoursEnd || null,
    };
  }

  const times = (preferences.checkInTimes || [])
    .map((t) => ({ raw: t, mins: parseMinutes(t) }))
    .filter((t): t is { raw: string; mins: number } => t.mins !== null)
    .sort((a, b) => a.mins - b.mins);

  if (times.length === 0) {
    return {
      allowed: false,
      reason: 'No check-in times configured.',
      activeSlot: null,
      nextScheduledTime: null,
    };
  }

  const freq = preferences.checkInFrequencyMinutes ?? 0;

  // Exact scheduled check-in times (5-minute delivery window starting at scheduled minute)
  const matchingSlot = times.find(
    (t) => nowMinutes >= t.mins && nowMinutes < t.mins + 5
  );

  // If user also enabled an interval frequency (e.g., every 60/120 mins), only fire between their first and last configured check-in times
  let matchingIntervalSlot: string | null = null;
  if (!matchingSlot && freq > 0) {
    const windowStart = times[0].mins;
    const windowEnd = times[times.length - 1].mins;
    if (nowMinutes >= windowStart && nowMinutes <= windowEnd) {
      const elapsed = nowMinutes - windowStart;
      if (elapsed % freq < 5) {
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        matchingIntervalSlot = `${hh}:${mm}`;
      }
    }
  }

  const nextTime =
    times.find((t) => t.mins > nowMinutes)?.raw || times[0].raw;

  if (matchingSlot) {
    return {
      allowed: true,
      reason: `Within scheduled check-in window (${matchingSlot.raw}).`,
      activeSlot: matchingSlot.raw,
      nextScheduledTime: nextTime,
    };
  }

  if (matchingIntervalSlot) {
    return {
      allowed: true,
      reason: `Within configured ${freq}-minute check-in cadence.`,
      activeSlot: matchingIntervalSlot,
      nextScheduledTime: nextTime,
    };
  }

  return {
    allowed: false,
    reason: `Outside your configured check-in times (next at ${nextTime}).`,
    activeSlot: null,
    nextScheduledTime: nextTime,
  };
}
