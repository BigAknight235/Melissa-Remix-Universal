import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Brain,
  Check,
  Copy,
  ExternalLink,
  HardDrive,
  Headphones,
  Laptop,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  connectGoogleWorkspace,
  getAuthHeaders,
  getWorkspaceAccessToken,
} from '../firebase';
import { MelissaAvatar2D } from './MelissaAvatar2D';
import { MarkdownBody } from './MarkdownBody';
import { EXPRESSION_LABELS, getAvatarPortrait } from '../constants/avatars';
import {
  blobToBase64,
  clampVoicePitch,
  clampVoiceRate,
  clearMediaSessionPlayback,
  getSpeechRecognitionConstructor,
  isAudioRecordingSupported,
  pickSupportedAudioMimeType,
  playTtsAudioBase64,
  speakBrowserFallback,
  stopBrowserSpeech,
  updateMediaSessionPlayback,
  type BrowserSpeechRecognition,
} from '../utils/audio';
import {
  addMemory,
  addMessage,
  createThread,
  deleteThread,
  subscribeMessages,
  updateThreadMeta,
} from '../services/firestoreService';
import {
  sanitizeDriveFilename,
  uploadTextFileToDrive,
  WorkspaceAuthError,
} from '../services/workspaceService';
import { formatTimestamp } from '../utils/environment';
import type {
  AdaptiveMemory,
  CustomVoice,
  DetectedEnvironment,
  DialogueMessage,
  DialogueThread,
  FocusArea,
  MelissaExpression,
  MemoryCategory,
  ProactiveOffer,
  SystemConfig,
  TestingGround,
  UserPreferences,
} from '../types';

interface DialogueWorkspaceProps {
  uid: string;
  threads: DialogueThread[];
  activeThreadId: string | null;
  onSelectThread: (threadId: string | null) => void;
  preferences: UserPreferences;
  customAvatarUrl?: string;
  customAvatarCrop?: import('../types').AvatarImageCrop;
  savedAvatar?: import('../types').SavedAvatar | null;
  activeCustomVoice?: CustomVoice | null;
  memories: AdaptiveMemory[];
  proactiveOffers: ProactiveOffer[];
  pendingPromptLaunch: { id: string; prompt: string } | null;
  onConsumePendingPrompt: () => void;
  onAcceptProactiveOffer: (offer: ProactiveOffer) => void;
  onDismissProactiveOffer: (offerId: string) => void;
  environment: DetectedEnvironment;
  systemConfig: SystemConfig;
  testingGroundPreview: TestingGround;
  onChangeTestingGroundPreview: (ground: TestingGround) => void;
  onExpressionChange?: (expression: MelissaExpression) => void;
  onSpeakingChange?: (speaking: boolean) => void;
  workspaceSummary?: string;
  initialDraftPrompt?: { id: string; text: string } | null;
  onConsumeInitialDraft?: () => void;
  voiceLaunchTrigger?: number;
}

const FOCUS_OPTIONS: Array<{ id: FocusArea; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'research', label: 'Web Research' },
  { id: 'coding', label: 'Coding' },
  { id: 'system', label: 'System Help' },
  { id: 'writing', label: 'Writing' },
  { id: 'scheduling', label: 'Scheduling' },
];

const QUICK_STARTERS: Array<{ focus: FocusArea; label: string; prompt: string }> = [
  {
    focus: 'research',
    label: 'Verify latest local tech news',
    prompt: 'Give me a concise briefing on the most significant AI and developer tooling releases from the last 7 days with sources.',
  },
  {
    focus: 'system',
    label: 'Organize cluttered downloads',
    prompt: 'Help me design a clean folder convention for my Downloads and Desktop directories on my current operating system.',
  },
  {
    focus: 'scheduling',
    label: 'Plan a focused morning block',
    prompt: 'Structure a realistic 3-hour deep-work morning schedule factoring in my local time and short breaks.',
  },
  {
    focus: 'coding',
    label: 'Audit workflow automation',
    prompt: 'Suggest 3 practical ways I can automate repetitive weekly tasks on my current machine without fragile scripts.',
  },
];

