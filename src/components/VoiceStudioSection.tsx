import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Mic,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { getAuthHeaders } from '../firebase';
import {
  createCustomVoice,
  deleteCustomVoice,
  updateCustomVoice,
  updatePreferences,
} from '../services/firestoreService';
import {
  blobToBase64,
  clampVoicePitch,
  clampVoiceRate,
  isAudioRecordingSupported,
  pickSupportedAudioMimeType,
  playTtsAudioBase64,
  speakBrowserFallback,
  stopBrowserSpeech,
} from '../utils/audio';
import type {
  CustomVoice,
  DetectedEnvironment,
  SystemConfig,
  UserPreferences,
  VoiceProfile,
} from '../types';

interface VoiceStudioSectionProps {
  uid: string;
  preferences: UserPreferences;
  customVoices: CustomVoice[];
  environment: DetectedEnvironment;
  systemConfig: SystemConfig;
  onNotice: (message: string | null) => void;
}

const VOICE_OPTIONS: Array<{ id: VoiceProfile; label: string }> = [
  { id: 'Kore', label: 'Kore — Warm & Poised' },
  { id: 'Zephyr', label: 'Zephyr — Bright & Airy' },
  { id: 'Puck', label: 'Puck — Playful & Upbeat' },
  { id: 'Charon', label: 'Charon — Deep & Calm' },
  { id: 'Fenrir', label: 'Fenrir — Crisp & Confident' },
];

