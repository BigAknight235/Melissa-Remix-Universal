import type {
  AvatarAppearanceConfig,
  AvatarBackgroundStyle,
  AvatarEarringsStyle,
  AvatarEyebrowStyle,
  AvatarEyeShape,
  AvatarFaceShape,
  AvatarFacialHairStyle,
  AvatarFootwearStyle,
  AvatarFrecklesStyle,
  AvatarGlassesStyle,
  AvatarHairAccessoryStyle,
  AvatarHairStyle,
  AvatarJewelryStyle,
  AvatarLegwearStyle,
  AvatarMoodPreset,
  AvatarNoseStyle,
  AvatarOutfitStyle,
  AvatarPresentation,
  AvatarVoiceBinding,
  AvatarVoiceHint,
  AvatarVoiceStylePreset,
  MelissaExpression,
  PersonaMode,
  PersonalityTone,
  UserPreferences,
  VoiceProfile,
} from '../types';

export const MELISSA_DEFAULT_PREFERENCES_PATCH: Partial<
  Omit<UserPreferences, 'ownerId' | 'updatedAt'>
> = {
  assistantName: 'Melissa',
  persona: 'peer',
  verbosity: 'balanced',
  voiceName: 'Kore',
  personalityTone: 'tsundere_warm',
  avatarId: 'melissa_classic',
  voicePitch: 1.0,
  voiceRate: 1.0,
  activeCustomVoiceId: '',
  activeCustomAvatarId: '',
  activeSavedAvatarId: '',
  customAvatarCrop: { zoom: 1, offsetX: 0, offsetY: 0 },
};

export const SKIN_TONES = [
  { label: 'Porcelain', hex: '#fde7dc' },
  { label: 'Fair Warm', hex: '#f8d5c2' },
  { label: 'Light Neutral', hex: '#f1c4a8' },
  { label: 'Peach Beige', hex: '#e5b08f' },
  { label: 'Golden Sand', hex: '#d39870' },
  { label: 'Warm Honey', hex: '#be7f55' },
  { label: 'Amber Bronze', hex: '#9e623f' },
  { label: 'Rich Espresso', hex: '#76452b' },
  { label: 'Deep Cocoa', hex: '#54301f' },
];

export const HAIR_COLORS = [
  { label: 'Melissa Rose-Red', hex: '#c84b6b' },
  { label: 'Berry Plum', hex: '#7a2e55' },
  { label: 'Midnight Ink', hex: '#1e2438' },
  { label: 'Warm Espresso', hex: '#4a2e22' },
  { label: 'Chestnut', hex: '#7c4730' },
  { label: 'Copper Auburn', hex: '#b34b2e' },
  { label: 'Honey Blonde', hex: '#d7a85c' },
  { label: 'Platinum Pearl', hex: '#e8e4ea' },
  { label: 'Silver Lavender', hex: '#b7b3d8' },
  { label: 'Ocean Cobalt', hex: '#28569e' },
  { label: 'Sage Teal', hex: '#2f7a74' },
  { label: 'Sakura Pink', hex: '#eb8fb1' },
];

export const EYE_COLORS = [
  { label: 'Orchid Pink', hex: '#a84f86' },
  { label: 'Twilight Violet', hex: '#6c5ce7' },
  { label: 'Sky Blue', hex: '#3b82c4' },
  { label: 'Emerald', hex: '#2a9d6f' },
  { label: 'Warm Amber', hex: '#c67d2a' },
  { label: 'Hazel', hex: '#7f6239' },
  { label: 'Obsidian', hex: '#222634' },
  { label: 'Ruby', hex: '#b8324c' },
  { label: 'Silver Mist', hex: '#7b8fa1' },
];

export const OUTFIT_COLORS = [
  { label: 'Slate Charcoal', hex: '#293040' },
  { label: 'Obsidian', hex: '#181c26' },
  { label: 'Ivory Cream', hex: '#ece7e1' },
  { label: 'Blush Rose', hex: '#cf5d7d' },
  { label: 'Deep Burgundy', hex: '#6e2336' },
  { label: 'Navy Blue', hex: '#223a63' },
  { label: 'Cobalt', hex: '#2d62c4' },
  { label: 'Forest Sage', hex: '#396353' },
  { label: 'Warm Olive', hex: '#666b43' },
  { label: 'Royal Plum', hex: '#55326c' },
  { label: 'Terracotta', hex: '#a6513c' },
  { label: 'Gold Trim', hex: '#d4a64c' },
];

