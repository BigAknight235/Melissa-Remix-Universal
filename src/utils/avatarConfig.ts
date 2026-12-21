import {
  ADULT_GATED_OUTFITS,
  BLUSH_COLORS,
  EYE_COLORS,
  HAIR_COLORS,
  LIPSTICK_COLORS,
  OUTFIT_COLORS,
  SKIN_TONES,
} from '../constants/avatarCreator';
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
  AvatarHairColorMode,
  AvatarHairStyle,
  AvatarImageCrop,
  AvatarJewelryStyle,
  AvatarLegwearStyle,
  AvatarMoodPreset,
  AvatarNoseStyle,
  AvatarOutfitStyle,
  AvatarPresentation,
  AvatarVoiceBinding,
  AvatarVoiceHint,
  AvatarVoiceStylePreset,
  PersonaMode,
  PersonalityTone,
  SavedAvatar,
  VoiceProfile,
} from '../types';

const VALID_PRESENTATIONS: readonly AvatarPresentation[] = ['feminine', 'masculine', 'neutral'];
const VALID_FACE_SHAPES: readonly AvatarFaceShape[] = ['oval', 'round', 'heart', 'sharp', 'square'];
const VALID_HAIR_STYLES: readonly AvatarHairStyle[] = [
  'layered_default',
  'long_waves',
  'ponytail',
  'twin_tails',
  'messy_bun',
  'bob',
  'long_straight',
  'short_crop',
  'messy_short',
  'undercut',
];
const VALID_HAIR_COLOR_MODES: readonly AvatarHairColorMode[] = ['solid', 'gradient', 'two_tone'];
const VALID_EYE_SHAPES: readonly AvatarEyeShape[] = ['round', 'almond', 'cat', 'sharp', 'droopy'];
const VALID_EYEBROWS: readonly AvatarEyebrowStyle[] = ['soft', 'arched', 'straight', 'bold', 'short'];
const VALID_NOSES: readonly AvatarNoseStyle[] = ['small', 'refined', 'classic', 'button'];
const VALID_FRECKLES: readonly AvatarFrecklesStyle[] = ['none', 'light', 'scattered'];
const VALID_FACIAL_HAIR: readonly AvatarFacialHairStyle[] = [
  'none',
  'stubble',
  'short_beard',
  'full_beard',
  'goatee',
];
const VALID_OUTFITS: readonly AvatarOutfitStyle[] = [
  'hoodie',
  'casual_cute',
  'tomboy',
  'office',
  'fantasy',
  'suit',
  'athletic',
  'fantasy_armor',
  'streetwear',
  'elegant_dress',
  'maid_inspired',
  'swimwear_style',
];
const VALID_LEGWEAR: readonly AvatarLegwearStyle[] = ['none', 'stockings', 'thigh_highs'];
const VALID_FOOTWEAR: readonly AvatarFootwearStyle[] = ['sneakers', 'boots', 'loafers', 'heels'];
const VALID_GLASSES: readonly AvatarGlassesStyle[] = [
  'none',
  'round',
  'rectangular',
  'cat_eye',
  'sunglasses',
];
const VALID_EARRINGS: readonly AvatarEarringsStyle[] = ['none', 'studs', 'hoops', 'drops'];
const VALID_HAIR_ACCESSORIES: readonly AvatarHairAccessoryStyle[] = [
  'none',
  'ribbon',
  'clips',
  'headband',
  'tiara',
  'flower',
];
const VALID_JEWELRY: readonly AvatarJewelryStyle[] = [
  'none',
  'necklace',
  'choker',
  'chain',
  'watch',
  'watch_and_chain',
];
const VALID_BACKGROUNDS: readonly AvatarBackgroundStyle[] = [
  'studio_soft',
  'sunset_glow',
  'midnight_nebula',
  'botanical_mist',
  'pastel_sky',
  'warm_linen',
  'cyber_grid',
  'solid',
];
const VALID_MOODS: readonly AvatarMoodPreset[] = [
  'happy',
  'tsundere',
  'caring',
  'playful',
  'focused',
  'neutral',
  'concerned',
];
const VALID_VOICES: readonly VoiceProfile[] = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
const VALID_VOICE_HINTS: readonly AvatarVoiceHint[] = ['feminine', 'masculine', 'neutral'];
const VALID_VOICE_STYLES: readonly AvatarVoiceStylePreset[] = [
  'tsundere',
  'caring',
  'playful',
  'calm',
  'confident',
];
const VALID_TONES: readonly PersonalityTone[] = ['tsundere_warm', 'balanced_warm'];
const VALID_PERSONAS: readonly PersonaMode[] = ['peer', 'chief_of_staff', 'technical', 'companion'];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function pickHex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR_RE.test(value) ? value.toLowerCase() : fallback;
}

