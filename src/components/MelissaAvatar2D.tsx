import { useEffect, useState } from 'react';
import {
  EXPRESSION_LABELS,
  getAvatarPortrait,
  getAvatarPreset,
  getAvatarSpeakingPortrait,
} from '../constants/avatars';
import { sanitizeAvatarCrop } from '../utils/avatarConfig';
import { CustomAvatarSVG } from './CustomAvatarSVG';
import type {
  AvatarImageCrop,
  AvatarPresetId,
  MelissaExpression,
  SavedAvatar,
} from '../types';

interface MelissaAvatar2DProps {
  avatarId?: AvatarPresetId;
  customAvatarUrl?: string;
  customAvatarCrop?: AvatarImageCrop;
  savedAvatar?: SavedAvatar | null;
  expression?: MelissaExpression;
  assistantName?: string;
  isSpeaking?: boolean;
  isThinking?: boolean;
  paused?: boolean;
  reducedMotion?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'hero';
  showLabel?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<MelissaAvatar2DProps['size']>, string> = {
  xs: 'w-9 h-9 rounded-lg',
  sm: 'w-12 h-12 rounded-xl',
  md: 'w-20 h-20 rounded-xl',
  lg: 'w-28 h-28 rounded-2xl',
  hero: 'w-full h-full min-h-[320px] rounded-xl',
};

const EXPRESSION_GLOW_CLASSES: Record<MelissaExpression, string> = {
  neutral: 'ring-0',
  happy: 'ring-2 ring-emerald-400/50',
  teasing: 'ring-2 ring-rose-400/55',
  caring: 'ring-2 ring-amber-300/55',
  thinking: 'ring-2 ring-blue-400/55',
  concerned: 'ring-2 ring-orange-400/55',
};

const EXPRESSION_FILTER_CLASSES: Record<MelissaExpression, string> = {
  neutral: '',
  happy: 'brightness-105 saturate-110 scale-[1.015]',
  teasing: 'contrast-105 saturate-110 -rotate-[0.6deg]',
  caring: 'brightness-105 sepia-[0.08]',
  thinking: 'saturate-90 scale-[1.01]',
  concerned: 'saturate-75 contrast-95',
};

export function MelissaAvatar2D({
  avatarId = 'melissa_classic',
  customAvatarUrl,
  customAvatarCrop,
  savedAvatar,
  expression = 'neutral',
  assistantName = 'Melissa',
  isSpeaking = false,
  isThinking = false,
  paused = false,
  reducedMotion = false,
  size = 'md',
  showLabel = false,
  className = '',
}: MelissaAvatar2DProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [mouthOpen, setMouthOpen] = useState(false);

  const effectiveExpression: MelissaExpression = paused
    ? 'concerned'
    : isThinking
    ? 'thinking'
    : expression;

  const isLayered = Boolean(savedAvatar && !customAvatarUrl);
  const isCustomUpload = Boolean(customAvatarUrl);
  const isCustom = isLayered || isCustomUpload;
  const preset = getAvatarPreset(avatarId);
  const baseSrc = customAvatarUrl || getAvatarPortrait(avatarId, effectiveExpression);
  const talkingSrc = getAvatarSpeakingPortrait(avatarId);
  const crop = sanitizeAvatarCrop(customAvatarCrop);

  // Preload the open-mouth speaking frame so frame swaps stay instantaneous
  useEffect(() => {
    if (isCustom) return;
    const img = new Image();
    img.src = talkingSrc;
  }, [isCustom, talkingSrc]);

  // Alternate between resting expression and open-mouth frame while actively speaking
  useEffect(() => {
    if (isCustom || !isSpeaking || paused) {
      setMouthOpen(false);
      return;
    }
    setMouthOpen(true);
    const interval = window.setInterval(() => {
      setMouthOpen((prev) => !prev);
    }, 185);
    return () => window.clearInterval(interval);
  }, [isCustom, isSpeaking, paused]);

  const src = !isCustom && isSpeaking && !paused && mouthOpen ? talkingSrc : baseSrc;

  useEffect(() => {
    setImgFailed(false);
  }, [baseSrc]);

  const expressionText = paused
    ? 'Paused'
    : isSpeaking
    ? 'Speaking'
    : isThinking
    ? 'Thinking'
    : EXPRESSION_LABELS[effectiveExpression] || 'Attentive';

  const initials = (assistantName || 'M').slice(0, 1).toUpperCase();
  const adaptiveExpressionCss =
    !paused && (isCustomUpload || !preset.supportsFullExpressions)
      ? EXPRESSION_FILTER_CLASSES[effectiveExpression]
      : '';

  return (
    <div
      className={`relative overflow-hidden select-none transition-shadow duration-300 ${
        SIZE_CLASSES[size]
      } ${!paused && size !== 'xs' ? EXPRESSION_GLOW_CLASSES[effectiveExpression] : ''} ${className}`}
    >
      {isLayered && savedAvatar ? (
        <CustomAvatarSVG
          config={savedAvatar.config}
          expressionOverride={effectiveExpression}
          isSpeaking={isSpeaking}
          isThinking={isThinking}
          paused={paused}
          reducedMotion={reducedMotion}
          label={`${assistantName} (${expressionText})`}
        />
      ) : (
        <div
          className={`w-full h-full relative transition-transform duration-300 ${
            paused
              ? 'grayscale opacity-75'
              : reducedMotion
              ? ''
              : isSpeaking
              ? 'melissa-talk-cadence'
              : 'melissa-breathe'
          }`}
        >
          {!imgFailed ? (
            <img
              src={src}
              alt={`${assistantName} (${expressionText})`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              style={
                isCustomUpload
                  ? {
                      transform: `scale(${crop.zoom}) translate(${crop.offsetX}%, ${crop.offsetY}%)`,
                      transformOrigin: 'center center',
                    }
                  : undefined
              }
              className={`w-full h-full ${
                size === 'hero' ? 'object-cover object-top bg-[#b2bac7]' : 'object-cover object-top'
              } transition-all duration-150 ${adaptiveExpressionCss}`}
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-rose-500/20 via-slate-800 to-purple-700/30 flex items-center justify-center text-white font-display font-bold text-xl">
              {initials}
            </div>
          )}

          {/* Lightweight periodic blink veil over upper portrait band for built-in portraits */}
          {!isCustom && !paused && !reducedMotion && size !== 'xs' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[24%] h-[18%] bg-slate-950/20 melissa-blink-overlay"
            />
          )}
        </div>
      )}

      {/* Speaking cadence visualizer */}
      {isSpeaking && !paused && (
        <div
          aria-label="Speaking cadence"
          className="pointer-events-none absolute bottom-2 right-2 flex items-end gap-0.5 px-1.5 py-1 rounded-md bg-slate-950/75 border border-white/10"
        >
          <span
            className="w-0.5 h-2.5 bg-rose-400 rounded-sm melissa-speak-bar"
            style={{ animationDelay: '0ms' }}
          />
          <span
            className="w-0.5 h-3.5 bg-pink-300 rounded-sm melissa-speak-bar"
            style={{ animationDelay: '130ms' }}
          />
          <span
            className="w-0.5 h-2 bg-rose-400 rounded-sm melissa-speak-bar"
            style={{ animationDelay: '260ms' }}
          />
        </div>
      )}

      {showLabel && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent px-3 py-2 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{assistantName}</p>
            <p className="text-[11px] text-slate-200 truncate">
              {expressionText}
              {!isLayered && !preset.supportsFullExpressions && effectiveExpression !== 'neutral'
                ? ' · Mood Aura'
                : ''}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