export const BLUSH_COLORS = [
  { label: 'Soft Rose', hex: '#eb7f98' },
  { label: 'Coral Peach', hex: '#f09175' },
  { label: 'Berry Pink', hex: '#d95b8b' },
  { label: 'Warm Clay', hex: '#cc7a66' },
];

export const LIPSTICK_COLORS = [
  { label: 'Natural Rose', hex: '#cf6f82' },
  { label: 'Berry Gloss', hex: '#b03c62' },
  { label: 'Velvet Red', hex: '#9e283b' },
  { label: 'Coral Nude', hex: '#d17867' },
  { label: 'Plum Dusk', hex: '#7c3959' },
];

export const FACE_SHAPES: Array<{ id: AvatarFaceShape; label: string }> = [
  { id: 'oval', label: 'Oval' },
  { id: 'round', label: 'Round' },
  { id: 'heart', label: 'Heart' },
  { id: 'sharp', label: 'Sharp' },
  { id: 'square', label: 'Square' },
];

export const HAIR_STYLES: Array<{
  id: AvatarHairStyle;
  label: string;
  group: 'feminine' | 'masculine' | 'neutral';
}> = [
  { id: 'layered_default', label: 'Layered Rose', group: 'feminine' },
  { id: 'long_waves', label: 'Long Waves', group: 'feminine' },
  { id: 'ponytail', label: 'High Ponytail', group: 'feminine' },
  { id: 'twin_tails', label: 'Twin Tails', group: 'feminine' },
  { id: 'messy_bun', label: 'Messy Bun', group: 'feminine' },
  { id: 'bob', label: 'Sleek Bob', group: 'neutral' },
  { id: 'long_straight', label: 'Long Straight', group: 'neutral' },
  { id: 'short_crop', label: 'Short Classic', group: 'masculine' },
  { id: 'messy_short', label: 'Textured Messy', group: 'masculine' },
  { id: 'undercut', label: 'Modern Undercut', group: 'masculine' },
];

export const EYE_SHAPES: Array<{ id: AvatarEyeShape; label: string }> = [
  { id: 'round', label: 'Round' },
  { id: 'almond', label: 'Almond' },
  { id: 'cat', label: 'Cat Eye' },
  { id: 'sharp', label: 'Sharp' },
  { id: 'droopy', label: 'Gentle' },
];

export const EYEBROW_STYLES: Array<{ id: AvatarEyebrowStyle; label: string }> = [
  { id: 'soft', label: 'Soft' },
  { id: 'arched', label: 'Arched' },
  { id: 'straight', label: 'Straight' },
  { id: 'bold', label: 'Bold' },
  { id: 'short', label: 'Short' },
];

export const NOSE_STYLES: Array<{ id: AvatarNoseStyle; label: string }> = [
  { id: 'small', label: 'Small' },
  { id: 'refined', label: 'Refined' },
  { id: 'button', label: 'Button' },
  { id: 'classic', label: 'Classic' },
];

export const FRECKLES_STYLES: Array<{ id: AvatarFrecklesStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'light', label: 'Light' },
  { id: 'scattered', label: 'Scattered' },
];

export const FACIAL_HAIR_STYLES: Array<{ id: AvatarFacialHairStyle; label: string }> = [
  { id: 'none', label: 'Clean Shaven' },
  { id: 'stubble', label: 'Light Stubble' },
  { id: 'goatee', label: 'Goatee' },
  { id: 'short_beard', label: 'Short Beard' },
  { id: 'full_beard', label: 'Full Beard' },
];

export const ADULT_GATED_OUTFITS: ReadonlySet<AvatarOutfitStyle> = new Set([
  'elegant_dress',
  'maid_inspired',
  'swimwear_style',
]);