export function createDefaultAvatarConfig(): AvatarAppearanceConfig {
  return {
    presentation: 'feminine',
    expression: 'happy',
    faceShape: 'heart',
    skinTone: '#f8d5c2',
    jawline: 28,
    shoulderWidth: 42,
    waistWidth: 38,
    hipWidth: 60,
    legLength: 56,
    bustSize: 40,
    chestWidth: 32,
    armSize: 28,
    glamLevel: 15,
    lipstickIntensity: 20,
    lipstickColor: '#cf6f82',
    eyelinerIntensity: 30,
    outfitFit: 50,
    hairStyle: 'layered_default',
    hairLength: 68,
    hairColorMode: 'gradient',
    hairColorPrimary: '#c84b6b',
    hairColorSecondary: '#7a2e55',
    eyeShape: 'almond',
    eyeSize: 105,
    eyeColorLeft: '#a84f86',
    eyeColorRight: '#6c5ce7',
    heterochromia: false,
    eyebrowStyle: 'soft',
    eyelashIntensity: 60,
    noseStyle: 'small',
    blushIntensity: 46,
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
    accessorySize: 100,
    accessoryOffsetY: 0,
    backgroundStyle: 'studio_soft',
    backgroundColorA: '#cbd5e1',
    backgroundColorB: '#64748b',
  };
}

export function createDefaultVoiceBinding(): AvatarVoiceBinding {
  return {
    voiceHint: 'feminine',
    voiceStyle: 'tsundere',
    baseVoice: 'Kore',
    pitch: 1.0,
    rate: 1.0,
    stylePrompt:
      'Lightly teasing, sharp and playful on the surface, warm and genuinely caring underneath.',
  };
}

export function sanitizeAvatarCrop(raw?: Partial<AvatarImageCrop> | null): AvatarImageCrop {
  return {
    zoom: clampNum(raw?.zoom, 1, 2.6, 1),
    offsetX: clampNum(raw?.offsetX, -50, 50, 0),
    offsetY: clampNum(raw?.offsetY, -50, 50, 0),
  };
}

