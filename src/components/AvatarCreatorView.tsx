import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  ImagePlus,
  Lock,
  Palette,
  Redo2,
  RotateCcw,
  Save,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Volume2,
} from 'lucide-react';
import { CustomAvatarSVG } from './CustomAvatarSVG';
import { MelissaAvatar2D } from './MelissaAvatar2D';
import { AVATAR_PRESETS, getAvatarPreset } from '../constants/avatars';
import {
  AVATAR_BUILDER_PRESETS,
  BACKGROUND_OPTIONS,
  BLUSH_COLORS,
  DEFAULT_VOICE_BY_HINT,
  EARRINGS_OPTIONS,
  EYE_COLORS,
  EYE_SHAPES,
  EYEBROW_STYLES,
  FACE_SHAPES,
  FACIAL_HAIR_STYLES,
  FOOTWEAR_OPTIONS,
  FRECKLES_STYLES,
  GLASSES_OPTIONS,
  HAIR_ACCESSORY_OPTIONS,
  HAIR_COLORS,
  HAIR_STYLES,
  JEWELRY_OPTIONS,
  LEGWEAR_OPTIONS,
  LIPSTICK_COLORS,
  MOOD_OPTIONS,
  NOSE_STYLES,
  OUTFIT_COLORS,
  OUTFIT_OPTIONS,
  SKIN_TONES,
  VOICE_HINT_OPTIONS,
  VOICE_STYLE_OPTIONS,
  mapMoodToExpression,
} from '../constants/avatarCreator';
import { getAuthHeaders } from '../firebase';
import {
  createCustomAvatar,
  createSavedAvatar,
  deleteSavedAvatar,
  resetToMelissaDefault,
  updatePreferences,
  updateSavedAvatar,
} from '../services/firestoreService';
import {
  playTtsAudioBase64,
  speakBrowserFallback,
  stopBrowserSpeech,
} from '../utils/audio';
import {
  clampAvatarConfigForAgeGate,
  createDefaultAvatarConfig,
  createDefaultVoiceBinding,
  createHistory,
  exportAvatarsJson,
  parseImportedAvatarsJson,
  pushHistory,
  randomizeAvatarConfig,
  redoHistory,
  sanitizeAvatarConfig,
  sanitizeAvatarCrop,
  sanitizeVoiceBinding,
  undoHistory,
} from '../utils/avatarConfig';
import { compressAvatarImage } from '../utils/imageUpload';
import type {
  AvatarAppearanceConfig,
  AvatarImageCrop,
  AvatarPresetId,
  AvatarVoiceBinding,
  CustomAvatar,
  PersonaMode,
  PersonalityTone,
  SavedAvatar,
  SystemConfig,
  UserPreferences,
  VoiceProfile,
} from '../types';

type CreatorTab =
  | 'presets'
  | 'face'
  | 'hair'
  | 'outfits'
  | 'accessories'
  | 'background'
  | 'body'
  | 'voice'
  | 'upload';

const TABS: Array<{ id: CreatorTab; label: string }> = [
  { id: 'presets', label: 'Presets' },
  { id: 'face', label: 'Face & Eyes' },
  { id: 'hair', label: 'Hair' },
  { id: 'outfits', label: 'Outfits' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'background', label: 'Backdrop' },
  { id: 'body', label: 'Body & 18+' },
  { id: 'voice', label: 'Voice & Persona' },
  { id: 'upload', label: 'Upload & Crop' },
];

const VOICE_OPTIONS: VoiceProfile[] = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'];

const PERSONA_OPTIONS: Array<{ id: PersonaMode; label: string }> = [
  { id: 'peer', label: 'Sharp Peer' },
  { id: 'chief_of_staff', label: 'Chief of Staff' },
  { id: 'technical', label: 'Systems Engineer' },
  { id: 'companion', label: 'Warm Companion' },
];

interface AvatarCreatorViewProps {
  uid: string;
  preferences: UserPreferences;
  savedAvatars: SavedAvatar[];
  customAvatars: CustomAvatar[];
  systemConfig: SystemConfig;
  onNotice: (message: string | null) => void;
}