export const OUTFIT_OPTIONS: Array<{
  id: AvatarOutfitStyle;
  label: string;
  group: 'feminine' | 'masculine' | 'neutral';
  adultOnly: boolean;
}> = [
  { id: 'hoodie', label: 'Zip Hoodie', group: 'neutral', adultOnly: false },
  { id: 'casual_cute', label: 'Casual Cute', group: 'feminine', adultOnly: false },
  { id: 'tomboy', label: 'Tomboy Jacket', group: 'feminine', adultOnly: false },
  { id: 'office', label: 'Office Blouse', group: 'feminine', adultOnly: false },
  { id: 'fantasy', label: 'Fantasy Tunic', group: 'neutral', adultOnly: false },
  { id: 'suit', label: 'Tailored Suit', group: 'masculine', adultOnly: false },
  { id: 'athletic', label: 'Athletic Top', group: 'masculine', adultOnly: false },
  { id: 'fantasy_armor', label: 'Fantasy Armor', group: 'masculine', adultOnly: false },
  { id: 'streetwear', label: 'Streetwear', group: 'masculine', adultOnly: false },
  { id: 'elegant_dress', label: 'Elegant Dress (18+)', group: 'feminine', adultOnly: true },
  { id: 'maid_inspired', label: 'Maid-Inspired (18+)', group: 'feminine', adultOnly: true },
  { id: 'swimwear_style', label: 'Resort Swimwear (18+)', group: 'feminine', adultOnly: true },
];

export const LEGWEAR_OPTIONS: Array<{
  id: AvatarLegwearStyle;
  label: string;
  adultOnly: boolean;
}> = [
  { id: 'none', label: 'None', adultOnly: false },
  { id: 'stockings', label: 'Sheer Stockings (18+)', adultOnly: true },
  { id: 'thigh_highs', label: 'Thigh-Highs (18+)', adultOnly: true },
];

export const FOOTWEAR_OPTIONS: Array<{
  id: AvatarFootwearStyle;
  label: string;
  adultOnly: boolean;
}> = [
  { id: 'sneakers', label: 'Sneakers', adultOnly: false },
  { id: 'boots', label: 'Boots', adultOnly: false },
  { id: 'loafers', label: 'Loafers', adultOnly: false },
  { id: 'heels', label: 'Heels (18+)', adultOnly: true },
];

export const GLASSES_OPTIONS: Array<{ id: AvatarGlassesStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'round', label: 'Round' },
  { id: 'rectangular', label: 'Rectangular' },
  { id: 'cat_eye', label: 'Cat Eye' },
  { id: 'sunglasses', label: 'Sunglasses' },
];

export const EARRINGS_OPTIONS: Array<{ id: AvatarEarringsStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'studs', label: 'Studs' },
  { id: 'hoops', label: 'Hoops' },
  { id: 'drops', label: 'Drops' },
];

export const HAIR_ACCESSORY_OPTIONS: Array<{ id: AvatarHairAccessoryStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'ribbon', label: 'Ribbon Bow' },
  { id: 'clips', label: 'Side Clips' },
  { id: 'headband', label: 'Headband' },
  { id: 'tiara', label: 'Mini Tiara' },
  { id: 'flower', label: 'Bloom Pin' },
];

export const JEWELRY_OPTIONS: Array<{ id: AvatarJewelryStyle; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'necklace', label: 'Pendant' },
  { id: 'choker', label: 'Choker' },
  { id: 'chain', label: 'Chain' },
  { id: 'watch', label: 'Wristwatch' },
  { id: 'watch_and_chain', label: 'Watch + Chain' },
];

export const BACKGROUND_OPTIONS: Array<{
  id: AvatarBackgroundStyle;
  label: string;
  colorA: string;
  colorB: string;
}> = [
  { id: 'studio_soft', label: 'Studio Slate', colorA: '#cbd5e1', colorB: '#64748b' },
  { id: 'sunset_glow', label: 'Sunset Glow', colorA: '#fdba74', colorB: '#be123c' },
  { id: 'midnight_nebula', label: 'Midnight', colorA: '#1e1b4b', colorB: '#4c1d95' },
  { id: 'botanical_mist', label: 'Botanical', colorA: '#d1fae5', colorB: '#0f766e' },
  { id: 'pastel_sky', label: 'Pastel Sky', colorA: '#e0f2fe', colorB: '#fbcfe8' },
  { id: 'warm_linen', label: 'Warm Linen', colorA: '#f5efe6', colorB: '#c8b8a6' },
  { id: 'cyber_grid', label: 'Neon Grid', colorA: '#0f172a', colorB: '#1d4ed8' },
  { id: 'solid', label: 'Solid Color', colorA: '#e2e8f0', colorB: '#e2e8f0' },
];