export function sanitizeAvatarConfig(
  raw?: Partial<AvatarAppearanceConfig> | null
): AvatarAppearanceConfig {
  const base = createDefaultAvatarConfig();
  if (!raw || typeof raw !== 'object') return base;

  return {
    presentation: pickEnum(raw.presentation, VALID_PRESENTATIONS, base.presentation),
    expression: pickEnum(raw.expression, VALID_MOODS, base.expression),
    faceShape: pickEnum(raw.faceShape, VALID_FACE_SHAPES, base.faceShape),
    skinTone: pickHex(raw.skinTone, base.skinTone),
    jawline: clampNum(raw.jawline, 0, 100, base.jawline),
    shoulderWidth: clampNum(raw.shoulderWidth, 0, 100, base.shoulderWidth),
    waistWidth: clampNum(raw.waistWidth, 0, 100, base.waistWidth),
    hipWidth: clampNum(raw.hipWidth, 0, 100, base.hipWidth),
    legLength: clampNum(raw.legLength, 0, 100, base.legLength),
    bustSize: clampNum(raw.bustSize, 0, 100, base.bustSize),
    chestWidth: clampNum(raw.chestWidth, 0, 100, base.chestWidth),
    armSize: clampNum(raw.armSize, 0, 100, base.armSize),
    glamLevel: clampNum(raw.glamLevel, 0, 100, base.glamLevel),
    lipstickIntensity: clampNum(raw.lipstickIntensity, 0, 100, base.lipstickIntensity),
    lipstickColor: pickHex(raw.lipstickColor, base.lipstickColor),
    eyelinerIntensity: clampNum(raw.eyelinerIntensity, 0, 100, base.eyelinerIntensity),
    outfitFit: clampNum(raw.outfitFit, 0, 100, base.outfitFit),
    hairStyle: pickEnum(raw.hairStyle, VALID_HAIR_STYLES, base.hairStyle),
    hairLength: clampNum(raw.hairLength, 0, 100, base.hairLength),
    hairColorMode: pickEnum(raw.hairColorMode, VALID_HAIR_COLOR_MODES, base.hairColorMode),
    hairColorPrimary: pickHex(raw.hairColorPrimary, base.hairColorPrimary),
    hairColorSecondary: pickHex(raw.hairColorSecondary, base.hairColorSecondary),
    eyeShape: pickEnum(raw.eyeShape, VALID_EYE_SHAPES, base.eyeShape),
    eyeSize: clampNum(raw.eyeSize, 65, 130, base.eyeSize),
    eyeColorLeft: pickHex(raw.eyeColorLeft, base.eyeColorLeft),
    eyeColorRight: pickHex(raw.eyeColorRight, base.eyeColorRight),
    heterochromia: Boolean(raw.heterochromia),
    eyebrowStyle: pickEnum(raw.eyebrowStyle, VALID_EYEBROWS, base.eyebrowStyle),
    eyelashIntensity: clampNum(raw.eyelashIntensity, 0, 100, base.eyelashIntensity),
    noseStyle: pickEnum(raw.noseStyle, VALID_NOSES, base.noseStyle),
    blushIntensity: clampNum(raw.blushIntensity, 0, 100, base.blushIntensity),
    blushColor: pickHex(raw.blushColor, base.blushColor),
    freckles: pickEnum(raw.freckles, VALID_FRECKLES, base.freckles),
    facialHair: pickEnum(raw.facialHair, VALID_FACIAL_HAIR, base.facialHair),
    outfitStyle: pickEnum(raw.outfitStyle, VALID_OUTFITS, base.outfitStyle),
    outfitColorPrimary: pickHex(raw.outfitColorPrimary, base.outfitColorPrimary),
    outfitColorSecondary: pickHex(raw.outfitColorSecondary, base.outfitColorSecondary),
    legwear: pickEnum(raw.legwear, VALID_LEGWEAR, base.legwear),
    footwear: pickEnum(raw.footwear, VALID_FOOTWEAR, base.footwear),
    glasses: pickEnum(raw.glasses, VALID_GLASSES, base.glasses),
    earrings: pickEnum(raw.earrings, VALID_EARRINGS, base.earrings),
    hairAccessory: pickEnum(raw.hairAccessory, VALID_HAIR_ACCESSORIES, base.hairAccessory),
    jewelry: pickEnum(raw.jewelry, VALID_JEWELRY, base.jewelry),
    accessorySize: clampNum(raw.accessorySize, 70, 130, base.accessorySize),
    accessoryOffsetY: clampNum(raw.accessoryOffsetY, -10, 10, base.accessoryOffsetY),
    backgroundStyle: pickEnum(raw.backgroundStyle, VALID_BACKGROUNDS, base.backgroundStyle),
    backgroundColorA: pickHex(raw.backgroundColorA, base.backgroundColorA),
    backgroundColorB: pickHex(raw.backgroundColorB, base.backgroundColorB),
  };
}

export function sanitizeVoiceBinding(
  raw?: Partial<AvatarVoiceBinding> | null
): AvatarVoiceBinding {
  const base = createDefaultVoiceBinding();
  if (!raw || typeof raw !== 'object') return base;
  return {
    voiceHint: pickEnum(raw.voiceHint, VALID_VOICE_HINTS, base.voiceHint),
    voiceStyle: pickEnum(raw.voiceStyle, VALID_VOICE_STYLES, base.voiceStyle),
    baseVoice: pickEnum(raw.baseVoice, VALID_VOICES, base.baseVoice),
    pitch: clampNum(raw.pitch, 0.5, 1.5, base.pitch),
    rate: clampNum(raw.rate, 0.5, 2.0, base.rate),
    stylePrompt:
      typeof raw.stylePrompt === 'string'
        ? raw.stylePrompt.trim().slice(0, 300)
        : base.stylePrompt,
  };
}

/**
 * Enforces the opt-in 18+ age gate on an avatar configuration.
 * When disabled, all adult-gated outfits, legwear, heels, and amplified body/glam sliders
 * are deterministically clamped to safe standard defaults.
 */
