export interface BrowserSpeechRecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

export interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: BrowserSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

const CANDIDATE_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

export function isAudioRecordingSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  return CANDIDATE_AUDIO_MIMES.find((mime) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 8192;
  const parts: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function stopBrowserSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore synthesis cancel errors
  }
}

export interface VoicePlaybackOptions {
  pitch?: number;
  rate?: number;
  onEnd?: () => void;
  onError?: () => void;
}

export function clampVoicePitch(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1.0;
  return Math.min(1.5, Math.max(0.5, Math.round(value * 20) / 20));
}

export function clampVoiceRate(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1.0;
  return Math.min(2.0, Math.max(0.5, Math.round(value * 20) / 20));
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function playWithHtmlAudio(
  audioBase64: string,
  mimeType: string,
  rate: number,
  options?: VoicePlaybackOptions
): () => void {
  const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
  audio.playbackRate = rate;
  // Preserve pitch when adjusting speed via HTMLAudioElement
  if ('preservesPitch' in audio) {
    audio.preservesPitch = true;
  } else if ('webkitPreservesPitch' in audio) {
    (audio as HTMLAudioElement & { webkitPreservesPitch: boolean }).webkitPreservesPitch = true;
  }

  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    audio.onended = null;
    audio.onerror = null;
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      // Ignore pause errors
    }
  };

  audio.onended = () => {
    if (stopped) return;
    stopped = true;
    options?.onEnd?.();
  };
  audio.onerror = () => {
    if (stopped) return;
    stopped = true;
    options?.onError?.();
  };

  void audio.play().catch(() => {
    if (!stopped) {
      stopped = true;
      options?.onError?.();
    }
  });

  return stop;
}

export async function playTtsAudioBase64(
  audioBase64: string,
  mimeType = 'audio/wav',
  options?: VoicePlaybackOptions
): Promise<() => void> {
  const rate = clampVoiceRate(options?.rate);
  const pitch = clampVoicePitch(options?.pitch);

  // When pitch is essentially neutral, HTMLAudioElement preserves pitch natively with crisp quality.
  if (Math.abs(pitch - 1.0) <= 0.02 || typeof window === 'undefined') {
    return playWithHtmlAudio(audioBase64, mimeType, rate, options);
  }

  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxCtor) {
    return playWithHtmlAudio(audioBase64, mimeType, rate, options);
  }

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtxCtor();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const decoded = await ctx.decodeAudioData(base64ToArrayBuffer(audioBase64));

    const source = ctx.createBufferSource();
    source.buffer = decoded;
    // source.playbackRate scales both speed and pitch by `rate`.
    source.playbackRate.value = rate;

    // Apply relative pitch factor so final pitch = rate * (pitch / rate) = pitch, speed = rate.
    const relPitch = Math.min(2.2, Math.max(0.45, pitch / rate));
    const windowSamples = Math.max(512, Math.round(ctx.sampleRate * 0.055));
    const bufSize = windowSamples + 4;
    const delayBuffer = new Float32Array(bufSize);
    let writeIdx = 0;
    let phase = 0;
    const phaseStep = (1 - relPitch) / windowSamples;

    const processor = ctx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      const output = event.outputBuffer.getChannelData(0);
      for (let i = 0; i < input.length; i += 1) {
        delayBuffer[writeIdx] = input[i];

        const p1 = ((phase % 1) + 1) % 1;
        const p2 = (p1 + 0.5) % 1;
        const d1 = p1 * windowSamples;
        const d2 = p2 * windowSamples;

        const r1 = (writeIdx - d1 + bufSize) % bufSize;
        const r1i = Math.floor(r1);
        const r1f = r1 - r1i;
        const s1 =
          delayBuffer[r1i] * (1 - r1f) + delayBuffer[(r1i + 1) % bufSize] * r1f;

        const r2 = (writeIdx - d2 + bufSize) % bufSize;
        const r2i = Math.floor(r2);
        const r2f = r2 - r2i;
        const s2 =
          delayBuffer[r2i] * (1 - r2f) + delayBuffer[(r2i + 1) % bufSize] * r2f;

        const w1 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p1);
        const w2 = 1 - w1;
        output[i] = s1 * w1 + s2 * w2;

        writeIdx = (writeIdx + 1) % bufSize;
        phase += phaseStep;
      }
    };

    source.connect(processor);
    processor.connect(ctx.destination);

    let stopped = false;
    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      try {
        source.onended = null;
        source.stop();
      } catch {
        // Ignore already-stopped source
      }
      try {
        source.disconnect();
        processor.disconnect();
        processor.onaudioprocess = null;
      } catch {
        // Ignore disconnect errors
      }
      if (ctx) {
        const closing = ctx;
        ctx = null;
        void closing.close().catch(() => {});
      }
    };

    source.onended = () => {
      if (stopped) return;
      cleanup();
      options?.onEnd?.();
    };

    source.start(0);
    return cleanup;
  } catch {
    if (ctx) {
      void ctx.close().catch(() => {});
    }
    return playWithHtmlAudio(audioBase64, mimeType, rate, options);
  }
}

export function speakBrowserFallback(
  text: string,
  callbacks?: { onEnd?: () => void; onError?: () => void },
  options?: { pitch?: number; rate?: number }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/```[\s\S]*?```/g, ' code snippet omitted ').trim();
    if (!cleaned) return false;
    const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 1200));
    utterance.rate = clampVoiceRate(options?.rate);
    utterance.pitch = clampVoicePitch(options?.pitch);
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = () => callbacks?.onError?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function updateMediaSessionPlayback(
  title: string,
  assistantName: string,
  artworkUrl: string,
  onStop: () => void
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    const absoluteArt = artworkUrl.startsWith('http')
      ? artworkUrl
      : `${window.location.origin}${artworkUrl}`;
    if (typeof MediaMetadata !== 'undefined') {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: assistantName,
        album: 'Personal AI Companion',
        artwork: [
          { src: absoluteArt, sizes: '512x512', type: 'image/jpeg' },
          { src: `${window.location.origin}/pwa-192x192.png`, sizes: '192x192', type: 'image/png' },
        ],
      });
    }
    navigator.mediaSession.playbackState = 'playing';
    navigator.mediaSession.setActionHandler('pause', onStop);
    navigator.mediaSession.setActionHandler('stop', onStop);
  } catch {
    // Ignore unsupported MediaSession actions
  }
}

export function clearMediaSessionPlayback(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.playbackState = 'none';
    navigator.mediaSession.setActionHandler('pause', null);
    navigator.mediaSession.setActionHandler('stop', null);
  } catch {
    // Ignore unsupported MediaSession cleanup
  }
}