export function VoiceStudioSection({
  uid,
  preferences,
  customVoices,
  environment,
  systemConfig,
  onNotice,
}: VoiceStudioSectionProps) {
  const activeCustomVoice = preferences.activeCustomVoiceId
    ? customVoices.find((v) => v.id === preferences.activeCustomVoiceId) || null
    : null;

  const effectiveBaseVoice: VoiceProfile = activeCustomVoice?.baseVoice || preferences.voiceName;
  const effectiveStyle = activeCustomVoice?.stylePrompt || '';

  const [pitchDraft, setPitchDraft] = useState<number>(
    clampVoicePitch(preferences.voicePitch ?? activeCustomVoice?.pitch ?? 1.0)
  );
  const [rateDraft, setRateDraft] = useState<number>(
    clampVoiceRate(preferences.voiceRate ?? activeCustomVoice?.rate ?? 1.0)
  );
  const [sampleText, setSampleText] = useState('');
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const stopPlaybackRef = useRef<(() => void) | null>(null);

  // Voice Creator / Editor state
  const [showCreator, setShowCreator] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [voiceName, setVoiceName] = useState('');
  const [baseVoice, setBaseVoice] = useState<VoiceProfile>('Kore');
  const [stylePrompt, setStylePrompt] = useState('');
  const [voiceDesc, setVoiceDesc] = useState('');
  const [creatorPitch, setCreatorPitch] = useState(1.0);
  const [creatorRate, setCreatorRate] = useState(1.0);
  const [savingVoice, setSavingVoice] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // AI Voice Design state
  const [aiPrompt, setAiPrompt] = useState('');
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [recordingSample, setRecordingSample] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPitchDraft(clampVoicePitch(preferences.voicePitch ?? 1.0));
  }, [preferences.voicePitch]);

  useEffect(() => {
    setRateDraft(clampVoiceRate(preferences.voiceRate ?? 1.0));
  }, [preferences.voiceRate]);

  useEffect(() => {
    return () => {
      if (stopPlaybackRef.current) {
        stopPlaybackRef.current();
        stopPlaybackRef.current = null;
      }
      stopBrowserSpeech();
      if (recordTimerRef.current) {
        window.clearTimeout(recordTimerRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, []);

  const stopPreview = () => {
    if (stopPlaybackRef.current) {
      stopPlaybackRef.current();
      stopPlaybackRef.current = null;
    }
    stopBrowserSpeech();
    setPlayingKey(null);
  };

  const commitPitch = (val: number) => {
    const clamped = clampVoicePitch(val);
    setPitchDraft(clamped);
    void updatePreferences(uid, { voicePitch: clamped }).catch((err) =>
      onNotice(err instanceof Error ? err.message : 'Unable to save pitch setting.')
    );
  };

  const commitRate = (val: number) => {
    const clamped = clampVoiceRate(val);
    setRateDraft(clamped);
    void updatePreferences(uid, { voiceRate: clamped }).catch((err) =>
      onNotice(err instanceof Error ? err.message : 'Unable to save speech rate.')
    );
  };

  const previewVoice = async (
    key: string,
    opts: {
      voice: VoiceProfile;
      style?: string;
      pitch: number;
      rate: number;
      label?: string;
    }
  ) => {
    if (systemConfig.killSwitchActive) return;
    if (playingKey === key) {
      stopPreview();
      return;
    }
    stopPreview();
    setPlayingKey(key);
    onNotice(null);

    const line =
      sampleText.trim() ||
      `Hey, I am ${preferences.assistantName}${opts.label ? ` using ${opts.label}` : ''}, synced with your ${environment.osVersion} device.`;

    const fallbackToBrowser = (err: unknown) => {
      const ok = speakBrowserFallback(
        line,
        {
          onEnd: () => setPlayingKey(null),
          onError: () => setPlayingKey(null),
        },
        { pitch: opts.pitch, rate: opts.rate }
      );
      if (!ok) {
        setPlayingKey(null);
        onNotice(err instanceof Error ? err.message : 'Unable to preview voice.');
      } else {
        onNotice('Previewed using local browser voice playback.');
      }
    };

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/tts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: line,
          voiceName: opts.voice,
          persona: preferences.persona,
          voiceStyle: opts.style || '',
          pitch: opts.pitch,
          rate: opts.rate,
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voice preview failed.');
      }
      const stopFn = await playTtsAudioBase64(
        data.audioBase64,
        data.mimeType || 'audio/wav',
        {
          pitch: opts.pitch,
          rate: opts.rate,
          onEnd: () => {
            stopPlaybackRef.current = null;
            setPlayingKey(null);
          },
          onError: () => {
            stopPlaybackRef.current = null;
            fallbackToBrowser(new Error('Audio playback failed.'));
          },
        }
      );
      stopPlaybackRef.current = stopFn;
    } catch (err) {
      fallbackToBrowser(err);
    }
  };

  const resetCreatorForm = () => {
    setEditingId(null);
    setVoiceName('');
    setBaseVoice(effectiveBaseVoice);
    setStylePrompt('');
    setVoiceDesc('');
    setCreatorPitch(pitchDraft);
    setCreatorRate(rateDraft);
    setAiPrompt('');
  };

  const openCreateForm = () => {
    resetCreatorForm();
    setShowCreator(true);
  };

  const openEditForm = (voice: CustomVoice) => {
    setEditingId(voice.id);
    setVoiceName(voice.name);
    setBaseVoice(voice.baseVoice);
    setStylePrompt(voice.stylePrompt);
    setVoiceDesc(voice.description || '');
    setCreatorPitch(clampVoicePitch(voice.pitch));
    setCreatorRate(clampVoiceRate(voice.rate));
    setAiPrompt('');
    setShowCreator(true);
  };

  const handleSaveCustomVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voiceName.trim() || savingVoice) return;
    setSavingVoice(true);
    onNotice(null);
    try {
      if (editingId) {
        await updateCustomVoice(uid, editingId, {
          name: voiceName.trim(),
          baseVoice,
          stylePrompt: stylePrompt.trim(),
          description: voiceDesc.trim(),
          pitch: creatorPitch,
          rate: creatorRate,
        });
        if (preferences.activeCustomVoiceId === editingId) {
          await updatePreferences(uid, {
            voiceName: baseVoice,
            voicePitch: creatorPitch,
            voiceRate: creatorRate,
          });
        }
        onNotice(`Updated custom voice "${voiceName.trim()}".`);
      } else {
        const newId = await createCustomVoice(uid, {
          name: voiceName.trim(),
          baseVoice,
          stylePrompt: stylePrompt.trim(),
          description: voiceDesc.trim(),
          pitch: creatorPitch,
          rate: creatorRate,
        });
        await updatePreferences(uid, {
          activeCustomVoiceId: newId,
          voiceName: baseVoice,
          voicePitch: creatorPitch,
          voiceRate: creatorRate,
        });
        onNotice(`Created and activated "${voiceName.trim()}".`);
      }
      setShowCreator(false);
      resetCreatorForm();
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to save custom voice.');
    } finally {
      setSavingVoice(false);
    }
  };

  const handleActivateCustomVoice = async (voice: CustomVoice) => {
    onNotice(null);
    try {
      await updatePreferences(uid, {
        activeCustomVoiceId: voice.id,
        voiceName: voice.baseVoice,
        voicePitch: clampVoicePitch(voice.pitch),
        voiceRate: clampVoiceRate(voice.rate),
      });
      onNotice(`Switched voice to "${voice.name}".`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to activate custom voice.');
    }
  };

  const handleDeleteVoice = async (voice: CustomVoice) => {
    onNotice(null);
    try {
      await deleteCustomVoice(uid, voice.id);
      if (preferences.activeCustomVoiceId === voice.id) {
        await updatePreferences(uid, { activeCustomVoiceId: '' });
      }
      setConfirmDeleteId(null);
      onNotice(`Removed custom voice "${voice.name}".`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to delete custom voice.');
    }
  };

  const runVoiceDesign = async (payload: {
    description?: string;
    audioBase64?: string;
    mimeType?: string;
  }) => {
    if (analyzingAi || systemConfig.killSwitchActive) return;
    setAnalyzingAi(true);
    onNotice(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/analyze-voice', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          ...payload,
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as {
        name?: string;
        baseVoice?: VoiceProfile;
        stylePrompt?: string;
        pitch?: number;
        rate?: number;
        description?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Voice design failed.');
      }
      if (data.name) setVoiceName(data.name);
      if (data.baseVoice) setBaseVoice(data.baseVoice);
      if (data.stylePrompt) setStylePrompt(data.stylePrompt);
      if (typeof data.pitch === 'number') setCreatorPitch(clampVoicePitch(data.pitch));
      if (typeof data.rate === 'number') setCreatorRate(clampVoiceRate(data.rate));
      if (data.description) setVoiceDesc(data.description);
      onNotice('AI drafted a voice profile below — preview it, tweak the sliders, and save.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Unable to design custom voice.');
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleToggleRecordSample = async () => {
    if (recordingSample) {
      if (recordTimerRef.current) {
        window.clearTimeout(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setRecordingSample(false);
      return;
    }

    if (!isAudioRecordingSupported()) {
      onNotice('Audio recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecordingSample(false);
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        if (blob.size < 400) {
          onNotice('Recording was too short. Try speaking for 3–8 seconds.');
          return;
        }
        void blobToBase64(blob).then((audioBase64) =>
          runVoiceDesign({
            audioBase64,
            mimeType: blob.type || 'audio/webm',
            description: aiPrompt.trim(),
          })
        );
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecordingSample(true);
      recordTimerRef.current = window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, 12000);
    } catch {
      onNotice('Microphone permission was denied.');
    }
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4.5 * 1024 * 1024) {
      onNotice('Please upload an audio clip under 4.5 MB.');
      return;
    }
    try {
      const audioBase64 = await blobToBase64(file);
      await runVoiceDesign({
        audioBase64,
        mimeType: file.type || 'audio/webm',
        description: aiPrompt.trim(),
      });
    } catch {
      onNotice('Could not read the selected audio file.');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Voice Tuning &amp; Custom Voice Studio
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Fine-tune pitch and speech rate with live previews, or create custom voice presets from scratch, a description, or a short audio sample.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (showCreator ? setShowCreator(false) : openCreateForm())}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {showCreator ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{showCreator ? 'Close Creator' : 'Create Voice'}</span>
        </button>
      </div>

      {/* Standard Voice Selection & Active Summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Active Base Voice{activeCustomVoice ? ` (from "${activeCustomVoice.name}")` : ''}
          </label>
          <select
            value={effectiveBaseVoice}
            onChange={(e) =>
              void updatePreferences(uid, {
                voiceName: e.target.value as VoiceProfile,
                activeCustomVoiceId: '',
              }).catch((err) =>
                onNotice(err instanceof Error ? err.message : 'Unable to change voice.')
              )
            }
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Preview Sample Line (Optional)
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={180}
              value={sampleText}
              onChange={(e) => setSampleText(e.target.value)}
              placeholder={`Hey, I am ${preferences.assistantName}...`}
              className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={systemConfig.killSwitchActive}
              onClick={() =>
                void previewVoice('active', {
                  voice: effectiveBaseVoice,
                  style: effectiveStyle,
                  pitch: pitchDraft,
                  rate: rateDraft,
                  label: activeCustomVoice?.name,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {playingKey === 'active' ? (
                <Square className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>{playingKey === 'active' ? 'Stop' : 'Preview'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Pitch & Speech Rate Sliders */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="voice-pitch-slider"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Voice Pitch
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                {pitchDraft.toFixed(2)}×
              </span>
              {Math.abs(pitchDraft - 1) > 0.01 && (
                <button
                  type="button"
                  onClick={() => commitPitch(1.0)}
                  aria-label="Reset voice pitch"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <input
            id="voice-pitch-slider"
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={pitchDraft}
            onChange={(e) => setPitchDraft(clampVoicePitch(Number(e.target.value)))}
            onMouseUp={(e) => commitPitch(Number((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => commitPitch(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => commitPitch(Number((e.target as HTMLInputElement).value))}
            className="w-full accent-blue-600 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Deeper (0.50×)</span>
            <span>Natural (1.00×)</span>
            <span>Higher (1.50×)</span>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="voice-rate-slider"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Speech Rate
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                {rateDraft.toFixed(2)}×
              </span>
              {Math.abs(rateDraft - 1) > 0.01 && (
                <button
                  type="button"
                  onClick={() => commitRate(1.0)}
                  aria-label="Reset speech rate"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <input
            id="voice-rate-slider"
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={rateDraft}
            onChange={(e) => setRateDraft(clampVoiceRate(Number(e.target.value)))}
            onMouseUp={(e) => commitRate(Number((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => commitRate(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => commitRate(Number((e.target as HTMLInputElement).value))}
            className="w-full accent-blue-600 cursor-pointer"
          />
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Slower (0.50×)</span>
            <span>Normal (1.00×)</span>
            <span>Faster (2.00×)</span>
          </div>
        </div>
      </div>

      {/* Custom Voice Creator / Editor Drawer */}
      {showCreator && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              {editingId ? 'Edit Custom Voice' : 'Create a New Custom Voice'}
            </h4>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Saved privately to your account
            </span>
          </div>

          {/* AI Voice Designer */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              <span>Design with AI (Describe a voice or analyze a short clip)</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                maxLength={300}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="e.g., Warm late-night radio host, calm, gentle smile, slightly slower cadence"
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={analyzingAi || systemConfig.killSwitchActive || !aiPrompt.trim()}
                onClick={() => void runVoiceDesign({ description: aiPrompt.trim() })}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{analyzingAi ? 'Designing...' : 'Generate Preset'}</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={analyzingAi || systemConfig.killSwitchActive}
                onClick={() => void handleToggleRecordSample()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                  recordingSample
                    ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{recordingSample ? 'Stop Recording (max 12s)' : 'Record Style Sample'}</span>
              </button>
              <button
                type="button"
                disabled={analyzingAi || systemConfig.killSwitchActive}
                onClick={() => audioFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Audio Clip</span>
              </button>
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => void handleAudioFileUpload(e)}
              />
              <span className="text-[11px] text-slate-400">
                Clips inspire an original preset (pitch, cadence &amp; energy)—no real-person cloning.
              </span>
            </div>
          </div>

          <form onSubmit={handleSaveCustomVoice} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Voice Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value)}
                  placeholder="e.g., Velvet Late-Night"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Base Voice
                </label>
                <select
                  value={baseVoice}
                  onChange={(e) => setBaseVoice(e.target.value as VoiceProfile)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Vocal Style Prompt
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={stylePrompt}
                onChange={(e) => setStylePrompt(e.target.value)}
                placeholder="Describe tone, warmth, articulation, and energy (sent to Gemini TTS)."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Short Note / Description (Optional)
              </label>
              <input
                type="text"
                maxLength={160}
                value={voiceDesc}
                onChange={(e) => setVoiceDesc(e.target.value)}
                placeholder="When you like to use this voice"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">Preset Pitch</span>
                  <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    {creatorPitch.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.5}
                  step={0.05}
                  value={creatorPitch}
                  onChange={(e) => setCreatorPitch(clampVoicePitch(Number(e.target.value)))}
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300 font-medium">Preset Rate</span>
                  <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    {creatorRate.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={creatorRate}
                  onChange={(e) => setCreatorRate(clampVoiceRate(Number(e.target.value)))}
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={systemConfig.killSwitchActive}
                onClick={() =>
                  void previewVoice('draft', {
                    voice: baseVoice,
                    style: stylePrompt,
                    pitch: creatorPitch,
                    rate: creatorRate,
                    label: voiceName.trim() || 'your new voice',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg"
              >
                {playingKey === 'draft' ? (
                  <Square className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>{playingKey === 'draft' ? 'Stop Preview' : 'Preview Draft'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreator(false);
                  resetCreatorForm();
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingVoice || !voiceName.trim()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
              >
                {savingVoice ? 'Saving...' : editingId ? 'Save Changes' : 'Save & Use Voice'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Saved Custom Voices Library */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
        <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Your Custom Voices ({customVoices.length})
        </p>
        {customVoices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            No custom voices yet. Click &ldquo;Create Voice&rdquo; to craft your own voice preset or design one with AI.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {customVoices.map((voice) => {
              const isActive = preferences.activeCustomVoiceId === voice.id;
              return (
                <div
                  key={voice.id}
                  className={`p-3.5 rounded-xl border transition-colors flex flex-col gap-2.5 ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {voice.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Base: {voice.baseVoice} · Pitch {clampVoicePitch(voice.pitch).toFixed(2)}× · Rate{' '}
                        {clampVoiceRate(voice.rate).toFixed(2)}×
                      </p>
                    </div>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        Active
                      </span>
                    )}
                  </div>
                  {(voice.description || voice.stylePrompt) && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {voice.description || voice.stylePrompt}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => void handleActivateCustomVoice(voice)}
                          className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                        >
                          Use
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={systemConfig.killSwitchActive}
                        onClick={() =>
                          void previewVoice(voice.id, {
                            voice: voice.baseVoice,
                            style: voice.stylePrompt,
                            pitch: voice.pitch,
                            rate: voice.rate,
                            label: voice.name,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-md"
                      >
                        {playingKey === voice.id ? (
                          <Square className="w-3 h-3" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        <span>{playingKey === voice.id ? 'Stop' : 'Test'}</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(voice)}
                        aria-label={`Edit ${voice.name}`}
                        className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === voice.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteVoice(voice)}
                            className="px-2 py-1 text-[11px] font-medium text-white bg-red-600 hover:bg-red-700 rounded"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(voice.id)}
                          aria-label={`Delete ${voice.name}`}
                          className="p-1.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