export function clampAvatarConfigForAgeGate(
  config: AvatarAppearanceConfig,
  adultEnabled: boolean
): AvatarAppearanceConfig {
  const clean = sanitizeAvatarConfig(config);
  if (adultEnabled) return clean;

  return {
    ...clean,
    bustSize: Math.min(clean.bustSize, 32),
    chestWidth: Math.min(clean.chestWidth, 62),
    armSize: Math.min(clean.armSize, 58),
    glamLevel: Math.min(clean.glamLevel, 25),
    lipstickIntensity: Math.min(clean.lipstickIntensity, 35),
    eyelinerIntensity: Math.min(clean.eyelinerIntensity, 45),
    outfitFit: Math.min(clean.outfitFit, 60),
    outfitStyle: ADULT_GATED_OUTFITS.has(clean.outfitStyle) ? 'hoodie' : clean.outfitStyle,
    legwear: clean.legwear === 'none' ? 'none' : 'none',
    footwear: clean.footwear === 'heels' ? 'boots' : clean.footwear,
  };
}

// Undo / Redo pure history state
export interface HistoryStack<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createHistory<T>(initial: T): HistoryStack<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(
  stack: HistoryStack<T>,
  next: T,
  maxDepth = 30
): HistoryStack<T> {
  const prevJson = JSON.stringify(stack.present);
  const nextJson = JSON.stringify(next);
  if (prevJson === nextJson) return stack;
  const past = [...stack.past, stack.present].slice(-maxDepth);
  return { past, present: next, future: [] };
}

export function undoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future].slice(0, 30),
  };
}

export function redoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past, stack.present].slice(-30),
    present: next,
    future: stack.future.slice(1),
  };
}

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

export function randomizeAvatarConfig(
  adultEnabled: boolean,
  rng: () => number = Math.random,
  preferredPresentation?: AvatarPresentation
): AvatarAppearanceConfig {
  const presentation = preferredPresentation || pickRandom(VALID_PRESENTATIONS, rng);
  const outfitPool = adultEnabled
    ? VALID_OUTFITS
    : VALID_OUTFITS.filter((o) => !ADULT_GATED_OUTFITS.has(o));

  const heterochromia = rng() < 0.22;
  const leftEye = pickRandom(EYE_COLORS, rng).hex;
  const rightEye = heterochromia ? pickRandom(EYE_COLORS, rng).hex : leftEye;

  const base: AvatarAppearanceConfig = {
    presentation,
    expression: pickRandom(VALID_MOODS, rng),
    faceShape: pickRandom(VALID_FACE_SHAPES, rng),
    skinTone: pickRandom(SKIN_TONES, rng).hex,
    jawline:
      presentation === 'masculine'
        ? Math.round(58 + rng() * 34)
        : presentation === 'feminine'
        ? Math.round(14 + rng() * 32)
        : Math.round(32 + rng() * 34),
    shoulderWidth:
      presentation === 'masculine'
        ? Math.round(62 + rng() * 32)
        : presentation === 'feminine'
        ? Math.round(28 + rng() * 30)
        : Math.round(40 + rng() * 30),
    waistWidth:
      presentation === 'feminine' ? Math.round(24 + rng() * 32) : Math.round(44 + rng() * 34),
    hipWidth:
      presentation === 'feminine' ? Math.round(52 + rng() * 36) : Math.round(36 + rng() * 28),
    legLength: Math.round(35 + rng() * 45),
    bustSize: presentation === 'feminine' ? Math.round(25 + rng() * 55) : 0,
    chestWidth: presentation === 'masculine' ? Math.round(52 + rng() * 42) : Math.round(28 + rng() * 28),
    armSize: presentation === 'masculine' ? Math.round(48 + rng() * 42) : Math.round(22 + rng() * 26),
    glamLevel: presentation === 'feminine' ? Math.round(rng() * 70) : Math.round(rng() * 18),
    lipstickIntensity: presentation === 'feminine' ? Math.round(rng() * 65) : 0,
    lipstickColor: pickRandom(LIPSTICK_COLORS, rng).hex,
    eyelinerIntensity: presentation === 'feminine' ? Math.round(15 + rng() * 65) : Math.round(rng() * 20),
    outfitFit: Math.round(30 + rng() * 50),
    hairStyle: pickRandom(VALID_HAIR_STYLES, rng),
    hairLength: Math.round(20 + rng() * 75),
    hairColorMode: pickRandom(VALID_HAIR_COLOR_MODES, rng),
    hairColorPrimary: pickRandom(HAIR_COLORS, rng).hex,
    hairColorSecondary: pickRandom(HAIR_COLORS, rng).hex,
    eyeShape: pickRandom(VALID_EYE_SHAPES, rng),
    eyeSize: Math.round(84 + rng() * 34),
    eyeColorLeft: leftEye,
    eyeColorRight: rightEye,
    heterochromia,
    eyebrowStyle: pickRandom(VALID_EYEBROWS, rng),
    eyelashIntensity:
      presentation === 'feminine' ? Math.round(45 + rng() * 48) : Math.round(10 + rng() * 30),
    noseStyle: pickRandom(VALID_NOSES, rng),
    blushIntensity:
      presentation === 'feminine' ? Math.round(25 + rng() * 50) : Math.round(rng() * 22),
    blushColor: pickRandom(BLUSH_COLORS, rng).hex,
    freckles: pickRandom(VALID_FRECKLES, rng),
    facialHair:
      presentation === 'masculine' && rng() < 0.5 ? pickRandom(VALID_FACIAL_HAIR, rng) : 'none',
    outfitStyle: pickRandom(outfitPool, rng),
    outfitColorPrimary: pickRandom(OUTFIT_COLORS, rng).hex,
    outfitColorSecondary: pickRandom(OUTFIT_COLORS, rng).hex,
    legwear:
      adultEnabled && presentation !== 'masculine' && rng() < 0.45
        ? pickRandom(VALID_LEGWEAR, rng)
        : 'none',
    footwear:
      adultEnabled && presentation !== 'masculine'
        ? pickRandom(VALID_FOOTWEAR, rng)
        : pickRandom(['sneakers', 'boots', 'loafers'] as const, rng),
    glasses: rng() < 0.3 ? pickRandom(VALID_GLASSES, rng) : 'none',
    earrings: rng() < 0.45 ? pickRandom(VALID_EARRINGS, rng) : 'none',
    hairAccessory:
      presentation !== 'masculine' && rng() < 0.45
        ? pickRandom(VALID_HAIR_ACCESSORIES, rng)
        : 'none',
    jewelry: rng() < 0.5 ? pickRandom(VALID_JEWELRY, rng) : 'none',
    accessorySize: 100,
    accessoryOffsetY: 0,
    backgroundStyle: pickRandom(VALID_BACKGROUNDS, rng),
    backgroundColorA: pickRandom(OUTFIT_COLORS, rng).hex,
    backgroundColorB: pickRandom(HAIR_COLORS, rng).hex,
  };

  return clampAvatarConfigForAgeGate(base, adultEnabled);
}