function ColorSwatchRow({
  label,
  swatches,
  value,
  onChange,
}: {
  label: string;
  swatches: Array<{ label: string; hex: string }>;
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{label}</span>
        <input
          type="color"
          aria-label={`Custom ${label}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-7 h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700 bg-transparent"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {swatches.map((s) => {
          const active = value.toLowerCase() === s.hex.toLowerCase();
          return (
            <button
              key={s.hex}
              type="button"
              title={s.label}
              aria-label={`${label}: ${s.label}`}
              onClick={() => onChange(s.hex)}
              style={{ backgroundColor: s.hex }}
              className={`w-8 h-8 rounded-full border transition-transform ${
                active
                  ? 'border-slate-900 dark:border-white ring-2 ring-offset-2 ring-blue-500 scale-105'
                  : 'border-slate-300 dark:border-slate-700 hover:scale-105'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  disabled = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={`font-medium ${disabled ? 'text-slate-400' : 'text-slate-700 dark:text-slate-300'}`}>
          {label}
        </span>
        <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
          {step < 1 ? value.toFixed(2) : Math.round(value)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-2 accent-blue-600 cursor-pointer disabled:opacity-40"
      />
    </div>
  );
}

function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: T; label: string; disabled?: boolean }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="space-y-2">
      <span className="text-xs font-medium text-slate-700 dark:text-slate-300 block">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={opt.disabled}
              onClick={() => onChange(opt.id)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                active
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-400 dark:hover:border-blue-500'
              } disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AvatarCreatorView({
  uid,
  preferences,
  savedAvatars,
  customAvatars,
  systemConfig,
  onNotice,
}: AvatarCreatorViewProps) {
  const adultEnabled = Boolean(preferences.adultCustomizationEnabled);
  const reducedMotion = Boolean(preferences.reducedMotion);
  const activeSavedAvatar = useMemo(
    () =>
      preferences.activeSavedAvatarId
        ? savedAvatars.find((a) => a.id === preferences.activeSavedAvatarId) || null
        : null,
    [savedAvatars, preferences.activeSavedAvatarId]
  );
  const activeUploadedAvatar = useMemo(
    () =>
      preferences.activeCustomAvatarId
        ? customAvatars.find(
            (a) => a.id === preferences.activeCustomAvatarId && a.kind === 'assistant'
          ) || null
        : null,
    [customAvatars, preferences.activeCustomAvatarId]
  );

  const [activeTab, setActiveTab] = useState<CreatorTab>('presets');
  const [editingAvatarId, setEditingAvatarId] = useState<string | null>(
    activeSavedAvatar?.id || null
  );
  const [history, setHistory] = useState(() =>
    createHistory<AvatarAppearanceConfig>(
      clampAvatarConfigForAgeGate(
        activeSavedAvatar?.config || createDefaultAvatarConfig(),
        adultEnabled
      )
    )
  );
  const [avatarLabel, setAvatarLabel] = useState(activeSavedAvatar?.name || 'My Custom Avatar');
  const [assistantNameDraft, setAssistantNameDraft] = useState(
    activeSavedAvatar?.assistantName || preferences.assistantName || 'Melissa'
  );
  const [toneDraft, setToneDraft] = useState<PersonalityTone>(
    activeSavedAvatar?.personalityTone || preferences.personalityTone || 'tsundere_warm'
  );
  const [personaDraft, setPersonaDraft] = useState<PersonaMode>(
    activeSavedAvatar?.persona || preferences.persona || 'peer'
  );
  const [voiceDraft, setVoiceDraft] = useState<AvatarVoiceBinding>(
    activeSavedAvatar?.voice || createDefaultVoiceBinding()
  );
  const [cropDraft, setCropDraft] = useState<AvatarImageCrop>(
    sanitizeAvatarCrop(preferences.customAvatarCrop)
  );
  const [previewSpeaking, setPreviewSpeaking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showAgeGateModal, setShowAgeGateModal] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [playingVoice, setPlayingVoice] = useState(false);

  const stopAudioRef = useRef<(() => void) | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const config = history.present;

  // Keep crop draft synchronized with preference updates
  useEffect(() => {
    setCropDraft(sanitizeAvatarCrop(preferences.customAvatarCrop));
  }, [preferences.customAvatarCrop]);

  // If adult mode is turned off, immediately lock the live draft safely
  useEffect(() => {
    if (!adultEnabled) {
      setHistory((prev) => ({
        ...prev,
        present: clampAvatarConfigForAgeGate(prev.present, false),
      }));
    }
  }, [adultEnabled]);

  useEffect(() => {
    return () => {
      if (stopAudioRef.current) stopAudioRef.current();
      stopBrowserSpeech();
    };
  }, []);

  const updateConfig = (patch: Partial<AvatarAppearanceConfig>) => {
    const merged = clampAvatarConfigForAgeGate({ ...config, ...patch }, adultEnabled);
    setHistory((prev) => pushHistory(prev, merged));
  };

  const handleUndo = () => setHistory((prev) => undoHistory(prev));
  const handleRedo = () => setHistory((prev) => redoHistory(prev));

  const handleRandomize = () => {
    const next = randomizeAvatarConfig(adultEnabled, Math.random, config.presentation);
    setHistory((prev) => pushHistory(prev, next));
    onNotice('Randomized avatar appearance — undo anytime or save as a new preset.');
  };

  const handleLoadSaved = async (avatar: SavedAvatar, activateNow = true) => {
    const clamped = clampAvatarConfigForAgeGate(avatar.config, adultEnabled);
    setEditingAvatarId(avatar.id);
    setAvatarLabel(avatar.name);
    setAssistantNameDraft(avatar.assistantName);
    setToneDraft(avatar.personalityTone);
    setPersonaDraft(avatar.persona);
    setVoiceDraft(sanitizeVoiceBinding(avatar.voice));
    setHistory(createHistory(clamped));
    if (activateNow) {
      try {
        await updatePreferences(uid, {
          activeSavedAvatarId: avatar.id,
          activeCustomAvatarId: '',
          activeCustomVoiceId: '',
          assistantName: avatar.assistantName,
          personalityTone: avatar.personalityTone,
          persona: avatar.persona,
          voiceName: avatar.voice.baseVoice,
          voicePitch: avatar.voice.pitch,
          voiceRate: avatar.voice.rate,
        });
        onNotice(`Switched to "${avatar.name}".`);
      } catch (err) {
        onNotice(err instanceof Error ? err.message : 'Unable to switch avatar.');
      }
    }
  };

  const handleApplyBuiltInPreset = async (presetId: AvatarPresetId) => {
    const preset = getAvatarPreset(presetId);
    try {
      await updatePreferences(uid, {
        avatarId: preset.id,
        activeSavedAvatarId: '',
        activeCustomAvatarId: '',
        activeCustomVoiceId: '',
        voiceName: preset.linkedVoice,
        personalityTone: preset.defaultTone,
        ...(preset.id === 'melissa_classic'
          ? { assistantName: 'Melissa', voicePitch: 1.0, voiceRate: 1.0, persona: 'peer' as PersonaMode }
          : {}),
      });
      setEditingAvatarId(null);
      onNotice(`Applied ${preset.label} portrait for your account.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to apply built-in preset.');
    }
  };

  const handleApplyVectorTemplate = (templateId: string) => {
    const tpl = AVATAR_BUILDER_PRESETS.find((t) => t.id === templateId);
    if (!tpl) return;
    const merged = clampAvatarConfigForAgeGate(
      { ...createDefaultAvatarConfig(), ...tpl.config },
      adultEnabled
    );
    setHistory((prev) => pushHistory(prev, merged));
    setAvatarLabel(tpl.name);
    setAssistantNameDraft(tpl.assistantName);
    setToneDraft(tpl.personalityTone);
    setPersonaDraft(tpl.persona);
    setVoiceDraft((prev) => sanitizeVoiceBinding({ ...prev, ...tpl.voice }));
    onNotice(`Loaded "${tpl.name}" template — customize freely, then click Save & Use.`);
  };

  const handleSaveAvatar = async (asNew: boolean) => {
    if (saving) return;
    setSaving(true);
    onNotice(null);
    const safeCfg = clampAvatarConfigForAgeGate(config, adultEnabled);
    const safeVoice = sanitizeVoiceBinding(voiceDraft);
    const cleanName = avatarLabel.trim() || 'Custom Avatar';
    const cleanAssistant = assistantNameDraft.trim() || 'Melissa';
    try {
      let targetId = editingAvatarId;
      if (asNew || !targetId) {
        targetId = await createSavedAvatar(uid, {
          name: cleanName,
          assistantName: cleanAssistant,
          personalityTone: toneDraft,
          persona: personaDraft,
          isAdultProfile: adultEnabled && safeCfg.bustSize > 32,
          config: safeCfg,
          voice: safeVoice,
        });
        setEditingAvatarId(targetId);
      } else {
        await updateSavedAvatar(uid, targetId, {
          name: cleanName,
          assistantName: cleanAssistant,
          personalityTone: toneDraft,
          persona: personaDraft,
          isAdultProfile: adultEnabled && safeCfg.bustSize > 32,
          config: safeCfg,
          voice: safeVoice,
        });
      }

      await updatePreferences(uid, {
        activeSavedAvatarId: targetId,
        activeCustomAvatarId: '',
        activeCustomVoiceId: '',
        assistantName: cleanAssistant,
        personalityTone: toneDraft,
        persona: personaDraft,
        voiceName: safeVoice.baseVoice,
        voicePitch: safeVoice.pitch,
        voiceRate: safeVoice.rate,
      });

      onNotice(
        asNew || !editingAvatarId
          ? `Saved "${cleanName}" and activated it for your account.`
          : `Updated "${cleanName}" and synced your voice & persona.`
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to save avatar.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAvatar = async (avatar: SavedAvatar) => {
    try {
      await deleteSavedAvatar(uid, avatar.id);
      if (preferences.activeSavedAvatarId === avatar.id) {
        await updatePreferences(uid, { activeSavedAvatarId: '' });
      }
      if (editingAvatarId === avatar.id) setEditingAvatarId(null);
      setConfirmDeleteId(null);
      onNotice(`Deleted "${avatar.name}".`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to delete avatar.');
    }
  };

  const handleResetToMelissa = async () => {
    setSaving(true);
    try {
      await resetToMelissaDefault(uid);
      setEditingAvatarId(null);
      setAvatarLabel('Melissa Default');
      setAssistantNameDraft('Melissa');
      setToneDraft('tsundere_warm');
      setPersonaDraft('peer');
      setVoiceDraft(createDefaultVoiceBinding());
      setHistory(createHistory(createDefaultAvatarConfig()));
      setConfirmReset(false);
      onNotice('Returned to exact Melissa Classic default for your account.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to reset to Melissa default.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = () => {
    const json = exportAvatarsJson(savedAvatars);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `melissa-avatars-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotice(`Exported ${savedAvatars.length} saved avatar(s) as a backup JSON file.`);
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const { avatars, error } = parseImportedAvatarsJson(text, adultEnabled);
      if (error || avatars.length === 0) {
        onNotice(error || 'No valid avatars found.');
        return;
      }
      for (const entry of avatars) {
        await createSavedAvatar(uid, entry);
      }
      onNotice(`Imported ${avatars.length} avatar(s) privately into your account.`);
    } catch {
      onNotice('Unable to import that backup file.');
    }
  };

  const handleToggleAdultGate = async () => {
    if (adultEnabled) {
      try {
        await updatePreferences(uid, { adultCustomizationEnabled: false });
        onNotice('18+ customization locked and safe defaults restored in preview.');
      } catch (err) {
        onNotice(err instanceof Error ? err.message : 'Unable to lock 18+ customization.');
      }
    } else {
      setShowAgeGateModal(true);
    }
  };

  const handleConfirmAgeGate = async () => {
    try {
      await updatePreferences(uid, { adultCustomizationEnabled: true });
      setShowAgeGateModal(false);
      onNotice('18+ tasteful body and styling options unlocked for your account only.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to enable 18+ customization.');
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const dataUrl = await compressAvatarImage(file);
      const label = file.name.replace(/\.[^.]+$/, '').slice(0, 48) || 'Uploaded Portrait';
      const newId = await createCustomAvatar(uid, {
        label,
        kind: 'assistant',
        imageDataUrl: dataUrl,
      });
      await updatePreferences(uid, {
        activeCustomAvatarId: newId,
        activeSavedAvatarId: '',
        customAvatarCrop: { zoom: 1, offsetX: 0, offsetY: 0 },
      });
      setCropDraft({ zoom: 1, offsetX: 0, offsetY: 0 });
      onNotice(`Uploaded "${label}" — use zoom & pan below to frame it cleanly.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveCrop = async () => {
    try {
      const clean = sanitizeAvatarCrop(cropDraft);
      await updatePreferences(uid, { customAvatarCrop: clean });
      onNotice('Saved portrait crop and framing.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to save crop.');
    }
  };

  const handlePreviewVoice = async () => {
    if (systemConfig.killSwitchActive) return;
    if (playingVoice) {
      if (stopAudioRef.current) stopAudioRef.current();
      stopBrowserSpeech();
      setPlayingVoice(false);
      setPreviewSpeaking(false);
      return;
    }

    setPlayingVoice(true);
    setPreviewSpeaking(true);
    const sample = `Hey, I'm ${assistantNameDraft || 'Melissa'}! This is how my ${voiceDraft.voiceStyle} voice sounds.`;

    const fallback = () => {
      const ok = speakBrowserFallback(
        sample,
        {
          onEnd: () => {
            setPlayingVoice(false);
            setPreviewSpeaking(false);
          },
          onError: () => {
            setPlayingVoice(false);
            setPreviewSpeaking(false);
          },
        },
        { pitch: voiceDraft.pitch, rate: voiceDraft.rate }
      );
      if (!ok) {
        setPlayingVoice(false);
        setPreviewSpeaking(false);
      }
    };

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/tts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: sample,
          voiceName: voiceDraft.baseVoice,
          persona: personaDraft,
          voiceStyle: voiceDraft.stylePrompt,
          pitch: voiceDraft.pitch,
          rate: voiceDraft.rate,
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!res.ok || !data.audioBase64) throw new Error('fallback');
      stopAudioRef.current = await playTtsAudioBase64(
        data.audioBase64,
        data.mimeType || 'audio/wav',
        {
          pitch: voiceDraft.pitch,
          rate: voiceDraft.rate,
          onEnd: () => {
            setPlayingVoice(false);
            setPreviewSpeaking(false);
          },
          onError: fallback,
        }
      );
    } catch {
      fallback();
    }
  };

  const previewMoodExpression = mapMoodToExpression(config.expression);

  return (
    <div className="space-y-5">
      {/* Persistent Header & Always-Visible Reset to Melissa */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
            <h2 className="text-base sm:text-lg font-display font-semibold text-slate-900 dark:text-white truncate">
              Avatar Studio &amp; Character Creator
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Every change saves privately to your account — Melissa&apos;s default stays unchanged for everyone else.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {confirmReset ? (
            <div className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl px-2.5 py-1">
              <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                Restore default Melissa?
              </span>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleResetToMelissa()}
                className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[34px] px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Melissa</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split Studio Layout: Live Preview + Category Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Sticky Live Preview */}
        <div className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-4 space-y-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3.5">
            <div className="relative mx-auto w-full max-w-[300px] aspect-[3/4] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 shadow-sm">
              {activeTab === 'upload' && activeUploadedAvatar ? (
                <MelissaAvatar2D
                  customAvatarUrl={activeUploadedAvatar.imageDataUrl}
                  customAvatarCrop={cropDraft}
                  expression={previewMoodExpression}
                  assistantName={assistantNameDraft}
                  isSpeaking={previewSpeaking}
                  paused={systemConfig.killSwitchActive}
                  reducedMotion={reducedMotion}
                  size="hero"
                  showLabel
                />
              ) : (
                <CustomAvatarSVG
                  config={config}
                  isSpeaking={previewSpeaking}
                  paused={systemConfig.killSwitchActive}
                  reducedMotion={reducedMotion}
                  label={`${assistantNameDraft} live preview`}
                />
              )}
              <div className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-slate-950/70 text-[11px] font-medium text-white backdrop-blur-sm">
                {assistantNameDraft || 'Melissa'} · {config.presentation}
              </div>
            </div>

            {/* Emotion Tester */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Preview Expression
              </p>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateConfig({ expression: m.id })}
                    className={`min-h-[34px] px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors ${
                      config.expression === m.id
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Action Bar */}
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              <button
                type="button"
                onClick={handleRandomize}
                className="min-h-[42px] inline-flex flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[10px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
                title="Randomize appearance"
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>Random</span>
              </button>
              <button
                type="button"
                disabled={history.past.length === 0}
                onClick={handleUndo}
                className="min-h-[42px] inline-flex flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-[10px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
                title="Undo last edit"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                disabled={history.future.length === 0}
                onClick={handleRedo}
                className="min-h-[42px] inline-flex flex-col items-center justify-center gap-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-[10px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
                title="Redo edit"
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span>Redo</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewSpeaking((s) => !s)}
                className={`min-h-[42px] inline-flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-medium transition-colors ${
                  previewSpeaking
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
                title="Test talking mouth animation"
              >
                {previewSpeaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{previewSpeaking ? 'Stop' : 'Talk'}</span>
              </button>
            </div>

            {/* Save Name + Buttons */}
            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <input
                type="text"
                maxLength={60}
                value={avatarLabel}
                onChange={(e) => setAvatarLabel(e.target.value)}
                placeholder="Avatar preset name..."
                aria-label="Avatar preset name"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAvatar(true)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save As New'}</span>
                </button>
                <button
                  type="button"
                  disabled={saving || !editingAvatarId}
                  onClick={() => void handleSaveAvatar(false)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-40 rounded-xl transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Update Active</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={savedAvatars.length === 0}
                  onClick={handleExportBackup}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Backup</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => void handleImportBackup(e)}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Category Tabs + Controls */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0">
          {/* Scrollable Category Tabs */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors border ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-blue-300'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-6">
            {/* PRESETS TAB */}
            {activeTab === 'presets' && (
              <div className="space-y-6">
                {/* Saved Custom Avatars Library */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                      Your Saved Avatars ({savedAvatars.length})
                    </h3>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Private to your account
                    </span>
                  </div>
                  {savedAvatars.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                      No custom saved avatars yet. Pick a template below or tweak sliders, then tap &ldquo;Save As New&rdquo;.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                      {savedAvatars.map((sav) => {
                        const isActive =
                          preferences.activeSavedAvatarId === sav.id &&
                          !preferences.activeCustomAvatarId;
                        return (
                          <div
                            key={sav.id}
                            className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                              isActive
                                ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-12 h-14 rounded-lg overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700">
                                <CustomAvatarSVG
                                  config={sav.config}
                                  reducedMotion
                                  label={sav.name}
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {sav.name}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {sav.assistantName} · {sav.voice.baseVoice}
                                </p>
                                {isActive && (
                                  <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                                    Active Avatar
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleLoadSaved(sav, true)}
                                className="flex-1 min-h-[34px] px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                              >
                                {isActive ? 'Edit' : 'Use'}
                              </button>
                              {confirmDeleteId === sav.id ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteAvatar(sav)}
                                  className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg"
                                >
                                  Delete
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Delete ${sav.name}`}
                                  onClick={() => setConfirmDeleteId(sav.id)}
                                  className="min-h-[34px] px-2.5 py-1 text-slate-400 hover:text-red-600 border border-slate-200 dark:border-slate-700 rounded-lg"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Built-in Classic 2D Portraits */}
                <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                    Built-In Illustrated Portraits (Classic 2D)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {AVATAR_PRESETS.map((preset) => {
                      const active =
                        !preferences.activeSavedAvatarId &&
                        !preferences.activeCustomAvatarId &&
                        (preferences.avatarId || 'melissa_classic') === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => void handleApplyBuiltInPreset(preset.id)}
                          className={`text-left p-3 rounded-xl border flex items-center gap-3 transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          <MelissaAvatar2D
                            avatarId={preset.id}
                            expression="happy"
                            assistantName={preset.defaultName}
                            reducedMotion={reducedMotion}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {preset.label}
                            </p>
                            <p className="text-[11px] text-blue-600 dark:text-blue-400 truncate">
                              {preset.linkedVoiceLabel}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Vector Builder Templates */}
                <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                    Quick-Start Customizer Templates
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {AVATAR_BUILDER_PRESETS.map((tpl) => {
                      const previewCfg = clampAvatarConfigForAgeGate(
                        { ...createDefaultAvatarConfig(), ...tpl.config },
                        adultEnabled
                      );
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleApplyVectorTemplate(tpl.id)}
                          className="text-left p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 transition-colors space-y-2"
                        >
                          <div className="aspect-[3/4] w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                            <CustomAvatarSVG config={previewCfg} reducedMotion label={tpl.name} />
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {tpl.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                              {tpl.tagline}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* FACE & EYES TAB */}
            {activeTab === 'face' && (
              <div className="space-y-5">
                <ChoiceChips
                  label="Base Presentation"
                  options={[
                    { id: 'feminine', label: 'Feminine' },
                    { id: 'masculine', label: 'Masculine' },
                    { id: 'neutral', label: 'Neutral / Androgynous' },
                  ]}
                  value={config.presentation}
                  onChange={(presentation) => updateConfig({ presentation })}
                />
                <ChoiceChips
                  label="Face Shape"
                  options={FACE_SHAPES}
                  value={config.faceShape}
                  onChange={(faceShape) => updateConfig({ faceShape })}
                />
                <ColorSwatchRow
                  label="Skin Tone"
                  swatches={SKIN_TONES}
                  value={config.skinTone}
                  onChange={(skinTone) => updateConfig({ skinTone })}
                />
                <SliderField
                  label="Jawline Definition"
                  value={config.jawline}
                  min={0}
                  max={100}
                  onChange={(jawline) => updateConfig({ jawline })}
                />
                <ChoiceChips
                  label="Eye Shape"
                  options={EYE_SHAPES}
                  value={config.eyeShape}
                  onChange={(eyeShape) => updateConfig({ eyeShape })}
                />
                <SliderField
                  label="Eye Size"
                  value={config.eyeSize}
                  min={65}
                  max={130}
                  unit="%"
                  onChange={(eyeSize) => updateConfig({ eyeSize })}
                />
                <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Heterochromia (Two Different Eye Colors)
                    </span>
                    <button
                      type="button"
                      onClick={() => updateConfig({ heterochromia: !config.heterochromia })}
                      className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                        config.heterochromia
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {config.heterochromia ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <ColorSwatchRow
                    label={config.heterochromia ? 'Left Eye Color' : 'Eye Color'}
                    swatches={EYE_COLORS}
                    value={config.eyeColorLeft}
                    onChange={(eyeColorLeft) => updateConfig({ eyeColorLeft })}
                  />
                  {config.heterochromia && (
                    <ColorSwatchRow
                      label="Right Eye Color"
                      swatches={EYE_COLORS}
                      value={config.eyeColorRight}
                      onChange={(eyeColorRight) => updateConfig({ eyeColorRight })}
                    />
                  )}
                </div>
                <ChoiceChips
                  label="Eyebrows"
                  options={EYEBROW_STYLES}
                  value={config.eyebrowStyle}
                  onChange={(eyebrowStyle) => updateConfig({ eyebrowStyle })}
                />
                <SliderField
                  label="Eyelashes Intensity"
                  value={config.eyelashIntensity}
                  min={0}
                  max={100}
                  onChange={(eyelashIntensity) => updateConfig({ eyelashIntensity })}
                />
                <ChoiceChips
                  label="Nose Style"
                  options={NOSE_STYLES}
                  value={config.noseStyle}
                  onChange={(noseStyle) => updateConfig({ noseStyle })}
                />
                <SliderField
                  label="Blush Intensity"
                  value={config.blushIntensity}
                  min={0}
                  max={100}
                  onChange={(blushIntensity) => updateConfig({ blushIntensity })}
                />
                <ColorSwatchRow
                  label="Blush Color"
                  swatches={BLUSH_COLORS}
                  value={config.blushColor}
                  onChange={(blushColor) => updateConfig({ blushColor })}
                />
                <ChoiceChips
                  label="Freckles"
                  options={FRECKLES_STYLES}
                  value={config.freckles}
                  onChange={(freckles) => updateConfig({ freckles })}
                />
                <ChoiceChips
                  label="Facial Hair"
                  options={FACIAL_HAIR_STYLES}
                  value={config.facialHair}
                  onChange={(facialHair) => updateConfig({ facialHair })}
                />
              </div>
            )}

            {/* HAIR TAB */}
            {activeTab === 'hair' && (
              <div className="space-y-5">
                <ChoiceChips
                  label="Hair Style"
                  options={HAIR_STYLES.map((h) => ({ id: h.id, label: h.label }))}
                  value={config.hairStyle}
                  onChange={(hairStyle) => updateConfig({ hairStyle })}
                />
                <SliderField
                  label="Hair Length"
                  value={config.hairLength}
                  min={0}
                  max={100}
                  onChange={(hairLength) => updateConfig({ hairLength })}
                />
                <ChoiceChips
                  label="Hair Color Mode"
                  options={[
                    { id: 'solid', label: 'Solid Color' },
                    { id: 'gradient', label: 'Smooth Gradient' },
                    { id: 'two_tone', label: 'Two-Tone Split' },
                  ]}
                  value={config.hairColorMode}
                  onChange={(hairColorMode) => updateConfig({ hairColorMode })}
                />
                <ColorSwatchRow
                  label="Primary Hair Color"
                  swatches={HAIR_COLORS}
                  value={config.hairColorPrimary}
                  onChange={(hairColorPrimary) => updateConfig({ hairColorPrimary })}
                />
                {config.hairColorMode !== 'solid' && (
                  <ColorSwatchRow
                    label="Secondary Hair Color"
                    swatches={HAIR_COLORS}
                    value={config.hairColorSecondary}
                    onChange={(hairColorSecondary) => updateConfig({ hairColorSecondary })}
                  />
                )}
              </div>
            )}

            {/* OUTFITS TAB */}
            {activeTab === 'outfits' && (
              <div className="space-y-5">
                <ChoiceChips
                  label="Outfit Style"
                  options={OUTFIT_OPTIONS.map((o) => ({
                    id: o.id,
                    label: o.adultOnly && !adultEnabled ? `🔒 ${o.label}` : o.label,
                    disabled: o.adultOnly && !adultEnabled,
                  }))}
                  value={config.outfitStyle}
                  onChange={(outfitStyle) => updateConfig({ outfitStyle })}
                />
                {!adultEnabled && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      Elegant Dress, Maid-Inspired, Resort Swimwear, Stockings &amp; Heels unlock in 18+ mode.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAgeGateModal(true)}
                      className="min-h-[34px] px-3 py-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Unlock 18+
                    </button>
                  </div>
                )}
                <ColorSwatchRow
                  label="Primary Outfit Color"
                  swatches={OUTFIT_COLORS}
                  value={config.outfitColorPrimary}
                  onChange={(outfitColorPrimary) => updateConfig({ outfitColorPrimary })}
                />
                <ColorSwatchRow
                  label="Accent / Secondary Outfit Color"
                  swatches={OUTFIT_COLORS}
                  value={config.outfitColorSecondary}
                  onChange={(outfitColorSecondary) => updateConfig({ outfitColorSecondary })}
                />
                <ChoiceChips
                  label="Legwear"
                  options={LEGWEAR_OPTIONS.map((l) => ({
                    id: l.id,
                    label: l.adultOnly && !adultEnabled ? `🔒 ${l.label}` : l.label,
                    disabled: l.adultOnly && !adultEnabled,
                  }))}
                  value={config.legwear}
                  onChange={(legwear) => updateConfig({ legwear })}
                />
                <ChoiceChips
                  label="Footwear"
                  options={FOOTWEAR_OPTIONS.map((f) => ({
                    id: f.id,
                    label: f.adultOnly && !adultEnabled ? `🔒 ${f.label}` : f.label,
                    disabled: f.adultOnly && !adultEnabled,
                  }))}
                  value={config.footwear}
                  onChange={(footwear) => updateConfig({ footwear })}
                />
              </div>
            )}

            {/* ACCESSORIES TAB */}
            {activeTab === 'accessories' && (
              <div className="space-y-5">
                <ChoiceChips
                  label="Glasses"
                  options={GLASSES_OPTIONS}
                  value={config.glasses}
                  onChange={(glasses) => updateConfig({ glasses })}
                />
                <ChoiceChips
                  label="Earrings"
                  options={EARRINGS_OPTIONS}
                  value={config.earrings}
                  onChange={(earrings) => updateConfig({ earrings })}
                />
                <ChoiceChips
                  label="Hair Accessories"
                  options={HAIR_ACCESSORY_OPTIONS}
                  value={config.hairAccessory}
                  onChange={(hairAccessory) => updateConfig({ hairAccessory })}
                />
                <ChoiceChips
                  label="Jewelry, Watch & Chain"
                  options={JEWELRY_OPTIONS}
                  value={config.jewelry}
                  onChange={(jewelry) => updateConfig({ jewelry })}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <SliderField
                    label="Accessory Size"
                    value={config.accessorySize}
                    min={70}
                    max={130}
                    unit="%"
                    onChange={(accessorySize) => updateConfig({ accessorySize })}
                  />
                  <SliderField
                    label="Accessory Vertical Offset"
                    value={config.accessoryOffsetY}
                    min={-10}
                    max={10}
                    unit="px"
                    onChange={(accessoryOffsetY) => updateConfig({ accessoryOffsetY })}
                  />
                </div>
              </div>
            )}

            {/* BACKDROP TAB */}
            {activeTab === 'background' && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Palette className="w-3.5 h-3.5" />
                    <span>Background Theme</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {BACKGROUND_OPTIONS.map((bg) => {
                      const active = config.backgroundStyle === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() =>
                            updateConfig({
                              backgroundStyle: bg.id,
                              backgroundColorA: bg.colorA,
                              backgroundColorB: bg.colorB,
                            })
                          }
                          className={`rounded-xl border p-2 space-y-1.5 text-left transition-colors ${
                            active
                              ? 'border-blue-600 ring-2 ring-blue-500/30'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          <div
                            className="h-10 w-full rounded-lg border border-black/10"
                            style={{
                              background:
                                bg.id === 'solid'
                                  ? bg.colorA
                                  : `linear-gradient(135deg, ${bg.colorA}, ${bg.colorB})`,
                            }}
                          />
                          <p className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                            {bg.label}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <ColorSwatchRow
                  label="Backdrop Color A"
                  swatches={OUTFIT_COLORS}
                  value={config.backgroundColorA}
                  onChange={(backgroundColorA) => updateConfig({ backgroundColorA })}
                />
                {config.backgroundStyle !== 'solid' && (
                  <ColorSwatchRow
                    label="Backdrop Color B"
                    swatches={HAIR_COLORS}
                    value={config.backgroundColorB}
                    onChange={(backgroundColorB) => updateConfig({ backgroundColorB })}
                  />
                )}
              </div>
            )}

            {/* BODY & 18+ TAB */}
            {activeTab === 'body' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <SliderField
                    label="Shoulder Width"
                    value={config.shoulderWidth}
                    min={0}
                    max={100}
                    onChange={(shoulderWidth) => updateConfig({ shoulderWidth })}
                  />
                  <SliderField
                    label="Waist Width"
                    value={config.waistWidth}
                    min={0}
                    max={100}
                    onChange={(waistWidth) => updateConfig({ waistWidth })}
                  />
                  <SliderField
                    label="Hip Width"
                    value={config.hipWidth}
                    min={0}
                    max={100}
                    onChange={(hipWidth) => updateConfig({ hipWidth })}
                  />
                  <SliderField
                    label="Leg Length Balance"
                    value={config.legLength}
                    min={0}
                    max={100}
                    onChange={(legLength) => updateConfig({ legLength })}
                  />
                </div>

                {/* Opt-in 18+ Gate Banner */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {adultEnabled ? (
                        <Unlock className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Adult Body &amp; Glam Styling (18+ Opt-In)
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Tasteful only (never explicit). Private to your account and lockable anytime.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleAdultGate()}
                      className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap ${
                        adultEnabled
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'bg-blue-600 hover:bg-blue-700 text-white'
                      }`}
                    >
                      {adultEnabled ? 'Lock 18+ Options' : 'Enable 18+ Options'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <SliderField
                      label="Bust Contour"
                      value={config.bustSize}
                      min={0}
                      max={adultEnabled ? 100 : 32}
                      disabled={!adultEnabled}
                      onChange={(bustSize) => updateConfig({ bustSize })}
                    />
                    <SliderField
                      label="Chest Width"
                      value={config.chestWidth}
                      min={0}
                      max={adultEnabled ? 100 : 62}
                      disabled={!adultEnabled}
                      onChange={(chestWidth) => updateConfig({ chestWidth })}
                    />
                    <SliderField
                      label="Arm Definition"
                      value={config.armSize}
                      min={0}
                      max={adultEnabled ? 100 : 58}
                      disabled={!adultEnabled}
                      onChange={(armSize) => updateConfig({ armSize })}
                    />
                    <SliderField
                      label="Outfit Fit (Relaxed → Tailored)"
                      value={config.outfitFit}
                      min={0}
                      max={adultEnabled ? 100 : 60}
                      disabled={!adultEnabled}
                      onChange={(outfitFit) => updateConfig({ outfitFit })}
                    />
                    <SliderField
                      label="Glam Eyeshadow"
                      value={config.glamLevel}
                      min={0}
                      max={adultEnabled ? 100 : 25}
                      disabled={!adultEnabled}
                      onChange={(glamLevel) => updateConfig({ glamLevel })}
                    />
                    <SliderField
                      label="Eyeliner Intensity"
                      value={config.eyelinerIntensity}
                      min={0}
                      max={adultEnabled ? 100 : 45}
                      disabled={!adultEnabled}
                      onChange={(eyelinerIntensity) => updateConfig({ eyelinerIntensity })}
                    />
                    <SliderField
                      label="Lipstick Intensity"
                      value={config.lipstickIntensity}
                      min={0}
                      max={adultEnabled ? 100 : 35}
                      disabled={!adultEnabled}
                      onChange={(lipstickIntensity) => updateConfig({ lipstickIntensity })}
                    />
                  </div>
                  {adultEnabled && (
                    <ColorSwatchRow
                      label="Lipstick Shade"
                      swatches={LIPSTICK_COLORS}
                      value={config.lipstickColor}
                      onChange={(lipstickColor) => updateConfig({ lipstickColor })}
                    />
                  )}
                </div>
              </div>
            )}

            {/* VOICE & PERSONA TAB */}
            {activeTab === 'voice' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Assistant Name (for this Avatar)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={assistantNameDraft}
                      onChange={(e) => setAssistantNameDraft(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Base Voice
                    </label>
                    <select
                      value={voiceDraft.baseVoice}
                      onChange={(e) =>
                        setVoiceDraft((prev) => ({
                          ...prev,
                          baseVoice: e.target.value as VoiceProfile,
                        }))
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <ChoiceChips
                  label="Voice Presentation Hint"
                  options={VOICE_HINT_OPTIONS}
                  value={voiceDraft.voiceHint}
                  onChange={(voiceHint) =>
                    setVoiceDraft((prev) => ({
                      ...prev,
                      voiceHint,
                      baseVoice: DEFAULT_VOICE_BY_HINT[voiceHint],
                    }))
                  }
                />

                <ChoiceChips
                  label="Voice & Personality Style"
                  options={VOICE_STYLE_OPTIONS.map((v) => ({ id: v.id, label: v.label }))}
                  value={voiceDraft.voiceStyle}
                  onChange={(voiceStyle) => {
                    const found = VOICE_STYLE_OPTIONS.find((x) => x.id === voiceStyle);
                    if (!found) return;
                    setToneDraft(found.tone);
                    setVoiceDraft((prev) => ({
                      ...prev,
                      voiceStyle,
                      stylePrompt: found.prompt,
                    }));
                  }}
                />

                <ChoiceChips
                  label="Working Persona Mode"
                  options={PERSONA_OPTIONS}
                  value={personaDraft}
                  onChange={setPersonaDraft}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <SliderField
                    label="Pitch"
                    value={voiceDraft.pitch}
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    unit="×"
                    onChange={(pitch) => setVoiceDraft((prev) => ({ ...prev, pitch }))}
                  />
                  <SliderField
                    label="Speech Rate"
                    value={voiceDraft.rate}
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    unit="×"
                    onChange={(rate) => setVoiceDraft((prev) => ({ ...prev, rate }))}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Preview before saving. Saving binds this voice &amp; persona to your avatar.
                  </p>
                  <button
                    type="button"
                    disabled={systemConfig.killSwitchActive}
                    onClick={() => void handlePreviewVoice()}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl"
                  >
                    {playingVoice ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{playingVoice ? 'Stop Preview' : 'Preview Voice'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* UPLOAD & CROP TAB */}
            {activeTab === 'upload' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                      Upload Custom Portrait &amp; Frame Controls
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Upload JPG, PNG, or WebP and adjust zoom + X/Y pan so the portrait looks sharp everywhere.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => uploadInputRef.current?.click()}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>{uploadingImage ? 'Uploading...' : 'Upload Portrait'}</span>
                  </button>
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleUploadImage(e)}
                  />
                </div>

                {activeUploadedAvatar ? (
                  <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <SliderField
                      label="Zoom"
                      value={cropDraft.zoom}
                      min={1}
                      max={2.6}
                      step={0.05}
                      unit="×"
                      onChange={(zoom) => setCropDraft((prev) => ({ ...prev, zoom }))}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <SliderField
                        label="Pan Horizontal (X)"
                        value={cropDraft.offsetX}
                        min={-50}
                        max={50}
                        unit="%"
                        onChange={(offsetX) => setCropDraft((prev) => ({ ...prev, offsetX }))}
                      />
                      <SliderField
                        label="Pan Vertical (Y)"
                        value={cropDraft.offsetY}
                        min={-50}
                        max={50}
                        unit="%"
                        onChange={(offsetY) => setCropDraft((prev) => ({ ...prev, offsetY }))}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveCrop()}
                        className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
                      >
                        Save Framing
                      </button>
                      <button
                        type="button"
                        onClick={() => setCropDraft({ zoom: 1, offsetX: 0, offsetY: 0 })}
                        className="min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-xl"
                      >
                        Center Image
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No uploaded custom portrait is currently active. Upload an image above to unlock live zoom &amp; pan framing.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* In-app 18+ Confirmation Gate Modal */}
      {showAgeGateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="age-gate-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h3 id="age-gate-title" className="text-base font-display font-semibold text-slate-900 dark:text-white">
                Confirm 18+ Customization
              </h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              This unlocks tasteful adult body proportion sliders, glam makeup intensity, and styled outfits (elegant dress, maid-inspired, resort swimwear, stockings, and heels). All options remain non-explicit and private to your account.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You can lock and reset these options anytime inside the Body &amp; 18+ tab.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAgeGateModal(false)}
                className="min-h-[42px] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl"
              >
                Keep Locked
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmAgeGate()}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
              >
                I Am 18+ — Unlock
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
