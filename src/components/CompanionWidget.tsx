import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Clock,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  PictureInPicture2,
  Send,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { MelissaAvatar2D } from './MelissaAvatar2D';
import { getAvatarPortrait } from '../constants/avatars';
import { speakBrowserFallback, stopBrowserSpeech } from '../utils/audio';
import { evaluateCheckInSchedule } from '../utils/checkInSchedule';
import type {
  AvatarImageCrop,
  MelissaExpression,
  ProactiveOffer,
  SavedAvatar,
  SystemConfig,
  UserPreferences,
} from '../types';

interface CompanionWidgetProps {
  preferences: UserPreferences;
  customAvatarUrl?: string;
  customAvatarCrop?: AvatarImageCrop;
  savedAvatar?: SavedAvatar | null;
  systemConfig: SystemConfig;
  proactiveOffers: ProactiveOffer[];
  currentExpression: MelissaExpression;
  isSpeaking?: boolean;
  standaloneMode?: boolean;
  onQuickPrompt: (prompt: string) => void;
  onExitStandalone?: () => void;
}

export function CompanionWidget({
  preferences,
  customAvatarUrl,
  customAvatarCrop,
  savedAvatar,
  systemConfig,
  proactiveOffers,
  currentExpression,
  isSpeaking = false,
  standaloneMode = false,
  onQuickPrompt,
  onExitStandalone,
}: CompanionWidgetProps) {
  const [expanded, setExpanded] = useState(standaloneMode);
  const [dismissedUntilSlot, setDismissedUntilSlot] = useState<string | null>(null);
  const [quickInput, setQuickInput] = useState('');
  const [nowTick, setNowTick] = useState(() => new Date());
  const [pipActive, setPipActive] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [readingCheckIn, setReadingCheckIn] = useState(false);

  const lastNotifiedSlotRef = useRef<string | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const pipImgRef = useRef<HTMLImageElement | null>(null);
  const pipStatusRef = useRef<HTMLDivElement | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const assistantName = preferences.assistantName || 'Melissa';
  const pendingOffer = proactiveOffers.find((o) => o.status === 'pending') || null;

  // Periodic clock tick so schedule windows evaluate cleanly every 30s
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const schedule = useMemo(
    () =>
      evaluateCheckInSchedule(
        preferences,
        systemConfig.killSwitchActive,
        nowTick
      ),
    [preferences, systemConfig.killSwitchActive, nowTick]
  );

  // If Kill Switch turns active or outside-app is disabled, immediately close any Document PiP window and release Wake Lock
  useEffect(() => {
    if (systemConfig.killSwitchActive || !preferences.outsideAppEnabled) {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
        pipWindowRef.current = null;
        pipImgRef.current = null;
        pipStatusRef.current = null;
        setPipActive(false);
      }
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => undefined);
        wakeLockRef.current = null;
        setWakeLockActive(false);
      }
    }
  }, [systemConfig.killSwitchActive, preferences.outsideAppEnabled]);

  useEffect(() => {
    return () => {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => undefined);
        wakeLockRef.current = null;
      }
      stopBrowserSpeech();
    };
  }, []);

  // Dispatch Web Notification strictly inside user-configured check-in window & never when paused/quiet
  useEffect(() => {
    if (!schedule.allowed || !schedule.activeSlot) return;
    if (lastNotifiedSlotRef.current === schedule.activeSlot) return;
    lastNotifiedSlotRef.current = schedule.activeSlot;

    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      document.visibilityState === 'hidden'
    ) {
      const body = pendingOffer
        ? `${pendingOffer.title} — Tap to review when you have a moment.`
        : `Scheduled check-in (${schedule.activeSlot}): Ready whenever you need a hand.`;
      try {
        const notif = new Notification(`${assistantName} Check-In`, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: `melissa-checkin-${schedule.activeSlot}`,
        });
        notif.onclick = () => {
          window.focus();
          if (pendingOffer) {
            onQuickPrompt(pendingOffer.suggestedPrompt);
          }
          notif.close();
        };
      } catch {
        // Ignore browser notification restrictions inside nested frames
      }
    }
  }, [schedule.allowed, schedule.activeSlot, pendingOffer, assistantName, onQuickPrompt]);

  const supportsDocPiP =
    typeof window !== 'undefined' &&
    'documentPictureInPicture' in window;

  const openDocumentPiP = async () => {
    if (systemConfig.killSwitchActive || !preferences.outsideAppEnabled) return;
    const api = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow: (opts: { width: number; height: number }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;
    if (!api) return;

    try {
      const pipWin = await api.requestWindow({ width: 320, height: 220 });
      pipWindowRef.current = pipWin;
      setPipActive(true);

      pipWin.document.title = `${assistantName} Companion`;
      pipWin.document.body.style.margin = '0';
      pipWin.document.body.style.fontFamily = 'system-ui, sans-serif';
      pipWin.document.body.style.background = '#0f172a';
      pipWin.document.body.style.color = '#f8fafc';
      pipWin.document.body.style.display = 'flex';
      pipWin.document.body.style.flexDirection = 'column';
      pipWin.document.body.style.justifyContent = 'space-between';
      pipWin.document.body.style.padding = '14px';
      pipWin.document.body.style.height = '100vh';
      pipWin.document.body.style.boxSizing = 'border-box';

      const wrap = pipWin.document.createElement('div');
      wrap.style.display = 'flex';
      wrap.style.alignItems = 'center';
      wrap.style.gap = '12px';

      const portraitPath = getAvatarPortrait(preferences.avatarId, companionExpression);
      const img = pipWin.document.createElement('img');
      img.src = customAvatarUrl || `${window.location.origin}${portraitPath}`;
      img.alt = assistantName;
      img.style.width = '56px';
      img.style.height = '56px';
      img.style.borderRadius = '12px';
      img.style.objectFit = 'cover';
      img.style.objectPosition = 'top';
      pipImgRef.current = img;

      const info = pipWin.document.createElement('div');
      const title = pipWin.document.createElement('div');
      title.textContent = assistantName;
      title.style.fontWeight = '700';
      title.style.fontSize = '15px';

      const status = pipWin.document.createElement('div');
      status.textContent = schedule.allowed
        ? schedule.reason
        : 'Waiting for your next scheduled check-in.';
      status.style.fontSize = '12px';
      status.style.color = '#94a3b8';
      status.style.marginTop = '4px';
      pipStatusRef.current = status;

      info.appendChild(title);
      info.appendChild(status);
      wrap.appendChild(img);
      wrap.appendChild(info);

      const footer = pipWin.document.createElement('div');
      footer.style.fontSize = '11px';
      footer.style.color = '#cbd5e1';
      footer.style.borderTop = '1px solid #1e293b';
      footer.style.paddingTop = '10px';
      footer.style.display = 'flex';
      footer.style.alignItems = 'center';
      footer.style.justifyContent = 'space-between';
      footer.style.gap = '8px';

      const footerText = pipWin.document.createElement('span');
      footerText.textContent = pendingOffer
        ? `Suggestion: ${pendingOffer.title}`
        : 'Quiet Companion Window · Schedule & Kill Switch Synced';

      const openBtn = pipWin.document.createElement('button');
      openBtn.type = 'button';
      openBtn.textContent = pendingOffer ? 'Review' : 'Open Chat';
      openBtn.style.padding = '5px 10px';
      openBtn.style.fontSize = '11px';
      openBtn.style.fontWeight = '600';
      openBtn.style.borderRadius = '8px';
      openBtn.style.border = 'none';
      openBtn.style.background = '#2563eb';
      openBtn.style.color = '#ffffff';
      openBtn.style.cursor = 'pointer';
      openBtn.style.flexShrink = '0';
      openBtn.addEventListener('click', () => {
        window.focus();
        if (pendingOffer) {
          onQuickPrompt(pendingOffer.suggestedPrompt);
        }
      });

      footer.appendChild(footerText);
      footer.appendChild(openBtn);

      pipWin.document.body.appendChild(wrap);
      pipWin.document.body.appendChild(footer);

      pipWin.addEventListener('pagehide', () => {
        pipWindowRef.current = null;
        pipImgRef.current = null;
        pipStatusRef.current = null;
        setPipActive(false);
      });
    } catch {
      setPipActive(false);
    }
  };

  const supportsWakeLock = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const handleToggleWakeLock = async () => {
    if (!supportsWakeLock) return;
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // Ignore release error
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        wakeLockRef.current = null;
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  };

  if (systemConfig.killSwitchActive && !standaloneMode) {
    return null;
  }

  if (!preferences.outsideAppEnabled && !standaloneMode) {
    return null;
  }

  // Strictly honor quiet hours and user-configured check-in times: never appear/pop up outside those windows
  if (!schedule.allowed && !standaloneMode) {
    return null;
  }

  if (
    !standaloneMode &&
    dismissedUntilSlot &&
    dismissedUntilSlot === schedule.activeSlot
  ) {
    return null;
  }

  const companionExpression: MelissaExpression = schedule.allowed
    ? pendingOffer
      ? 'teasing'
      : currentExpression
    : 'neutral';

  useEffect(() => {
    if (!pipActive || !pipImgRef.current) return;
    const nextPath = getAvatarPortrait(preferences.avatarId, companionExpression);
    pipImgRef.current.src = customAvatarUrl || `${window.location.origin}${nextPath}`;
    if (pipStatusRef.current) {
      pipStatusRef.current.textContent = schedule.allowed
        ? schedule.reason
        : 'Waiting for your next scheduled check-in.';
    }
  }, [pipActive, customAvatarUrl, preferences.avatarId, companionExpression, schedule.allowed, schedule.reason]);

  const checkInCopy = systemConfig.killSwitchActive
    ? systemConfig.killSwitchReason || 'Paused globally by the creator kill switch.'
    : schedule.allowed
    ? pendingOffer
      ? `Hey — ${pendingOffer.title}. Want to tackle it now?`
      : `Quick check-in (${schedule.activeSlot}). Need help with anything right now?`
    : schedule.reason;

  const handleToggleReadCheckIn = () => {
    if (readingCheckIn) {
      stopBrowserSpeech();
      setReadingCheckIn(false);
      return;
    }
    setReadingCheckIn(true);
    const ok = speakBrowserFallback(
      checkInCopy,
      {
        onEnd: () => setReadingCheckIn(false),
        onError: () => setReadingCheckIn(false),
      },
      {
        pitch: preferences.voicePitch ?? 1.0,
        rate: preferences.voiceRate ?? 1.0,
      }
    );
    if (!ok) setReadingCheckIn(false);
  };

  if (standaloneMode) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <MelissaAvatar2D
                avatarId={preferences.avatarId}
                customAvatarUrl={customAvatarUrl}
                customAvatarCrop={customAvatarCrop}
                savedAvatar={savedAvatar}
                expression={companionExpression}
                assistantName={assistantName}
                isSpeaking={isSpeaking}
                paused={systemConfig.killSwitchActive}
                reducedMotion={Boolean(preferences.reducedMotion)}
                size="md"
              />
              <div className="min-w-0">
                <h1 className="text-base font-display font-bold text-slate-900 dark:text-white truncate">
                  {assistantName} Companion
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Outside-App Companion · {preferences.testingGround}
                </p>
              </div>
            </div>
            {onExitStandalone && (
              <button
                type="button"
                onClick={onExitStandalone}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0"
              >
                Open Full App
              </button>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                <span>{schedule.allowed ? 'Active Check-In Window' : 'Scheduled Standby'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {!systemConfig.killSwitchActive && (
                  <button
                    type="button"
                    onClick={handleToggleReadCheckIn}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    {readingCheckIn ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    <span>{readingCheckIn ? 'Stop' : 'Read Aloud'}</span>
                  </button>
                )}
                {supportsWakeLock && !systemConfig.killSwitchActive && (
                  <button
                    type="button"
                    onClick={() => void handleToggleWakeLock()}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                      wakeLockActive
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    <span>{wakeLockActive ? 'Screen Awake' : 'Keep Awake'}</span>
                  </button>
                )}
              </div>
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {checkInCopy}
            </p>
          </div>

          {!systemConfig.killSwitchActive && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickInput.trim()) return;
                onQuickPrompt(quickInput.trim());
                setQuickInput('');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder={`Ask ${assistantName}...`}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!quickInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed bottom-16 md:bottom-5 right-4 z-40 max-w-xs w-[calc(100vw-2rem)] sm:w-80">
      {!expanded ? (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="flex items-center gap-2.5 p-2 pr-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-lg hover:border-blue-500 transition-colors"
          >
            <MelissaAvatar2D
              avatarId={preferences.avatarId}
              customAvatarUrl={customAvatarUrl}
              customAvatarCrop={customAvatarCrop}
              savedAvatar={savedAvatar}
              expression={companionExpression}
              assistantName={assistantName}
              isSpeaking={isSpeaking}
              reducedMotion={Boolean(preferences.reducedMotion)}
              size="sm"
            />
            <div className="text-left min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {assistantName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                {schedule.allowed ? 'Check-in window active' : `Next: ${schedule.nextScheduledTime || 'Off'}`}
              </p>
            </div>
            <Maximize2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {assistantName} Companion
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {supportsDocPiP && (
                <button
                  type="button"
                  onClick={() => void openDocumentPiP()}
                  title={pipActive ? 'Floating window open' : 'Pop out desktop companion window'}
                  className="p-1 text-slate-400 hover:text-blue-600 transition-colors"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Collapse companion widget"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setDismissedUntilSlot(schedule.activeSlot);
                  setExpanded(false);
                }}
                aria-label="Hide until next check-in"
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              <MelissaAvatar2D
                avatarId={preferences.avatarId}
                customAvatarUrl={customAvatarUrl}
                customAvatarCrop={customAvatarCrop}
                savedAvatar={savedAvatar}
                expression={companionExpression}
                assistantName={assistantName}
                isSpeaking={isSpeaking}
                reducedMotion={Boolean(preferences.reducedMotion)}
                size="md"
              />
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed">
                  {checkInCopy}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {schedule.allowed
                    ? `Active slot: ${schedule.activeSlot}`
                    : schedule.nextScheduledTime
                    ? `Next window: ${schedule.nextScheduledTime}`
                    : 'Scheduled standby'}
                </p>
              </div>
            </div>

            {pendingOffer && schedule.allowed && (
              <button
                type="button"
                onClick={() => onQuickPrompt(pendingOffer.suggestedPrompt)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Open Suggested Task</span>
              </button>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickInput.trim()) return;
                onQuickPrompt(quickInput.trim());
                setQuickInput('');
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                placeholder={`Quick message to ${assistantName}...`}
                className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={!quickInput.trim()}
                aria-label="Send quick message"
                className="p-2 text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