// Export / Import Backup JSON
export interface ExportedAvatarEntry {
  name: string;
  assistantName: string;
  personalityTone: PersonalityTone;
  persona: PersonaMode;
  isAdultProfile: boolean;
  config: AvatarAppearanceConfig;
  voice: AvatarVoiceBinding;
}

export interface AvatarExportBundle {
  schema: 'melissa-avatar-backup-v1';
  exportedAt: string;
  avatars: ExportedAvatarEntry[];
}

export function exportAvatarsJson(avatars: SavedAvatar[]): string {
  const bundle: AvatarExportBundle = {
    schema: 'melissa-avatar-backup-v1',
    exportedAt: new Date().toISOString(),
    avatars: avatars.slice(0, 50).map((a) => ({
      name: String(a.name || 'Saved Avatar').slice(0, 60),
      assistantName: String(a.assistantName || 'Melissa').slice(0, 40),
      personalityTone: pickEnum(a.personalityTone, VALID_TONES, 'tsundere_warm'),
      persona: pickEnum(a.persona, VALID_PERSONAS, 'peer'),
      isAdultProfile: Boolean(a.isAdultProfile),
      config: sanitizeAvatarConfig(a.config),
      voice: sanitizeVoiceBinding(a.voice),
    })),
  };
  return JSON.stringify(bundle, null, 2);
}

