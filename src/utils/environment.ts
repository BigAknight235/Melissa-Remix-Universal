import type { DetectedEnvironment } from '../types';

const DEVICE_ID_STORAGE_KEY = 'melissa_device_id';
const LEGACY_DEVICE_ID_STORAGE_KEY = 'kestrel_device_id';

export function getOrCreateDeviceId(): string {
  try {
    const existing =
      localStorage.getItem(DEVICE_ID_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      localStorage.setItem(DEVICE_ID_STORAGE_KEY, existing);
      return existing;
    }
    const generated = `dev_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function detectDeviceEnvironment(): DetectedEnvironment {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const width = typeof window !== 'undefined' ? window.innerWidth : 1440;

  let osVersion = 'Unknown OS';
  if (/Windows NT 10\.0/.test(ua)) osVersion = 'Windows 10/11';
  else if (/Mac OS X/.test(ua)) {
    const match = ua.match(/Mac OS X ([0-9_]+)/);
    osVersion = match ? `macOS ${match[1].replace(/_/g, '.')}` : 'macOS';
  } else if (/Android/.test(ua)) {
    const match = ua.match(/Android ([0-9.]+)/);
    osVersion = match ? `Android ${match[1]}` : 'Android';
  } else if (/iPhone|iPad|iPod/.test(ua)) {
    const match = ua.match(/OS ([0-9_]+)/);
    osVersion = match ? `iOS ${match[1].replace(/_/g, '.')}` : 'iOS';
  } else if (/Linux/.test(ua)) {
    osVersion = 'Linux';
  }

  let browserInfo = 'Web Browser';
  if (/Edg\//.test(ua)) browserInfo = 'Microsoft Edge';
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browserInfo = 'Google Chrome';
  else if (/Firefox\//.test(ua)) browserInfo = 'Mozilla Firefox';
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browserInfo = 'Apple Safari';

  let platformType: 'laptop' | 'phone' | 'tablet' = 'laptop';
  if (/Mobi|Android.*Mobile|iPhone|iPod/.test(ua) || width < 640) {
    platformType = 'phone';
  } else if (/iPad|Tablet/.test(ua) || (width >= 640 && width < 1024 && /Touch/.test(ua))) {
    platformType = 'tablet';
  }

  const timezone =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC';
  const localTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const deviceName =
    platformType === 'phone'
      ? `Personal Phone (${osVersion})`
      : platformType === 'tablet'
      ? `Personal Tablet (${osVersion})`
      : `Personal Laptop (${osVersion})`;

  return {
    deviceId: getOrCreateDeviceId(),
    deviceName: deviceName.slice(0, 78),
    platformType,
    osVersion: osVersion.slice(0, 78),
    browserInfo: browserInfo.slice(0, 78),
    timezone: timezone.slice(0, 58),
    localTime,
    viewportWidth: width,
  };
}

export function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    const d = (ts as { toDate: () => Date }).toDate();
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  if (ts instanceof Date) {
    return ts.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  return 'Synced';
}