export const MOOD_OPTIONS: Array<{
  id: AvatarMoodPreset;
  label: string;
  expression: MelissaExpression;
}> = [
  { id: 'happy', label: 'Happy', expression: 'happy' },
  { id: 'tsundere', label: 'Tsundere', expression: 'teasing' },
  { id: 'caring', label: 'Caring', expression: 'caring' },
  { id: 'playful', label: 'Playful', expression: 'happy' },
  { id: 'focused', label: 'Focused', expression: 'thinking' },
  { id: 'neutral', label: 'Attentive', expression: 'neutral' },
  { id: 'concerned', label: 'Concerned', expression: 'concerned' },
];

export const VOICE_HINT_OPTIONS: Array<{ id: AvatarVoiceHint; label: string }> = [
  { id: 'feminine', label: 'Feminine' },
  { id: 'masculine', label: 'Masculine' },
  { id: 'neutral', label: 'Neutral' },
];

export const VOICE_STYLE_OPTIONS: Array<{
  id: AvatarVoiceStylePreset;
  label: string;
  prompt: string;
  tone: PersonalityTone;
}> = [
  {
    id: 'tsundere',
    label: 'Tsundere Warm',
    prompt: 'Lightly teasing, sharp and playful on the surface, warm and genuinely caring underneath.',
    tone: 'tsundere_warm',
  },
  {
    id: 'caring',
    label: 'Caring & Gentle',
    prompt: 'Warm, soothing, attentive, and encouraging with natural relaxed pacing.',
    tone: 'balanced_warm',
  },
  {
    id: 'playful',
    label: 'Playful & Bright',
    prompt: 'Upbeat, witty, sparkling energy with crisp smiling inflection.',
    tone: 'tsundere_warm',
  },
  {
    id: 'calm',
    label: 'Calm & Steady',
    prompt: 'Grounded, composed, measured pace with clear warm articulation.',
    tone: 'balanced_warm',
  },
  {
    id: 'confident',
    label: 'Confident & Crisp',
    prompt: 'Poised, assured, clear executive tone with approachable warmth.',
    tone: 'balanced_warm',
  },
];

export interface AvatarTemplatePreset {
  id: string;
  name: string;
  tagline: string;
  assistantName: string;
  personalityTone: PersonalityTone;
  persona: PersonaMode;
  presentation: AvatarPresentation;
  config: Partial<AvatarAppearanceConfig>;
  voice: Partial<AvatarVoiceBinding>;
}