export function parseImportedAvatarsJson(
  jsonText: string,
  adultEnabled: boolean
): { avatars: ExportedAvatarEntry[]; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { avatars: [], error: 'That file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { avatars: [], error: 'Invalid backup format.' };
  }

  const record = parsed as Record<string, unknown>;
  const rawList = Array.isArray(record.avatars) ? record.avatars : Array.isArray(parsed) ? parsed : [];
  if (rawList.length === 0) {
    return { avatars: [], error: 'No avatars were found in that backup file.' };
  }

  const avatars: ExportedAvatarEntry[] = [];
  for (const item of rawList.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawConfig =
      obj.config && typeof obj.config === 'object'
        ? (obj.config as Partial<AvatarAppearanceConfig>)
        : {};
    const rawVoice =
      obj.voice && typeof obj.voice === 'object'
        ? (obj.voice as Partial<AvatarVoiceBinding>)
        : {};

    const cleanConfig = clampAvatarConfigForAgeGate(
      sanitizeAvatarConfig(rawConfig),
      adultEnabled
    );

    avatars.push({
      name: String(obj.name || 'Imported Avatar').trim().slice(0, 60) || 'Imported Avatar',
      assistantName: String(obj.assistantName || 'Melissa').trim().slice(0, 40) || 'Melissa',
      personalityTone: pickEnum(obj.personalityTone, VALID_TONES, 'tsundere_warm'),
      persona: pickEnum(obj.persona, VALID_PERSONAS, 'peer'),
      isAdultProfile: Boolean(adultEnabled && obj.isAdultProfile),
      config: cleanConfig,
      voice: sanitizeVoiceBinding(rawVoice),
    });
  }

  if (avatars.length === 0) {
    return { avatars: [], error: 'Could not read any valid avatar entries from that file.' };
  }

  return { avatars };
}

/**
 * Shared parametric coordinate system for the 240x320 avatar SVG canvas.
 * Every outfit layer, body silhouette, accessory, legwear, and footwear layer
 * MUST derive coordinates from this single source of truth so sliders never
 * cause clipping, floating seams, or broken proportions at min/max extremes.
 */
export interface AvatarGeometry {
  viewBoxW: 240;
  viewBoxH: 320;
  cx: 120;
  headY: number;
  headRx: number;
  headRy: number;
  chinY: number;
  neckHalfW: number;
  neckTopY: number;
  neckBotY: number;
  shoulderHalfW: number;
  shoulderY: number;
  armW: number;
  armBotY: number;
  chestY: number;
  chestHalfW: number;
  bustDepth: number;
  bustY: number;
  waistY: number;
  waistHalfW: number;
  hipY: number;
  hipHalfW: number;
  crotchY: number;
  legTopHalfW: number;
  kneeY: number;
  ankleY: number;
  footY: number;
  eyeOffsetX: number;
  eyeY: number;
  eyeScale: number;
  browY: number;
  noseY: number;
  mouthY: number;
  hairBackLen: number;
  fitEase: number;
  bodyPath: string;
  torsoFillPath: string;
  leftArmX: number;
  rightArmX: number;
}

