import type {
  AvatarPresetId,
  MelissaExpression,
  PersonalityTone,
  VoiceProfile,
} from '../types';

export interface AvatarPreset {
  id: AvatarPresetId;
  label: string;
  defaultName: string;
  description: string;
  linkedVoice: VoiceProfile;
  linkedVoiceLabel: string;
  defaultTone: PersonalityTone;
  supportsFullExpressions: boolean;
  talkingPortrait: string;
  portraits: Record<MelissaExpression, string>;
}

export const MELISSA_CLASSIC_EXPRESSIONS: Record<MelissaExpression, string> = {
  neutral: '/src/assets/images/melissa_neutral_v2_1797876107412.jpg',
  happy: '/src/assets/images/melissa_happy_v2_1797876106995.jpg',
  teasing: '/src/assets/images/melissa_teasing_v2_1797876107327.jpg',
  caring: '/src/assets/images/melissa_caring_v2_1797876108770.jpg',
  thinking: '/src/assets/images/melissa_thinking_v2_1797876108540.jpg',
  concerned: '/src/assets/images/melissa_concerned_v2_1797876406143.jpg',
};

export const ARIA_EXPRESSIONS: Record<MelissaExpression, string> = {
  neutral: '/src/assets/images/avatar_silver_companion_1797021123201.jpg',
  happy: '/src/assets/images/aria_happy_1797021944548.jpg',
  teasing: '/src/assets/images/aria_teasing_1797021945060.jpg',
  caring: '/src/assets/images/aria_caring_1797021945566.jpg',
  thinking: '/src/assets/images/aria_thinking_1797021944490.jpg',
  concerned: '/src/assets/images/aria_concerned_1797021945159.jpg',
};

export const CLAIRE_EXPRESSIONS: Record<MelissaExpression, string> = {
  neutral: '/src/assets/images/avatar_sage_engineer_1797021123194.jpg',
  happy: '/src/assets/images/claire_happy_1797021956938.jpg',
  teasing: '/src/assets/images/claire_teasing_1797021956441.jpg',
  caring: '/src/assets/images/claire_caring_1797021957716.jpg',
  thinking: '/src/assets/images/claire_thinking_1797021957220.jpg',
  concerned: '/src/assets/images/claire_concerned_1797021957201.jpg',
};

export const JULIAN_EXPRESSIONS: Record<MelissaExpression, string> = {
  neutral: '/src/assets/images/avatar_cobalt_scholar_1797021124208.jpg',
  happy: '/src/assets/images/julian_happy_1797021967832.jpg',
  teasing: '/src/assets/images/julian_teasing_1797021968017.jpg',
  caring: '/src/assets/images/julian_caring_1797021967783.jpg',
  thinking: '/src/assets/images/julian_thinking_1797021968338.jpg',
  concerned: '/src/assets/images/julian_concerned_1797021969214.jpg',
};

export const EXPRESSION_LABELS: Record<MelissaExpression, string> = {
  neutral: 'Attentive',
  happy: 'Happy',
  teasing: 'Teasing',
  caring: 'Caring',
  thinking: 'Thinking',
  concerned: 'Concerned',
};

export const AVATAR_PRESETS: AvatarPreset[] = [
  {
    id: 'melissa_classic',
    label: 'Melissa (Classic 2D)',
    defaultName: 'Melissa',
    description:
      'Red-pink layered hair, pink-purple eyes, dark zip hoodie — tsundere, kind, and hardworking with all 6 live expressions.',
    linkedVoice: 'Kore',
    linkedVoiceLabel: 'Kore · Warm & Expressive',
    defaultTone: 'tsundere_warm',
    supportsFullExpressions: true,
    talkingPortrait: '/src/assets/images/melissa_talking_v2_1797876108222.jpg',
    portraits: MELISSA_CLASSIC_EXPRESSIONS,
  },
  {
    id: 'silver_companion',
    label: 'Aria (Silver Companion)',
    defaultName: 'Aria',
    description:
      'Silver-lavender bob, sky-blue eyes, denim vest — bright, playful companion preset with all 6 live expressions.',
    linkedVoice: 'Puck',
    linkedVoiceLabel: 'Puck · Bright & Upbeat',
    defaultTone: 'balanced_warm',
    supportsFullExpressions: true,
    talkingPortrait: '/src/assets/images/aria_talking_1797022546337.jpg',
    portraits: ARIA_EXPRESSIONS,
  },
  {
    id: 'sage_engineer',
    label: 'Claire (Studio Engineer)',
    defaultName: 'Claire',
    description:
      'Chestnut hair, emerald eyes, olive crewneck — focused technical partner preset with all 6 live expressions.',
    linkedVoice: 'Zephyr',
    linkedVoiceLabel: 'Zephyr · Clear & Steady',
    defaultTone: 'balanced_warm',
    supportsFullExpressions: true,
    talkingPortrait: '/src/assets/images/claire_talking_1797022547098.jpg',
    portraits: CLAIRE_EXPRESSIONS,
  },
  {
    id: 'cobalt_scholar',
    label: 'Julian (Executive Lead)',
    defaultName: 'Julian',
    description:
      'Navy hair, amber eyes, tailored jacket — calm executive chief-of-staff preset with all 6 live expressions.',
    linkedVoice: 'Charon',
    linkedVoiceLabel: 'Charon · Deep & Composed',
    defaultTone: 'balanced_warm',
    supportsFullExpressions: true,
    talkingPortrait: '/src/assets/images/julian_talking_1797022546622.jpg',
    portraits: JULIAN_EXPRESSIONS,
  },
];

export function getAvatarPreset(avatarId?: AvatarPresetId): AvatarPreset {
  return AVATAR_PRESETS.find((p) => p.id === avatarId) || AVATAR_PRESETS[0];
}

export function getAvatarPortrait(
  avatarId: AvatarPresetId | undefined,
  expression: MelissaExpression = 'neutral'
): string {
  const preset = getAvatarPreset(avatarId);
  return preset.portraits[expression] || preset.portraits.neutral;
}

export function getAvatarSpeakingPortrait(avatarId: AvatarPresetId | undefined): string {
  return getAvatarPreset(avatarId).talkingPortrait;
}