export const AVATAR_BUILDER_PRESETS: AvatarTemplatePreset[] = [
  {
    id: 'melissa_vector',
    name: 'Melissa Inspired',
    tagline: 'Rose-red layered hair, orchid eyes, dark zip hoodie',
    assistantName: 'Melissa',
    personalityTone: 'tsundere_warm',
    persona: 'peer',
    presentation: 'feminine',
    config: {
      presentation: 'feminine',
      expression: 'tsundere',
      faceShape: 'heart',
      skinTone: '#f8d5c2',
      jawline: 28,
      shoulderWidth: 42,
      waistWidth: 38,
      hipWidth: 60,
      legLength: 56,
      bustSize: 48,
      chestWidth: 30,
      armSize: 28,
      glamLevel: 20,
      lipstickIntensity: 25,
      lipstickColor: '#cf6f82',
      eyelinerIntensity: 35,
      outfitFit: 55,
      hairStyle: 'layered_default',
      hairLength: 68,
      hairColorMode: 'gradient',
      hairColorPrimary: '#c84b6b',
      hairColorSecondary: '#7a2e55',
      eyeShape: 'almond',
      eyeSize: 106,
      eyeColorLeft: '#a84f86',
      eyeColorRight: '#6c5ce7',
      heterochromia: false,
      eyebrowStyle: 'soft',
      eyelashIntensity: 62,
      noseStyle: 'small',
      blushIntensity: 48,
      blushColor: '#eb7f98',
      freckles: 'none',
      facialHair: 'none',
      outfitStyle: 'hoodie',
      outfitColorPrimary: '#293040',
      outfitColorSecondary: '#cf5d7d',
      legwear: 'none',
      footwear: 'boots',
      glasses: 'none',
      earrings: 'studs',
      hairAccessory: 'clips',
      jewelry: 'necklace',
      backgroundStyle: 'studio_soft',
      backgroundColorA: '#cbd5e1',
      backgroundColorB: '#64748b',
    },
    voice: {
      voiceHint: 'feminine',
      voiceStyle: 'tsundere',
      baseVoice: 'Kore',
      pitch: 1.0,
      rate: 1.0,
    },
  },
  {
    id: 'aria_starlight',
    name: 'Aria Starlight',
    tagline: 'Silver-lavender bob, sky eyes, playful streetwear',
    assistantName: 'Aria',
    personalityTone: 'balanced_warm',
    persona: 'companion',
    presentation: 'feminine',
    config: {
      presentation: 'feminine',
      expression: 'playful',
      faceShape: 'round',
      skinTone: '#fde7dc',
      hairStyle: 'bob',
      hairLength: 42,
      hairColorMode: 'two_tone',
      hairColorPrimary: '#b7b3d8',
      hairColorSecondary: '#e8e4ea',
      eyeShape: 'round',
      eyeSize: 112,
      eyeColorLeft: '#3b82c4',
      eyeColorRight: '#2a9d6f',
      heterochromia: true,
      eyelashIntensity: 70,
      blushIntensity: 55,
      outfitStyle: 'casual_cute',
      outfitColorPrimary: '#223a63',
      outfitColorSecondary: '#e0f2fe',
      hairAccessory: 'ribbon',
      earrings: 'hoops',
      backgroundStyle: 'pastel_sky',
      backgroundColorA: '#e0f2fe',
      backgroundColorB: '#fbcfe8',
    },
    voice: {
      voiceHint: 'feminine',
      voiceStyle: 'playful',
      baseVoice: 'Puck',
      pitch: 1.05,
      rate: 1.05,
    },
  },
  {
    id: 'claire_studio',
    name: 'Claire Studio',
    tagline: 'Chestnut ponytail, glasses, focused office style',
    assistantName: 'Claire',
    personalityTone: 'balanced_warm',
    persona: 'technical',
    presentation: 'feminine',
    config: {
      presentation: 'feminine',
      expression: 'focused',
      faceShape: 'oval',
      skinTone: '#e5b08f',
      hairStyle: 'ponytail',
      hairLength: 62,
      hairColorMode: 'solid',
      hairColorPrimary: '#7c4730',
      hairColorSecondary: '#4a2e22',
      eyeShape: 'almond',
      eyeSize: 98,
      eyeColorLeft: '#2a9d6f',
      eyeColorRight: '#2a9d6f',
      heterochromia: false,
      freckles: 'light',
      outfitStyle: 'office',
      outfitColorPrimary: '#396353',
      outfitColorSecondary: '#ece7e1',
      glasses: 'rectangular',
      earrings: 'studs',
      backgroundStyle: 'botanical_mist',
      backgroundColorA: '#d1fae5',
      backgroundColorB: '#0f766e',
    },
    voice: {
      voiceHint: 'feminine',
      voiceStyle: 'calm',
      baseVoice: 'Zephyr',
      pitch: 0.95,
      rate: 1.0,
    },
  },
  {
    id: 'julian_exec',
    name: 'Julian Exec',
    tagline: 'Modern undercut, tailored suit, warm amber eyes',
    assistantName: 'Julian',
    personalityTone: 'balanced_warm',
    persona: 'chief_of_staff',
    presentation: 'masculine',
    config: {
      presentation: 'masculine',
      expression: 'focused',
      faceShape: 'square',
      skinTone: '#be7f55',
      jawline: 78,
      shoulderWidth: 76,
      waistWidth: 56,
      hipWidth: 46,
      bustSize: 0,
      chestWidth: 74,
      armSize: 66,
      hairStyle: 'undercut',
      hairLength: 28,
      hairColorMode: 'solid',
      hairColorPrimary: '#1e2438',
      hairColorSecondary: '#28569e',
      eyeShape: 'sharp',
      eyeSize: 92,
      eyeColorLeft: '#c67d2a',
      eyeColorRight: '#c67d2a',
      eyebrowStyle: 'bold',
      eyelashIntensity: 20,
      blushIntensity: 8,
      facialHair: 'stubble',
      outfitStyle: 'suit',
      outfitColorPrimary: '#181c26',
      outfitColorSecondary: '#2d62c4',
      footwear: 'loafers',
      jewelry: 'watch_and_chain',
      glasses: 'none',
      backgroundStyle: 'midnight_nebula',
      backgroundColorA: '#1e1b4b',
      backgroundColorB: '#4c1d95',
    },
    voice: {
      voiceHint: 'masculine',
      voiceStyle: 'confident',
      baseVoice: 'Charon',
      pitch: 0.9,
      rate: 0.98,
    },
  },
  {
    id: 'rowan_androgynous',
    name: 'Rowan Drift',
    tagline: 'Neutral silhouette, sage teal hair, streetwear vibe',
    assistantName: 'Rowan',
    personalityTone: 'balanced_warm',
    persona: 'peer',
    presentation: 'neutral',
    config: {
      presentation: 'neutral',
      expression: 'caring',
      faceShape: 'oval',
      skinTone: '#d39870',
      jawline: 52,
      shoulderWidth: 56,
      waistWidth: 50,
      hipWidth: 50,
      bustSize: 16,
      chestWidth: 52,
      armSize: 48,
      hairStyle: 'messy_short',
      hairLength: 36,
      hairColorMode: 'gradient',
      hairColorPrimary: '#2f7a74',
      hairColorSecondary: '#1e2438',
      eyeShape: 'cat',
      eyeSize: 100,
      eyeColorLeft: '#7b8fa1',
      eyeColorRight: '#c67d2a',
      heterochromia: true,
      freckles: 'scattered',
      facialHair: 'none',
      outfitStyle: 'streetwear',
      outfitColorPrimary: '#293040',
      outfitColorSecondary: '#d4a64c',
      glasses: 'round',
      earrings: 'hoops',
      jewelry: 'chain',
      backgroundStyle: 'cyber_grid',
      backgroundColorA: '#0f172a',
      backgroundColorB: '#1d4ed8',
    },
    voice: {
      voiceHint: 'neutral',
      voiceStyle: 'calm',
      baseVoice: 'Fenrir',
      pitch: 1.0,
      rate: 1.0,
    },
  },
  {
    id: 'soren_vanguard',
    name: 'Soren Knight',
    tagline: 'Long straight dark hair, fantasy armor, bold presence',
    assistantName: 'Soren',
    personalityTone: 'balanced_warm',
    persona: 'technical',
    presentation: 'masculine',
    config: {
      presentation: 'masculine',
      expression: 'focused',
      faceShape: 'sharp',
      skinTone: '#f1c4a8',
      jawline: 82,
      shoulderWidth: 84,
      waistWidth: 54,
      hipWidth: 44,
      bustSize: 0,
      chestWidth: 82,
      armSize: 78,
      hairStyle: 'long_straight',
      hairLength: 74,
      hairColorMode: 'two_tone',
      hairColorPrimary: '#1e2438',
      hairColorSecondary: '#b7b3d8',
      eyeShape: 'sharp',
      eyeSize: 94,
      eyeColorLeft: '#b8324c',
      eyeColorRight: '#b8324c',
      eyebrowStyle: 'bold',
      eyelashIntensity: 18,
      facialHair: 'short_beard',
      outfitStyle: 'fantasy_armor',
      outfitColorPrimary: '#223a63',
      outfitColorSecondary: '#d4a64c',
      footwear: 'boots',
      jewelry: 'none',
      backgroundStyle: 'sunset_glow',
      backgroundColorA: '#fdba74',
      backgroundColorB: '#be123c',
    },
    voice: {
      voiceHint: 'masculine',
      voiceStyle: 'confident',
      baseVoice: 'Fenrir',
      pitch: 0.85,
      rate: 0.95,
    },
  },
];

export const DEFAULT_VOICE_BY_HINT: Record<AvatarVoiceHint, VoiceProfile> = {
  feminine: 'Kore',
  masculine: 'Charon',
  neutral: 'Zephyr',
};

export function mapMoodToExpression(mood: AvatarMoodPreset): MelissaExpression {
  const found = MOOD_OPTIONS.find((m) => m.id === mood);
  return found ? found.expression : 'neutral';
}

export function mapExpressionToMood(expr: MelissaExpression): AvatarMoodPreset {
  if (expr === 'happy') return 'happy';
  if (expr === 'teasing') return 'tsundere';
  if (expr === 'caring') return 'caring';
  if (expr === 'thinking') return 'focused';
  if (expr === 'concerned') return 'concerned';
  return 'neutral';
}
