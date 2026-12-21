import { useEffect, useState } from 'react';
import {
  Bell,
  Clock,
  Laptop,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sparkles,
  Tablet,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AvatarCreatorView } from './AvatarCreatorView';
import { CustomAvatarSection } from './CustomAvatarSection';
import { MelissaAvatar2D } from './MelissaAvatar2D';
import { PWAInstallButton } from './PWAInstallButton';
import { VoiceStudioSection } from './VoiceStudioSection';
import { AVATAR_PRESETS, getAvatarPreset } from '../constants/avatars';
import {
  resetToMelissaDefault,
  updatePreferences,
  updateUserProfileDisplayName,
  upsertDeviceContext,
} from '../services/firestoreService';
import { evaluateCheckInSchedule } from '../utils/checkInSchedule';
import { formatTimestamp } from '../utils/environment';
import type {
  AccentColor,
  AvatarPresetId,
  CustomAvatar,
  CustomVoice,
  DetectedEnvironment,
  PersonaMode,
  PersonalityTone,
  SavedAvatar,
  SyncedDevice,
  SystemConfig,
  TestingGround,
  UserPreferences,
  VerbosityLevel,
} from '../types';

type CustomizationSectionTab = 'avatar' | 'identity' | 'voice' | 'uploads' | 'schedule' | 'accessibility';

interface CustomizationViewProps {
  uid: string;
  userDisplayName: string;
  onDisplayNameUpdated?: (name: string) => void;
  preferences: UserPreferences;
  customVoices: CustomVoice[];
  customAvatars: CustomAvatar[];
  savedAvatars: SavedAvatar[];
  devices: SyncedDevice[];
  environment: DetectedEnvironment;
  systemConfig: SystemConfig;
  onOpenCompanionMode?: () => void;
}

const PERSONA_OPTIONS: Array<{ id: PersonaMode; label: string; desc: string }> = [
  { id: 'peer', label: 'Sharp Peer', desc: 'Natural human phrasing, direct and collaborative.' },
  { id: 'chief_of_staff', label: 'Chief of Staff', desc: 'Prioritized executive clarity and action steps.' },
  { id: 'technical', label: 'Systems Engineer', desc: 'Reproducible commands, precision, minimal fluff.' },
  { id: 'companion', label: 'Warm Companion', desc: 'Attentive, conversational, emotionally grounded.' },
];

const VERBOSITY_OPTIONS: Array<{ id: VerbosityLevel; label: string }> = [
  { id: 'concise', label: 'Concise' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'detailed', label: 'Detailed' },
];

const ACCENT_OPTIONS: Array<{ id: AccentColor; label: string; swatchClass: string }> = [
  { id: 'blue', label: 'Cobalt Blue', swatchClass: 'bg-blue-600' },
  { id: 'violet', label: 'Iris Violet', swatchClass: 'bg-violet-600' },
  { id: 'rose', label: 'Blush Rose', swatchClass: 'bg-rose-600' },
  { id: 'emerald', label: 'Forest Emerald', swatchClass: 'bg-emerald-600' },
  { id: 'amber', label: 'Warm Amber', swatchClass: 'bg-amber-500' },
  { id: 'slate', label: 'Monochrome Slate', swatchClass: 'bg-slate-600' },
];

const FREQUENCY_OPTIONS = [
  { value: 0, label: 'Only at exact check-in times' },
  { value: 60, label: 'Every 60 minutes (inside active window)' },
  { value: 120, label: 'Every 2 hours (inside active window)' },
  { value: 180, label: 'Every 3 hours (inside active window)' },
  { value: 240, label: 'Every 4 hours (inside active window)' },
];