export function computeAvatarGeometry(rawConfig: AvatarAppearanceConfig): AvatarGeometry {
  const c = sanitizeAvatarConfig(rawConfig);
  const viewBoxW = 240 as const;
  const viewBoxH = 320 as const;
  const cx = 120 as const;

  const isMasc = c.presentation === 'masculine';
  const isFem = c.presentation === 'feminine';

  // Head dimensions stay balanced regardless of body sliders
  const headY = 74;
  const headRx =
    c.faceShape === 'round'
      ? 36
      : c.faceShape === 'square'
      ? 35
      : c.faceShape === 'sharp'
      ? 32.5
      : 34;
  const headRy = c.faceShape === 'round' ? 37 : c.faceShape === 'heart' ? 39 : 39.5;
  const chinY = headY + headRy;

  const jawFactor = c.jawline / 100; // 0 soft .. 1 sharp
  const neckHalfW = isMasc ? 12 + jawFactor * 3 : isFem ? 9 + jawFactor * 1.5 : 10.5 + jawFactor * 2;
  const neckTopY = chinY - 7;
  const neckBotY = chinY + 18;

  // Shoulders, waist, hips, chest/bust, arms, legs — tightly bounded so everything fits inside [12..228] x [0..318]
  const shNorm = c.shoulderWidth / 100;
  const waNorm = c.waistWidth / 100;
  const hiNorm = c.hipWidth / 100;
  const buNorm = c.bustSize / 100;
  const chNorm = c.chestWidth / 100;
  const armNorm = c.armSize / 100;
  const legNorm = c.legLength / 100;

  const shoulderHalfW = 33 + shNorm * 23 + (isMasc ? 4 : 0); // 33..60
  const shoulderY = neckBotY + 4; // ~135

  const armW = 11 + armNorm * 7.5; // 11..18.5
  const chestY = shoulderY + 26; // ~161
  const chestHalfW = Math.min(shoulderHalfW - 4, 24 + chNorm * 16 + buNorm * 5); // strictly <= shoulder

  const bustDepth = isMasc ? 0 : buNorm * (isFem ? 11.5 : 6.5);
  const bustY = chestY + 2;

  const waistY = chestY + 34 - legNorm * 6; // 189..195
  const waistHalfW = Math.min(chestHalfW - 1, 18 + waNorm * 18); // strictly <= chestHalfW

  const hipY = waistY + 26; // 215..221
  const hipHalfW = Math.max(waistHalfW + 3, 25 + hiNorm * 20); // strictly >= waist + 3

  const crotchY = hipY + 14;
  const legTopHalfW = Math.min(20, hipHalfW * 0.48);

  const footY = 308;
  const kneeY = crotchY + (footY - crotchY) * 0.48;
  const ankleY = footY - 8;
  const armBotY = hipY + 16;

  // Arm centers anchored flush to shoulder edge minus slight overlap so shoulders never detach
  const leftArmX = cx - shoulderHalfW + armW * 0.35;
  const rightArmX = cx + shoulderHalfW - armW * 0.35;

  // Facial anchor points inside head ellipse
  const eyeOffsetX = headRx * 0.41;
  const eyeY = headY + 2;
  const eyeScale = c.eyeSize / 100;
  const browY = eyeY - 12 - (eyeScale - 1) * 4;
  const noseY = eyeY + 13;
  const mouthY = noseY + 13;

  const hairBackLen = 28 + (c.hairLength / 100) * 140; // 28..168 px down from headY
  const fitEase = 5.5 - (c.outfitFit / 100) * 4.5; // 5.5 relaxed .. 1.0 fitted

  const torsoFillPath = [
    `M ${cx - shoulderHalfW + 2} ${shoulderY + 4}`,
    `Q ${cx - shoulderHalfW - 3} ${chestY - 4} ${cx - chestHalfW - bustDepth * 0.12} ${chestY}`,
    `Q ${cx - waistHalfW - 1} ${(chestY + waistY) / 2} ${cx - waistHalfW} ${waistY}`,
    `Q ${cx - hipHalfW} ${(waistY + hipY) / 2 + 2} ${cx - hipHalfW} ${hipY}`,
    `L ${cx - hipHalfW + 4} ${crotchY + 4}`,
    `L ${cx + hipHalfW - 4} ${crotchY + 4}`,
    `L ${cx + hipHalfW} ${hipY}`,
    `Q ${cx + hipHalfW} ${(waistY + hipY) / 2 + 2} ${cx + waistHalfW} ${waistY}`,
    `Q ${cx + waistHalfW + 1} ${(chestY + waistY) / 2} ${cx + chestHalfW + bustDepth * 0.12} ${chestY}`,
    `Q ${cx + shoulderHalfW + 3} ${chestY - 4} ${cx + shoulderHalfW - 2} ${shoulderY + 4}`,
    `Q ${cx + neckHalfW + 8} ${shoulderY - 6} ${cx + neckHalfW} ${neckBotY}`,
    `L ${cx - neckHalfW} ${neckBotY}`,
    `Q ${cx - neckHalfW - 8} ${shoulderY - 6} ${cx - shoulderHalfW + 2} ${shoulderY + 4}`,
    'Z',
  ].join(' ');

  const bodyPath = torsoFillPath;

  return {
    viewBoxW,
    viewBoxH,
    cx,
    headY,
    headRx,
    headRy,
    chinY,
    neckHalfW,
    neckTopY,
    neckBotY,
    shoulderHalfW,
    shoulderY,
    armW,
    armBotY,
    chestY,
    chestHalfW,
    bustDepth,
    bustY,
    waistY,
    waistHalfW,
    hipY,
    hipHalfW,
    crotchY,
    legTopHalfW,
    kneeY,
    ankleY,
    footY,
    eyeOffsetX,
    eyeY,
    eyeScale,
    browY,
    noseY,
    mouthY,
    hairBackLen,
    fitEase,
    bodyPath,
    torsoFillPath,
    leftArmX,
    rightArmX,
  };
}