export function DialogueWorkspace({
  uid,
  threads,
  activeThreadId,
  onSelectThread,
  preferences,
  customAvatarUrl,
  customAvatarCrop,
  savedAvatar,
  activeCustomVoice,
  memories,
  proactiveOffers,
  pendingPromptLaunch,
  onConsumePendingPrompt,
  onAcceptProactiveOffer,
  onDismissProactiveOffer,
  environment,
  systemConfig,
  testingGroundPreview,
  onChangeTestingGroundPreview,
  onExpressionChange,
  onSpeakingChange,
  workspaceSummary,
  initialDraftPrompt,
  onConsumeInitialDraft,
  voiceLaunchTrigger = 0,
}: DialogueWorkspaceProps) {
  const [messages, setMessages] = useState<DialogueMessage[]>([]);
  const [focusArea, setFocusArea] = useState<FocusArea>('general');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [learning, setLearning] = useState(false);
  const [learnNotice, setLearnNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedSend, setLastFailedSend] = useState<{
    text: string;
    inputMode: 'text' | 'voice';
    forceNewThread: boolean;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [liveExpression, setLiveExpression] = useState<MelissaExpression>('neutral');

  // Voice recording, hands-free loop & TTS playback state
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [handsFreeMode, setHandsFreeMode] = useState(false);
  const [driveConfirmOpen, setDriveConfirmOpen] = useState(false);
  const [driveSaving, setDriveSaving] = useState(false);
  const [savedDriveFile, setSavedDriveFile] = useState<{ name: string; webViewLink: string } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioStopRef = useRef<(() => void) | null>(null);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const handsFreeRef = useRef(false);
  const autoListenTimerRef = useRef<number | null>(null);
  const startVoiceListeningRef = useRef<(() => Promise<void>) | null>(null);

  const consumedPromptIdRef = useRef<string | null>(null);
  const consumedDraftIdRef = useRef<string | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;
  const pendingOffers = proactiveOffers.filter((o) => o.status === 'pending').slice(0, 2);

  useEffect(() => {
    if (activeThread) {
      setFocusArea(activeThread.focusArea);
    }
  }, [activeThread]);

  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      setLiveExpression('neutral');
      return;
    }
    const unsub = subscribeMessages(uid, activeThreadId, (msgs) => {
      setMessages(msgs);
      const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
      if (lastAssistant?.expression) {
        setLiveExpression(lastAssistant.expression);
        onExpressionChange?.(lastAssistant.expression);
      }
    });
    return () => unsub();
  }, [uid, activeThreadId, onExpressionChange]);

  useEffect(() => {
    onSpeakingChange?.(speakingId !== null);
  }, [speakingId, onSpeakingChange]);

  useEffect(() => {
    scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  useEffect(() => {
    if (!pendingPromptLaunch || systemConfig.killSwitchActive) return;
    if (consumedPromptIdRef.current === pendingPromptLaunch.id) return;
    consumedPromptIdRef.current = pendingPromptLaunch.id;
    const promptToRun = pendingPromptLaunch.prompt;
    onConsumePendingPrompt();
    void handleSend(promptToRun, 'text', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPromptLaunch, systemConfig.killSwitchActive]);

  useEffect(() => {
    if (!initialDraftPrompt) return;
    if (consumedDraftIdRef.current === initialDraftPrompt.id) return;
    consumedDraftIdRef.current = initialDraftPrompt.id;
    setDraft(initialDraftPrompt.text);
    onConsumeInitialDraft?.();
    composerRef.current?.focus();
  }, [initialDraftPrompt, onConsumeInitialDraft]);

  useEffect(() => {
    if (!voiceLaunchTrigger) return;
    setLearnNotice('Voice command ready — tap the microphone button below to speak.');
    composerRef.current?.focus();
  }, [voiceLaunchTrigger]);

  const clearAutoListenTimer = () => {
    if (autoListenTimerRef.current !== null) {
      window.clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  };

  const disableHandsFree = (notice?: string) => {
    handsFreeRef.current = false;
    setHandsFreeMode(false);
    clearAutoListenTimer();
    if (notice) {
      setErrorMsg(notice);
    }
  };

  const scheduleAutoListen = () => {
    clearAutoListenTimer();
    if (!handsFreeRef.current || systemConfig.killSwitchActive) return;
    autoListenTimerRef.current = window.setTimeout(() => {
      autoListenTimerRef.current = null;
      if (!handsFreeRef.current || systemConfig.killSwitchActive) return;
      void startVoiceListeningRef.current?.();
    }, 450);
  };

  useEffect(() => {
    handsFreeRef.current = handsFreeMode;
  }, [handsFreeMode]);

  useEffect(() => {
    if (systemConfig.killSwitchActive && handsFreeRef.current) {
      disableHandsFree();
      stopAudioPlayback();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [systemConfig.killSwitchActive]);

  useEffect(() => {
    return () => {
      handsFreeRef.current = false;
      clearAutoListenTimer();
      if (activeAudioStopRef.current) {
        activeAudioStopRef.current();
        activeAudioStopRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (speechRecRef.current) {
        try {
          speechRecRef.current.stop();
        } catch {
          // Ignore SpeechRecognition stop errors on unmount
        }
        speechRecRef.current = null;
      }
      stopBrowserSpeech();
      clearMediaSessionPlayback();
    };
  }, []);

  const stopAudioPlayback = () => {
    if (activeAudioStopRef.current) {
      activeAudioStopRef.current();
      activeAudioStopRef.current = null;
    }
    stopBrowserSpeech();
    clearMediaSessionPlayback();
    setSpeakingId(null);
  };

  const playSpeechForMessage = async (
    msgId: string,
    text: string,
    options?: { autoListenAfter?: boolean }
  ) => {
    if (systemConfig.killSwitchActive) return;
    if (speakingId === msgId && !options?.autoListenAfter) {
      stopAudioPlayback();
      return;
    }
    stopAudioPlayback();
    setSpeakingId(msgId);
    setErrorMsg(null);

    const handlePlaybackDone = () => {
      clearMediaSessionPlayback();
      setSpeakingId(null);
      if (options?.autoListenAfter && handsFreeRef.current && !systemConfig.killSwitchActive) {
        scheduleAutoListen();
      }
    };

    const portraitArtwork = customAvatarUrl || getAvatarPortrait(preferences.avatarId, liveExpression);
    updateMediaSessionPlayback(
      activeThread?.title || `${preferences.assistantName} Reply`,
      preferences.assistantName,
      portraitArtwork,
      stopAudioPlayback
    );

    const effectiveVoiceName = activeCustomVoice?.baseVoice || preferences.voiceName;
    const effectiveVoiceStyle = activeCustomVoice?.stylePrompt || '';
    const effectivePitch = clampVoicePitch(preferences.voicePitch ?? activeCustomVoice?.pitch ?? 1.0);
    const effectiveRate = clampVoiceRate(preferences.voiceRate ?? activeCustomVoice?.rate ?? 1.0);

    const tryBrowserFallback = (fallbackErr: unknown) => {
      const started = speakBrowserFallback(
        text,
        {
          onEnd: () => {
            handlePlaybackDone();
          },
          onError: () => {
            clearMediaSessionPlayback();
            setSpeakingId(null);
            if (options?.autoListenAfter && handsFreeRef.current) {
              disableHandsFree(
                fallbackErr instanceof Error
                  ? `Hands-free paused: ${fallbackErr.message}`
                  : 'Hands-free paused because voice playback failed.'
              );
            } else {
              setErrorMsg(fallbackErr instanceof Error ? fallbackErr.message : 'Speech playback failed.');
            }
          },
        },
        { pitch: effectivePitch, rate: effectiveRate }
      );
      if (!started) {
        clearMediaSessionPlayback();
        setSpeakingId(null);
        if (options?.autoListenAfter && handsFreeRef.current) {
          disableHandsFree(
            fallbackErr instanceof Error
              ? `Hands-free paused: ${fallbackErr.message}`
              : 'Hands-free paused because voice playback is unavailable.'
          );
        } else {
          setErrorMsg(fallbackErr instanceof Error ? fallbackErr.message : 'Speech playback failed.');
        }
      }
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      tryBrowserFallback(new Error('Offline: browser voice playback unavailable.'));
      return;
    }

    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/tts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text,
          voiceName: effectiveVoiceName,
          voiceStyle: effectiveVoiceStyle,
          pitch: effectivePitch,
          rate: effectiveRate,
          persona: preferences.persona,
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string; error?: string };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Unable to synthesize voice playback.');
      }
      const stopFn = await playTtsAudioBase64(data.audioBase64, data.mimeType || 'audio/wav', {
        pitch: effectivePitch,
        rate: effectiveRate,
        onEnd: () => {
          activeAudioStopRef.current = null;
          handlePlaybackDone();
        },
        onError: () => {
          activeAudioStopRef.current = null;
          clearMediaSessionPlayback();
          setSpeakingId(null);
          if (options?.autoListenAfter && handsFreeRef.current) {
            disableHandsFree('Hands-free paused because audio playback failed.');
          }
        },
      });
      activeAudioStopRef.current = stopFn;
    } catch (err) {
      tryBrowserFallback(err);
    }
  };

  const handleSend = async (
    textOverride?: string,
    inputMode: 'text' | 'voice' = 'text',
    forceNewThread = false,
    focusOverride?: FocusArea
  ) => {
    const content = (textOverride ?? draft).trim();
    if (!content || sending || systemConfig.killSwitchActive) return;

    const effectiveFocus = focusOverride ?? focusArea;
    setErrorMsg(null);
    setLearnNotice(null);
    setLastFailedSend(null);
    setSending(true);
    if (!textOverride) setDraft('');

    try {
      const priorMessages = forceNewThread ? [] : messages;
      const historyPayload = priorMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: content,
          history: historyPayload,
          preferences,
          focusArea: effectiveFocus,
          environment: {
            ...environment,
            testingGround: testingGroundPreview,
            localTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          memories: preferences.adaptiveLearningEnabled
            ? memories.map((m) => ({
                category: m.category,
                fact: m.fact,
                pinned: m.pinned,
              }))
            : [],
          workspaceContext: workspaceSummary || '',
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        sources?: Array<{ title: string; uri: string }>;
        expression?: MelissaExpression;
        error?: string;
      };

      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Assistant failed to respond.');
      }

      const replyExpression: MelissaExpression = data.expression || 'neutral';
      setLiveExpression(replyExpression);
      onExpressionChange?.(replyExpression);

      let targetThreadId = forceNewThread ? null : activeThreadId;
      if (!targetThreadId) {
        const title = content.slice(0, 64) + (content.length > 64 ? '...' : '');
        targetThreadId = await createThread(uid, title, effectiveFocus, testingGroundPreview);
        onSelectThread(targetThreadId);
      }

      const deviceSummary = `${testingGroundPreview} · ${environment.osVersion} · ${environment.timezone}`;
      await addMessage(uid, targetThreadId, {
        role: 'user',
        content,
        inputMode,
        deviceContext: deviceSummary,
      });

      await addMessage(uid, targetThreadId, {
        role: 'assistant',
        content: data.reply,
        inputMode,
        deviceContext: deviceSummary,
        expression: replyExpression,
        sources: data.sources || [],
      });

      await updateThreadMeta(uid, targetThreadId, {
        messageCount: priorMessages.length + 2,
        focusArea: effectiveFocus,
      });

      if (preferences.voiceAutoSpeak || handsFreeRef.current) {
        void playSpeechForMessage(`latest_${Date.now()}`, data.reply, {
          autoListenAfter: handsFreeRef.current,
        });
      }
    } catch (err) {
      if (!textOverride) setDraft(content);
      setLastFailedSend({ text: content, inputMode, forceNewThread });
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message.');
      if (handsFreeRef.current) {
        disableHandsFree();
      }
    } finally {
      setSending(false);
    }
  };

  const startVoiceListening = async () => {
    if (systemConfig.killSwitchActive || recording || sending || transcribing) return;
    setErrorMsg(null);

    const startSpeechRecognitionFallback = () => {
      const RecCtor = getSpeechRecognitionConstructor();
      if (!RecCtor) {
        if (handsFreeRef.current) {
          disableHandsFree('Hands-free voice mode is not supported in this browser.');
        } else {
          setErrorMsg('Microphone voice recording is not supported in this browser.');
        }
        return false;
      }
      const recognition = new RecCtor();
      recognition.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;
      let receivedResult = false;
      recognition.onresult = (event) => {
        const spoken = event.results?.[0]?.[0]?.transcript?.trim();
        if (!spoken) return;
        receivedResult = true;
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setDraft((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
          setLearnNotice('Captured voice note offline — send once back online.');
          if (handsFreeRef.current) disableHandsFree();
        } else {
          void handleSend(spoken, 'voice');
        }
      };
      recognition.onerror = () => {
        setRecording(false);
        speechRecRef.current = null;
        if (handsFreeRef.current) {
          disableHandsFree('Hands-free paused — could not hear clearly. Tap Hands-Free to resume.');
        } else {
          setErrorMsg('Voice recognition could not hear clearly. Try again or type your message.');
        }
      };
      recognition.onend = () => {
        setRecording(false);
        speechRecRef.current = null;
        if (!receivedResult && handsFreeRef.current) {
          disableHandsFree('Hands-free paused because no speech was detected.');
        }
      };
      speechRecRef.current = recognition;
      recognition.start();
      setRecording(true);
      return true;
    };

    if (!isAudioRecordingSupported() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      startSpeechRecognitionFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosenMime = pickSupportedAudioMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      const effectiveMime = recorder.mimeType || chosenMime || 'audio/webm';
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: effectiveMime });
        if (blob.size < 400) {
          if (handsFreeRef.current) {
            disableHandsFree('Hands-free paused because the clip was too short.');
          } else {
            setErrorMsg('Recording was too short—please speak a bit longer and tap stop.');
          }
          return;
        }

        setTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const headers = await getAuthHeaders();
          const res = await fetch('/api/assistant/transcribe', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              audioBase64,
              mimeType: effectiveMime,
              killSwitchActive: systemConfig.killSwitchActive,
            }),
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'Voice transcription failed.');
          }
          if (data.transcript) {
            await handleSend(data.transcript, 'voice');
          } else if (handsFreeRef.current) {
            disableHandsFree('Hands-free paused because no speech was detected.');
          } else {
            setErrorMsg('No speech was detected in that clip.');
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to transcribe voice command.';
          if (handsFreeRef.current) {
            disableHandsFree(`Hands-free paused: ${msg}`);
          } else {
            setErrorMsg(msg);
          }
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      if (!startSpeechRecognitionFallback()) {
        if (handsFreeRef.current) {
          disableHandsFree('Hands-free paused: microphone permission is required.');
        } else {
          setErrorMsg('Microphone permission is required for voice commands.');
        }
      }
    }
  };

  startVoiceListeningRef.current = startVoiceListening;

  const stopActiveRecording = () => {
    if (speechRecRef.current) {
      speechRecRef.current.stop();
      setRecording(false);
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleToggleRecording = async () => {
    if (systemConfig.killSwitchActive) return;
    if (recording) {
      stopActiveRecording();
      return;
    }
    await startVoiceListening();
  };

  const handleToggleHandsFree = () => {
    if (systemConfig.killSwitchActive) return;
    if (handsFreeRef.current) {
      disableHandsFree();
      stopAudioPlayback();
      stopActiveRecording();
      setLearnNotice('Hands-free voice loop stopped.');
      return;
    }
    handsFreeRef.current = true;
    setHandsFreeMode(true);
    setErrorMsg(null);
    setLearnNotice(
      `Hands-free voice loop active — speak, tap the mic to send, and ${preferences.assistantName} will listen again after replying.`
    );
    if (!recording && !sending && !transcribing && speakingId === null) {
      void startVoiceListening();
    }
  };

  const getChatExportFilename = () =>
    sanitizeDriveFilename(`melissa-chat-${activeThread?.title || focusArea}`, 'md');

  const formatChatMarkdown = () => {
    const title = activeThread?.title || `${preferences.assistantName} Conversation`;
    const header = [
      `# ${title}`,
      '',
      `- **Assistant:** ${preferences.assistantName}`,
      `- **Focus Area:** ${focusArea}`,
      `- **Exported:** ${new Date().toLocaleString()}`,
      `- **Messages:** ${messages.length}`,
      '',
      '---',
      '',
    ].join('\n');

    const body = messages
      .map((m) => {
        const speaker = m.role === 'user' ? 'You' : preferences.assistantName;
        const lines = [
          `## ${speaker} (${formatTimestamp(m.createdAt)})`,
          '',
          m.content,
        ];
        if (m.sources && m.sources.length > 0) {
          lines.push('', '**Sources:**');
          m.sources.forEach((s) => lines.push(`- [${s.title}](${s.uri})`));
        }
        return lines.join('\n');
      })
      .join('\n\n---\n\n');

    return `${header}${body}\n`;
  };

  const handleConfirmSaveChatToDrive = async () => {
    if (driveSaving || messages.length === 0 || systemConfig.killSwitchActive) return;
    setDriveSaving(true);
    setErrorMsg(null);
    setSavedDriveFile(null);
    try {
      let activeToken = getWorkspaceAccessToken();
      if (!activeToken) {
        activeToken = await connectGoogleWorkspace();
      }
      const fileName = getChatExportFilename();
      const created = await uploadTextFileToDrive(activeToken, {
        name: fileName,
        content: formatChatMarkdown(),
        mimeType: 'text/markdown',
      });
      setDriveConfirmOpen(false);
      setSavedDriveFile({ name: created.name, webViewLink: created.webViewLink });
      setLearnNotice(`Saved conversation to Google Drive as "${created.name}".`);
    } catch (err) {
      setDriveConfirmOpen(false);
      if (err instanceof WorkspaceAuthError) {
        setErrorMsg('Your Google Workspace session expired. Click Save to Drive again to reconnect.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to save chat to Google Drive.');
      }
    } finally {
      setDriveSaving(false);
    }
  };

  const handleLearnFromChat = async () => {
    if (messages.length < 2 || learning || systemConfig.killSwitchActive) return;
    setLearning(true);
    setLearnNotice(null);
    setErrorMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/assistant/learn', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          history: messages.map((m) => ({ role: m.role, content: m.content })),
          existingMemories: memories.map((m) => ({ category: m.category, fact: m.fact })),
          killSwitchActive: systemConfig.killSwitchActive,
        }),
      });
      const data = (await res.json()) as {
        memories?: Array<{ category: MemoryCategory; fact: string; confidence: number }>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Memory synthesis failed.');
      }
      const extracted = data.memories || [];
      if (extracted.length === 0) {
        setLearnNotice('No new durable preferences found in this thread.');
      } else {
        for (const item of extracted) {
          await addMemory(uid, {
            category: item.category,
            fact: item.fact,
            source: 'learned',
            confidence: item.confidence,
            pinned: false,
          });
        }
        setLearnNotice(`Learned ${extracted.length} new adaptive ${extracted.length === 1 ? 'memory' : 'memories'}.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Adaptive learning failed.');
    } finally {
      setLearning(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-full min-h-[620px]">
      {/* Thread History Rail */}
      <aside className="w-full lg:w-64 shrink-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Conversations
          </h2>
          <button
            type="button"
            onClick={() => onSelectThread(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 max-h-56 lg:max-h-[540px]">
          {threads.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              Your cross-platform synced threads will appear here.
            </p>
          ) : (
            threads.map((thread) => {
              const selected = thread.id === activeThreadId;
              return (
                <div
                  key={thread.id}
                  className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    selected
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectThread(thread.id)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-xs font-medium truncate">{thread.title}</p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums truncate">
                      {thread.focusArea} · {thread.deviceOrigin}
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete thread"
                    onClick={() => {
                      void deleteThread(uid, thread.id)
                        .then(() => {
                          if (selected) onSelectThread(null);
                        })
                        .catch((err) =>
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Unable to delete thread.'
                          )
                        );
                    }}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-slate-400 hover:text-red-600 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Dialogue Viewport (adapts cleanly to Laptop or Phone Testing Ground preview) */}
      <div
        className={`flex-1 flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-all ${
          testingGroundPreview === 'phone' ? 'max-w-[420px] mx-auto w-full' : 'w-full'
        }`}
      >
        {/* Workspace Toolbar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
            {FOCUS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFocusArea(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  focusArea === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeTestingGroundPreview('laptop')}
                title="Personal Laptop Testing Ground"
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  testingGroundPreview === 'laptop'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>Laptop</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTestingGroundPreview('phone')}
                title="Personal Phone Testing Ground"
                className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  testingGroundPreview === 'phone'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Phone</span>
              </button>
            </div>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSavedDriveFile(null);
                  setDriveConfirmOpen(true);
                }}
                disabled={driveSaving || systemConfig.killSwitchActive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <HardDrive className="w-3.5 h-3.5 text-sky-600" />
                <span>Save to Drive</span>
              </button>
            )}

            {preferences.adaptiveLearningEnabled && messages.length >= 2 && (
              <button
                type="button"
                onClick={handleLearnFromChat}
                disabled={learning || systemConfig.killSwitchActive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Brain className="w-3.5 h-3.5" />
                <span>{learning ? 'Learning...' : 'Extract Memory'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Service Availability Banner */}
        {systemConfig.killSwitchActive && (
          <div className="px-4 py-3 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
            <span>
              {systemConfig.killSwitchReason || 'Melissa services are temporarily paused.'}
            </span>
          </div>
        )}

        {/* Live 2D Companion Presence Strip next to Dialogue */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <MelissaAvatar2D
              avatarId={preferences.avatarId}
              customAvatarUrl={customAvatarUrl}
              customAvatarCrop={customAvatarCrop}
              savedAvatar={savedAvatar}
              expression={liveExpression}
              assistantName={preferences.assistantName}
              isSpeaking={speakingId !== null}
              isThinking={sending || transcribing}
              paused={systemConfig.killSwitchActive}
              reducedMotion={Boolean(preferences.reducedMotion)}
              size="md"
            />
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
                  {preferences.assistantName}
                </p>
                <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                  {systemConfig.killSwitchActive
                    ? 'Paused'
                    : speakingId !== null
                    ? 'Speaking aloud'
                    : sending || transcribing
                    ? 'Thinking'
                    : EXPRESSION_LABELS[liveExpression]}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {(preferences.personalityTone || 'tsundere_warm') === 'tsundere_warm'
                  ? 'Warm, teasing & loyal companion · Kind boundaries'
                  : 'Warm, direct & grounded companion · Kind boundaries'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {handsFreeMode && (
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                Hands-Free On
              </span>
            )}
            <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
              Voice: {activeCustomVoice ? activeCustomVoice.name : preferences.voiceName}
              {Math.abs((preferences.voicePitch ?? 1) - 1) > 0.02 ||
              Math.abs((preferences.voiceRate ?? 1) - 1) > 0.02
                ? ` (${clampVoicePitch(preferences.voicePitch).toFixed(2)}×P · ${clampVoiceRate(
                    preferences.voiceRate
                  ).toFixed(2)}×R)`
                : ''}
            </span>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-6 space-y-6">
              <div className="space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {preferences.assistantName} · {environment.osVersion} · {environment.timezone} ·{' '}
                  {preferences.adaptiveLearningEnabled
                    ? `${memories.length} active memories`
                    : 'Adaptive memory paused'}
                  {workspaceSummary ? ' · Calendar, Tasks & Gmail connected' : ''}
                </p>
                <h3 className="text-xl font-display font-semibold text-slate-900 dark:text-white">
                  How can I help on your {testingGroundPreview === 'phone' ? 'phone' : 'laptop'} today?
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Ask questions with live search citations, speak a voice command, or pick a workflow below.
                </p>
              </div>

              {preferences.adaptiveLearningEnabled && pendingOffers.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Proactive Predictions Ready for You</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {pendingOffers.map((offer) => (
                      <div
                        key={offer.id}
                        className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/40 dark:bg-blue-950/20 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            Predicted Next Need · {Math.round(offer.confidence * 100)}%
                          </p>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {offer.title}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {offer.rationale}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={systemConfig.killSwitchActive}
                            onClick={() => onAcceptProactiveOffer(offer)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <span>Run Proactive Help</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDismissProactiveOffer(offer.id)}
                            aria-label="Dismiss proactive prediction"
                            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {QUICK_STARTERS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    disabled={systemConfig.killSwitchActive}
                    onClick={() => {
                      setFocusArea(starter.focus);
                      void handleSend(starter.prompt, 'text', false, starter.focus);
                    }}
                    className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 bg-slate-50/50 dark:bg-slate-800/40 transition-colors space-y-1 disabled:opacity-50"
                  >
                    <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {FOCUS_OPTIONS.find((f) => f.id === starter.focus)?.label}
                    </p>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      {starter.label}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 ${
                      isUser
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <MarkdownBody text={msg.content} invert={isUser} />

                    {!isUser && msg.sources && msg.sources.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1.5">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Grounded Sources
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          {msg.sources.map((src, i) => (
                            <a
                              key={i}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline max-w-[260px] truncate"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500 tabular-nums px-1">
                    <span>
                      {isUser ? 'You' : preferences.assistantName} · {msg.inputMode === 'voice' ? 'Voice' : 'Text'} ·{' '}
                      {formatTimestamp(msg.createdAt)}
                    </span>
                    {!isUser && (
                      <>
                        <button
                          type="button"
                          onClick={() => playSpeechForMessage(msg.id, msg.content)}
                          disabled={systemConfig.killSwitchActive}
                          className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                        >
                          {speakingId === msg.id ? (
                            <>
                              <Square className="w-3 h-3" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3" />
                              <span>Speak</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {preferences.assistantName} is thinking...
            </div>
          )}
          <div ref={scrollBottomRef} />
        </div>

        {/* Feedback Notices */}
        {(errorMsg || learnNotice) && (
          <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-3">
            <span className={errorMsg ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
              {errorMsg || learnNotice}
              {!errorMsg && savedDriveFile?.webViewLink && (
                <a
                  href={savedDriveFile.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 inline-flex items-center gap-1 underline text-blue-600 dark:text-blue-400"
                >
                  <span>Open in Drive</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              {errorMsg && lastFailedSend && (
                <button
                  type="button"
                  disabled={sending || systemConfig.killSwitchActive}
                  onClick={() => {
                    const retry = lastFailedSend;
                    void handleSend(retry.text, retry.inputMode, retry.forceNewThread);
                  }}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setLearnNotice(null);
                  setSavedDriveFile(null);
                  setLastFailedSend(null);
                }}
                className="text-slate-400 hover:text-slate-600 whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-end gap-2"
        >
          <button
            type="button"
            onClick={handleToggleRecording}
            disabled={systemConfig.killSwitchActive || transcribing || sending}
            title={recording ? 'Stop recording voice command' : 'Speak voice command'}
            className={`p-2.5 rounded-lg border transition-colors shrink-0 ${
              recording
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            } disabled:opacity-50`}
          >
            {recording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleToggleHandsFree}
            disabled={systemConfig.killSwitchActive}
            title={
              handsFreeMode
                ? 'Stop hands-free voice loop'
                : 'Start hands-free continuous voice loop (auto-listen after reply)'
            }
            aria-pressed={handsFreeMode}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 rounded-lg border text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
              handsFreeMode
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
            } disabled:opacity-50`}
          >
            <Headphones className="w-4 h-4" />
            <span className="hidden sm:inline">
              {handsFreeMode ? 'Stop Loop' : 'Hands-Free'}
            </span>
          </button>

          <textarea
            ref={composerRef}
            rows={1}
            value={draft}
            disabled={systemConfig.killSwitchActive || sending || transcribing}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              systemConfig.killSwitchActive
                ? 'Assistant services are temporarily paused'
                : recording
                ? handsFreeMode
                  ? 'Hands-free listening... tap mic to send your turn'
                  : 'Listening for voice command... click microphone to send'
                : transcribing
                ? 'Transcribing voice command...'
                : `Message ${preferences.assistantName} (${focusArea})...`
            }
            className="flex-1 resize-none rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={!draft.trim() || sending || systemConfig.killSwitchActive}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>Send</span>
          </button>
        </form>
      </div>

      {/* Save Chat to Google Drive Confirmation Modal */}
      {driveConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-chat-drive-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg shrink-0 bg-blue-50 dark:bg-blue-950/50 text-blue-600">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="save-chat-drive-title"
                  className="text-base font-display font-semibold text-slate-900 dark:text-white"
                >
                  Save Conversation to Google Drive?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Upload <strong>{getChatExportFilename()}</strong> ({messages.length} messages formatted in Markdown) to your Google Drive root folder.
                </p>
                {!getWorkspaceAccessToken() && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                    Google Drive is not connected in this session yet. Confirming will open Google sign-in to authorize saving this file.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={driveSaving}
                onClick={() => setDriveConfirmOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={driveSaving}
                onClick={() => void handleConfirmSaveChatToDrive()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
              >
                {driveSaving
                  ? 'Saving...'
                  : getWorkspaceAccessToken()
                  ? 'Save to Drive'
                  : 'Connect Drive & Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