export function CustomizationView({
  uid,
  userDisplayName,
  onDisplayNameUpdated,
  preferences,
  customVoices,
  customAvatars,
  savedAvatars,
  devices,
  environment,
  systemConfig,
  onOpenCompanionMode,
}: CustomizationViewProps) {
  const [sectionTab, setSectionTab] = useState<CustomizationSectionTab>('avatar');
  const [confirmGlobalReset, setConfirmGlobalReset] = useState(false);
  const [assistantName, setAssistantName] = useState(preferences.assistantName);
  const [savingName, setSavingName] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState(userDisplayName);
  const [userBioDraft, setUserBioDraft] = useState(preferences.userBio || '');
  const [customInstructionsDraft, setCustomInstructionsDraft] = useState(
    preferences.customInstructions || ''
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [syncingDevice, setSyncingDevice] = useState(false);
  const [newCheckInTime, setNewCheckInTime] = useState('12:30');
  const [notifPermission, setNotifPermission] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setAssistantName(preferences.assistantName);
  }, [preferences.assistantName]);

  useEffect(() => {
    setDisplayNameDraft(userDisplayName);
  }, [userDisplayName]);

  useEffect(() => {
    setUserBioDraft(preferences.userBio || '');
  }, [preferences.userBio]);

  useEffect(() => {
    setCustomInstructionsDraft(preferences.customInstructions || '');
  }, [preferences.customInstructions]);

  const currentAvatarId: AvatarPresetId = preferences.avatarId || 'melissa_classic';
  const currentTone: PersonalityTone = preferences.personalityTone || 'tsundere_warm';
  const currentAccent: AccentColor = preferences.accentColor || 'blue';
  const activeCustomAvatar = preferences.activeCustomAvatarId
    ? customAvatars.find((a) => a.id === preferences.activeCustomAvatarId && a.kind === 'assistant') ||
      null
    : null;
  const activeCustomVoice = preferences.activeCustomVoiceId
    ? customVoices.find((v) => v.id === preferences.activeCustomVoiceId) || null
    : null;
  const checkInTimes = preferences.checkInTimes || ['09:00', '14:00', '19:00'];
  const checkInFreq = preferences.checkInFrequencyMinutes ?? 0;
  const quietStart = preferences.quietHoursStart || '22:00';
  const quietEnd = preferences.quietHoursEnd || '07:30';
  const scheduleStatus = evaluateCheckInSchedule(preferences, systemConfig.killSwitchActive);

  const safeUpdatePreferences = async (patch: Parameters<typeof updatePreferences>[1], successNotice?: string) => {
    try {
      await updatePreferences(uid, patch);
      if (successNotice) setNotice(successNotice);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to save preferences.');
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assistantName.trim() || savingName) return;
    setSavingName(true);
    setNotice(null);
    try {
      await updatePreferences(uid, { assistantName: assistantName.trim() });
      setNotice('Your personal assistant name is saved for your account only.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to save assistant name.');
    } finally {
      setSavingName(false);
    }
  };

  const handleSavePersonalProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setSavingProfile(true);
    setNotice(null);
    try {
      const cleanName = displayNameDraft.trim();
      if (cleanName) {
        await updateUserProfileDisplayName(uid, cleanName);
        onDisplayNameUpdated?.(cleanName);
      }
      await updatePreferences(uid, {
        userBio: userBioDraft.trim(),
        customInstructions: customInstructionsDraft.trim(),
      });
      setNotice('Saved your profile, bio, and custom instructions.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to save profile customization.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSelectAvatarPreset = async (presetId: AvatarPresetId) => {
    const preset = getAvatarPreset(presetId);
    setNotice(null);
    const shouldSuggestPresetName = AVATAR_PRESETS.some(
      (p) => p.defaultName.toLowerCase() === preferences.assistantName.trim().toLowerCase()
    );
    await safeUpdatePreferences(
      {
        avatarId: preset.id,
        activeCustomAvatarId: '',
        activeCustomVoiceId: '',
        voiceName: preset.linkedVoice,
        personalityTone: preset.defaultTone,
        ...(shouldSuggestPresetName ? { assistantName: preset.defaultName } : {}),
      },
      `Applied ${preset.label} with linked voice ${preset.linkedVoice} for your workspace only.`
    );
  };

  const handleManualSync = async () => {
    setSyncingDevice(true);
    setNotice(null);
    try {
      await upsertDeviceContext(
        uid,
        environment,
        preferences.testingGround === environment.platformType
      );
      setNotice('Device telemetry and cross-platform state synchronized.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to synchronize device telemetry.');
    } finally {
      setSyncingDevice(false);
    }
  };

  const handleAddCheckInTime = () => {
    if (!/^\d{2}:\d{2}$/.test(newCheckInTime)) return;
    if (checkInTimes.includes(newCheckInTime)) return;
    const next = [...checkInTimes, newCheckInTime].sort().slice(0, 6);
    void safeUpdatePreferences({ checkInTimes: next });
  };

  const handleRemoveCheckInTime = (timeToRemove: string) => {
    const next = checkInTimes.filter((t) => t !== timeToRemove);
    void safeUpdatePreferences({ checkInTimes: next });
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotifPermission('unsupported');
      return;
    }
    const result = await Notification.requestPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      setNotice('Browser notifications allowed during your scheduled check-in times.');
    }
  };

  const handleSendTestNotification = () => {
    if (systemConfig.killSwitchActive || typeof Notification === 'undefined' || Notification.permission !== 'granted') {
      return;
    }
    try {
      const n = new Notification(`${preferences.assistantName} Check-In Test`, {
        body: 'Desktop & phone notifications are working for your scheduled check-ins.',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: 'melissa-test-notification',
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
      setNotice('Sent a test notification.');
    } catch {
      setNotice('Notification blocked by embedded frame—install the PWA or open in its own tab to test.');
    }
  };

  const activeSavedAvatar = preferences.activeSavedAvatarId
    ? savedAvatars.find((a) => a.id === preferences.activeSavedAvatarId) || null
    : null;

  const handleGlobalResetMelissa = async () => {
    try {
      await resetToMelissaDefault(uid);
      setConfirmGlobalReset(false);
      setNotice('Reset to default Melissa name, portrait, voice, and personality for your account.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to reset to Melissa default.');
    }
  };

  return (
    <div className="space-y-5">
      {systemConfig.killSwitchActive && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-200">
          {systemConfig.killSwitchReason ||
            `${preferences.assistantName} is currently paused by her creator.`}
        </div>
      )}

      {/* Clean Section Navigation Tabs + Always-Visible Reset notice */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'avatar', label: 'Avatar Studio' },
              { id: 'identity', label: 'Identity & Persona' },
              { id: 'voice', label: 'Voice Studio' },
              { id: 'uploads', label: 'Uploads & Profile' },
              { id: 'accessibility', label: 'Display & Access' },
              { id: 'schedule', label: 'Schedule & Devices' },
            ] as Array<{ id: CustomizationSectionTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionTab(tab.id)}
              className={`min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-xl border whitespace-nowrap shrink-0 transition-colors ${
                sectionTab === tab.id
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {sectionTab !== 'avatar' &&
          (confirmGlobalReset ? (
            <div className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl px-2.5 py-1">
              <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                Reset to Melissa?
              </span>
              <button
                type="button"
                onClick={() => void handleGlobalResetMelissa()}
                className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-white bg-amber-600 rounded-lg"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmGlobalReset(false)}
                className="min-h-[34px] px-2 py-1 text-xs text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmGlobalReset(true)}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Melissa</span>
            </button>
          ))}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-blue-800 dark:text-blue-200"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-blue-600 dark:text-blue-400 hover:opacity-75"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Full Character Creator & Avatar Studio */}
      {sectionTab === 'avatar' && (
        <AvatarCreatorView
          uid={uid}
          preferences={preferences}
          savedAvatars={savedAvatars}
          customAvatars={customAvatars}
          systemConfig={systemConfig}
          onNotice={setNotice}
        />
      )}

      {/* 2D Face, Linked Voice Presets & Name */}
      {sectionTab === 'identity' && (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-white">
              2D Face, Linked Voice &amp; Personal Identity
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              All face, voice, tone, and name settings save strictly to your own account—never altering Melissa for anyone else.
            </p>
          </div>

          <div className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
            <MelissaAvatar2D
              avatarId={currentAvatarId}
              customAvatarUrl={activeCustomAvatar?.imageDataUrl}
              customAvatarCrop={preferences.customAvatarCrop}
              savedAvatar={activeSavedAvatar}
              expression="happy"
              assistantName={preferences.assistantName}
              reducedMotion={Boolean(preferences.reducedMotion)}
              size="sm"
            />
            <div className="text-xs">
              <p className="font-semibold text-slate-900 dark:text-white">
                {preferences.assistantName}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Voice: {activeCustomVoice ? activeCustomVoice.name : preferences.voiceName}
              </p>
            </div>
          </div>
        </div>

        {/* Linked 2D Face + Voice Presets */}
        <div className="space-y-2.5">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Select a 2D Face &amp; Linked Voice Preset
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {AVATAR_PRESETS.map((preset) => {
              const selected = !activeCustomAvatar && currentAvatarId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void handleSelectAvatarPreset(preset.id)}
                  className={`text-left p-3.5 rounded-xl border transition-colors flex flex-col gap-3 ${
                    selected
                      ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <MelissaAvatar2D
                      avatarId={preset.id}
                      expression="happy"
                      assistantName={preset.defaultName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {preset.label}
                      </p>
                      <p className="text-[11px] text-blue-600 dark:text-blue-400 truncate">
                        {preset.linkedVoiceLabel}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSaveName} className="flex flex-col sm:flex-row sm:items-end gap-3 max-w-md">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Custom Assistant Name (Default: Melissa)
            </label>
            <input
              type="text"
              maxLength={40}
              value={assistantName}
              onChange={(e) => setAssistantName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <button
            type="submit"
            disabled={savingName || !assistantName.trim()}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {savingName ? 'Saving...' : 'Save Name'}
          </button>
        </form>

        {/* Personality Tone */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Personality Tone
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <button
              type="button"
              onClick={() => void safeUpdatePreferences({ personalityTone: 'tsundere_warm' })}
              className={`text-left p-4 rounded-xl border transition-colors space-y-1 ${
                currentTone === 'tsundere_warm'
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Tsundere, Kind &amp; Hardworking (Melissa Default)
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Lightly teasing and playful on the surface while deeply caring, hardworking, and kind beneath.
              </p>
            </button>

            <button
              type="button"
              onClick={() => void safeUpdatePreferences({ personalityTone: 'balanced_warm' })}
              className={`text-left p-4 rounded-xl border transition-colors space-y-1 ${
                currentTone === 'balanced_warm'
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Warm &amp; Direct
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Steady, gentle, and natural dialogue without playful teasing.
              </p>
            </button>
          </div>
        </div>

        {/* Persona Selection */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Working Persona Mode
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {PERSONA_OPTIONS.map((opt) => {
              const active = preferences.persona === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void safeUpdatePreferences({ persona: opt.id })}
                  className={`text-left p-4 rounded-xl border transition-colors space-y-1 ${
                    active
                      ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{opt.label}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Verbosity */}
        <div className="space-y-2 pt-2">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Response Verbosity
          </p>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
            {VERBOSITY_OPTIONS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => void safeUpdatePreferences({ verbosity: v.id })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  preferences.verbosity === v.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        {/* Behavioral Switches */}
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Auto-Speak Replies
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatically synthesize spoken audio whenever Melissa finishes a response.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void safeUpdatePreferences({ voiceAutoSpeak: !preferences.voiceAutoSpeak })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                preferences.voiceAutoSpeak
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {preferences.voiceAutoSpeak ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Adaptive Learning &amp; Proactive Predictions
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Learn durable habits across conversations and surface proactive next-step suggestions.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void safeUpdatePreferences({
                  adaptiveLearningEnabled: !preferences.adaptiveLearningEnabled,
                })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                preferences.adaptiveLearningEnabled
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {preferences.adaptiveLearningEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Live Web Search Grounding
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Attach real-time web citations when answering current-events or research queries.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void safeUpdatePreferences({
                  webGroundingEnabled: !preferences.webGroundingEnabled,
                })
              }
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                preferences.webGroundingEnabled
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {preferences.webGroundingEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Workspace Appearance
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Synchronized Light and Dark surface palette across your account.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['light', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => void safeUpdatePreferences({ theme: t })}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    preferences.theme === t
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-blue-600" />
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Accent Color Theme
                </p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customize buttons, highlights, and active states across your workspace.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_OPTIONS.map((accent) => {
                const active = currentAccent === accent.id;
                return (
                  <button
                    key={accent.id}
                    type="button"
                    aria-label={`Select ${accent.label} accent`}
                    title={accent.label}
                    onClick={() => void safeUpdatePreferences({ accentColor: accent.id })}
                    className={`w-7 h-7 rounded-full transition-transform ${accent.swatchClass} ${
                      active
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-110'
                        : 'opacity-80 hover:opacity-100 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Preferred Testing Ground
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Designate a personal laptop or phone as your primary low-risk beta testing ground.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['laptop', 'phone'] as TestingGround[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => void safeUpdatePreferences({ testingGround: g })}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                    preferences.testingGround === g
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        </div>

        {notice && (
          <p className="text-xs text-blue-600 dark:text-blue-400">{notice}</p>
        )}
      </div>
      )}

      {/* Voice Pitch, Speech Rate & Custom Voice Creation Studio */}
      {sectionTab === 'voice' && (
      <VoiceStudioSection
        uid={uid}
        preferences={preferences}
        customVoices={customVoices}
        environment={environment}
        systemConfig={systemConfig}
        onNotice={setNotice}
      />
      )}

      {/* Image Uploads & Custom Portrait Gallery */}
      {sectionTab === 'uploads' && (
      <>
      <CustomAvatarSection
        uid={uid}
        preferences={preferences}
        customAvatars={customAvatars}
        userDisplayName={userDisplayName}
        onNotice={setNotice}
      />

      {/* Personal Profile, Bio & Custom Instructions */}
      <form
        onSubmit={handleSavePersonalProfile}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Your Profile &amp; Custom Instructions
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Tell {preferences.assistantName} how to address you and any rules or preferences to follow in every conversation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Your Display Name
            </label>
            <input
              type="text"
              maxLength={80}
              value={displayNameDraft}
              onChange={(e) => setDisplayNameDraft(e.target.value)}
              placeholder="How you appear in your workspace"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              About You (Bio / Context)
            </label>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {userBioDraft.length}/500
            </span>
          </div>
          <textarea
            rows={2}
            maxLength={500}
            value={userBioDraft}
            onChange={(e) => setUserBioDraft(e.target.value)}
            placeholder="e.g., Role, projects you focus on, preferred tools, timezone habits..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Custom Instructions for {preferences.assistantName}
            </label>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {customInstructionsDraft.length}/1000
            </span>
          </div>
          <textarea
            rows={3}
            maxLength={1000}
            value={customInstructionsDraft}
            onChange={(e) => setCustomInstructionsDraft(e.target.value)}
            placeholder="e.g., Start with a quick summary, use bullet lists for steps, challenge my assumptions kindly..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 resize-none"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl transition-colors"
          >
            {savingProfile ? 'Saving...' : 'Save Profile & Instructions'}
          </button>
        </div>
      </form>
      </>
      )}

      {/* Accessibility, Readability & Motion Settings */}
      {sectionTab === 'accessibility' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Accessibility, Readability &amp; Display
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Saved privately to your account and applied instantly on desktop and phone.
            </p>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">Larger Text</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Increases reading size across chats, menus, and forms for easier scanning.
                </p>
              </div>
              <button
                type="button"
                aria-pressed={Boolean(preferences.largeText)}
                onClick={() =>
                  void safeUpdatePreferences(
                    { largeText: !preferences.largeText },
                    preferences.largeText ? 'Standard text size restored.' : 'Larger text enabled.'
                  )
                }
                className={`min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  preferences.largeText
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {preferences.largeText ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">High Contrast</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Boosts contrast and crisper borders on cards, buttons, and inputs.
                </p>
              </div>
              <button
                type="button"
                aria-pressed={Boolean(preferences.highContrast)}
                onClick={() =>
                  void safeUpdatePreferences(
                    { highContrast: !preferences.highContrast },
                    preferences.highContrast ? 'Standard contrast restored.' : 'High contrast enabled.'
                  )
                }
                className={`min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  preferences.highContrast
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {preferences.highContrast ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">Reduced Motion</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pauses avatar breathing/blinking loops and minimizes UI transitions.
                </p>
              </div>
              <button
                type="button"
                aria-pressed={Boolean(preferences.reducedMotion)}
                onClick={() =>
                  void safeUpdatePreferences(
                    { reducedMotion: !preferences.reducedMotion },
                    preferences.reducedMotion ? 'Standard motion restored.' : 'Reduced motion enabled.'
                  )
                }
                className={`min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  preferences.reducedMotion
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {preferences.reducedMotion ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="py-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">Theme Mode</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Switch smoothly between Light and Dark appearance.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(['light', 'dark'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => void safeUpdatePreferences({ theme: t })}
                    className={`min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                      preferences.theme === t
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-blue-600" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Accent Color</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Matches highlights and primary buttons across your workspace.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_OPTIONS.map((accent) => {
                  const active = currentAccent === accent.id;
                  return (
                    <button
                      key={accent.id}
                      type="button"
                      aria-label={`Select ${accent.label} accent`}
                      title={accent.label}
                      onClick={() => void safeUpdatePreferences({ accentColor: accent.id })}
                      className={`w-8 h-8 rounded-full transition-transform ${accent.swatchClass} ${
                        active
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-110'
                          : 'opacity-80 hover:opacity-100 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Outside-App Companion, PWA & Scheduled Check-Ins */}
      {sectionTab === 'schedule' && (
      <>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600" />
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Appear Outside the App &amp; Check-In Schedule
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Enable Melissa&apos;s floating companion widget, Document Picture-in-Picture window, and scheduled check-in notifications. She never interrupts outside your chosen times or while paused.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() =>
                void safeUpdatePreferences({
                  outsideAppEnabled: !preferences.outsideAppEnabled,
                })
              }
              className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                preferences.outsideAppEnabled
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {preferences.outsideAppEnabled ? 'Outside-App: ON' : 'Outside-App: OFF'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-200 dark:border-slate-800">
          {/* Check-In Times */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Clock className="w-3.5 h-3.5" />
              <span>Scheduled Check-In Times ({checkInTimes.length}/6)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {checkInTimes.map((t) => (
                <div
                  key={t}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200"
                >
                  <span>{t}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCheckInTime(t)}
                    aria-label={`Remove ${t}`}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={newCheckInTime}
                onChange={(e) => setNewCheckInTime(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={checkInTimes.length >= 6}
                onClick={handleAddCheckInTime}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Time</span>
              </button>
            </div>
          </div>

          {/* Cadence, Quiet Hours & Browser Notifications */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Check-In Frequency
              </label>
              <select
                value={checkInFreq}
                onChange={(e) =>
                  void safeUpdatePreferences({
                    checkInFrequencyMinutes: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {FREQUENCY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Quiet Hours Start
                </label>
                <input
                  type="time"
                  value={quietStart}
                  onChange={(e) =>
                    void safeUpdatePreferences({ quietHoursStart: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Quiet Hours End
                </label>
                <input
                  type="time"
                  value={quietEnd}
                  onChange={(e) =>
                    void safeUpdatePreferences({ quietHoursEnd: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Web Notification status: {notifPermission} · {scheduleStatus.reason}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
                  <button
                    type="button"
                    disabled={systemConfig.killSwitchActive}
                    onClick={() => void handleRequestNotifications()}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg"
                  >
                    Allow Notifications
                  </button>
                )}
                {notifPermission === 'granted' && !systemConfig.killSwitchActive && (
                  <button
                    type="button"
                    onClick={handleSendTestNotification}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                  >
                    Send Test Notification
                  </button>
                )}
                {preferences.outsideAppEnabled && !systemConfig.killSwitchActive && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenCompanionMode) {
                        onOpenCompanionMode();
                      } else if (typeof window !== 'undefined') {
                        window.location.assign('/?companion=1');
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors"
                  >
                    Open Companion View
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Honest Web/PWA vs Native App Capability Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Works Now in Web App &amp; Installed PWA
            </p>
            <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1 list-disc pl-4">
              <li>Installable on desktop &amp; phone home screens with Quick Chat, Voice Command, Calendar/Mail, and Companion shortcuts plus OS Share Target.</li>
              <li>2D animated companion widget, Document Picture-in-Picture floating window, Media Session lock-screen controls, and Screen Wake Lock standby mode.</li>
              <li>Offline Firestore cache, browser voice fallback, read-only local folder scanning, and scheduled Web Notifications inside your active hours.</li>
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Requires a Future Native Desktop or Phone App
            </p>
            <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1 list-disc pl-4">
              <li>Always-on system-level desktop overlay over every native window or Android/iOS home-screen live wallpaper.</li>
              <li>True background wake-word listening when the browser/PWA is completely closed.</li>
              <li>Direct one-click local file-system moves (currently uses user-approved scripts for safety).</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Cross-Platform Sync & Environmental Awareness */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
              Cross-Platform Synced Devices &amp; Environment
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Current runtime: {environment.osVersion} · {environment.browserInfo} · {environment.timezone} ({environment.viewportWidth}px viewport)
            </p>
          </div>
          <button
            type="button"
            onClick={handleManualSync}
            disabled={syncingDevice}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{syncingDevice ? 'Syncing...' : 'Sync This Device'}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          {devices.map((dev) => (
            <div key={dev.id} className="py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {dev.platformType === 'phone' ? (
                  <Smartphone className="w-4 h-4 text-slate-500 shrink-0" />
                ) : dev.platformType === 'tablet' ? (
                  <Tablet className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <Laptop className="w-4 h-4 text-slate-500 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {dev.deviceName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {dev.osVersion} · {dev.browserInfo} · {dev.timezone}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  {dev.id === environment.deviceId ? 'This session' : 'Synced'}
                </p>
                <p className="text-[11px] text-slate-400 tabular-nums">
                  {formatTimestamp(dev.lastSyncedAt)}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
      </>
      )}
    </div>
  );
}
