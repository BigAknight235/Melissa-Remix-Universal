export type RolloutStage = 'group_beta' | 'public_access';
export type TestingGround = 'laptop' | 'phone';
export type PersonaMode = 'peer' | 'chief_of_staff' | 'technical' | 'companion';
export type VerbosityLevel = 'concise' | 'balanced' | 'detailed';
export type VoiceProfile = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';
export type AvatarPresetId =
  | 'melissa_classic'
  | 'silver_companion'
  | 'sage_engineer'
  | 'cobalt_scholar';
export type MelissaExpression =
  | 'neutral'
  | 'happy'
  | 'teasing'
  | 'caring'
  | 'thinking'
  | 'concerned';
export type PersonalityTone = 'tsundere_warm' | 'balanced_warm';
export type AccentColor = 'blue' | 'violet' | 'rose' | 'emerald' | 'amber' | 'slate';
export type CustomAvatarKind = 'assistant' | 'user';
export type FocusArea = 'general' | 'research' | 'coding' | 'system' | 'writing' | 'scheduling';
export type MemoryCategory = 'preference' | 'workflow' | 'context' | 'troubleshooting' | 'style';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type NoteCategory = 'brainstorm' | 'architecture' | 'decision' | 'standup';
export type OfferCategory =
  | 'task_prep'
  | 'workflow_shortcut'
  | 'research_brief'
  | 'system_check'
  | 'meeting_followup';

export type AvatarPresentation = 'feminine' | 'masculine' | 'neutral';
export type AvatarFaceShape = 'oval' | 'round' | 'heart' | 'sharp' | 'square';
export type AvatarHairStyle =
  | 'layered_default'
  | 'long_waves'
  | 'ponytail'
  | 'twin_tails'
  | 'messy_bun'
  | 'bob'
  | 'long_straight'
  | 'short_crop'
  | 'messy_short'
  | 'undercut';
export type AvatarHairColorMode = 'solid' | 'gradient' | 'two_tone';
export type AvatarEyeShape = 'round' | 'almond' | 'cat' | 'sharp' | 'droopy';
export type AvatarEyebrowStyle = 'soft' | 'arched' | 'straight' | 'bold' | 'short';
export type AvatarNoseStyle = 'small' | 'refined' | 'classic' | 'button';
export type AvatarFrecklesStyle = 'none' | 'light' | 'scattered';
export type AvatarFacialHairStyle = 'none' | 'stubble' | 'short_beard' | 'full_beard' | 'goatee';
export type AvatarOutfitStyle =
  | 'hoodie'
  | 'casual_cute'
  | 'tomboy'
  | 'office'
  | 'fantasy'
  | 'suit'
  | 'athletic'
  | 'fantasy_armor'
  | 'streetwear'
  | 'elegant_dress'
  | 'maid_inspired'
  | 'swimwear_style';
export type AvatarLegwearStyle = 'none' | 'stockings' | 'thigh_highs';
export type AvatarFootwearStyle = 'sneakers' | 'boots' | 'loafers' | 'heels';
export type AvatarGlassesStyle = 'none' | 'round' | 'rectangular' | 'cat_eye' | 'sunglasses';
export type AvatarEarringsStyle = 'none' | 'studs' | 'hoops' | 'drops';
export type AvatarHairAccessoryStyle =
  | 'none'
  | 'ribbon'
  | 'clips'
  | 'headband'
  | 'tiara'
  | 'flower';
export type AvatarJewelryStyle =
  | 'none'
  | 'necklace'
  | 'choker'
  | 'chain'
  | 'watch'
  | 'watch_and_chain';
export type AvatarBackgroundStyle =
  | 'studio_soft'
  | 'sunset_glow'
  | 'midnight_nebula'
  | 'botanical_mist'
  | 'pastel_sky'
  | 'warm_linen'
  | 'cyber_grid'
  | 'solid';
export type AvatarMoodPreset =
  | 'happy'
  | 'tsundere'
  | 'caring'
  | 'playful'
  | 'focused'
  | 'neutral'
  | 'concerned';
export type AvatarVoiceHint = 'feminine' | 'masculine' | 'neutral';
export type AvatarVoiceStylePreset = 'tsundere' | 'caring' | 'playful' | 'calm' | 'confident';

export interface AvatarImageCrop {
  zoom: number;
  offsetX: number;
  offsetY: number;
}

export interface AvatarAppearanceConfig {
  presentation: AvatarPresentation;
  expression: AvatarMoodPreset;
  faceShape: AvatarFaceShape;
  skinTone: string;
  jawline: number;
  shoulderWidth: number;
  waistWidth: number;
  hipWidth: number;
  legLength: number;
  // Adult / 18+ tasteful body & glam sliders (locked when age gate disabled)
  bustSize: number;
  chestWidth: number;
  armSize: number;
  glamLevel: number;
  lipstickIntensity: number;
  lipstickColor: string;
  eyelinerIntensity: number;
  outfitFit: number;
  // Hair
  hairStyle: AvatarHairStyle;
  hairLength: number;
  hairColorMode: AvatarHairColorMode;
  hairColorPrimary: string;
  hairColorSecondary: string;
  // Face details
  eyeShape: AvatarEyeShape;
  eyeSize: number;
  eyeColorLeft: string;
  eyeColorRight: string;
  heterochromia: boolean;
  eyebrowStyle: AvatarEyebrowStyle;
  eyelashIntensity: number;
  noseStyle: AvatarNoseStyle;
  blushIntensity: number;
  blushColor: string;
  freckles: AvatarFrecklesStyle;
  facialHair: AvatarFacialHairStyle;
  // Outfit & Styling
  outfitStyle: AvatarOutfitStyle;
  outfitColorPrimary: string;
  outfitColorSecondary: string;
  legwear: AvatarLegwearStyle;
  footwear: AvatarFootwearStyle;
  // Accessories
  glasses: AvatarGlassesStyle;
  earrings: AvatarEarringsStyle;
  hairAccessory: AvatarHairAccessoryStyle;
  jewelry: AvatarJewelryStyle;
  accessorySize: number;
  accessoryOffsetY: number;
  // Background
  backgroundStyle: AvatarBackgroundStyle;
  backgroundColorA: string;
  backgroundColorB: string;
}

export interface AvatarVoiceBinding {
  voiceHint: AvatarVoiceHint;
  voiceStyle: AvatarVoiceStylePreset;
  baseVoice: VoiceProfile;
  pitch: number;
  rate: number;
  stylePrompt: string;
}

export interface SavedAvatar {
  id: string;
  ownerId: string;
  name: string;
  assistantName: string;
  personalityTone: PersonalityTone;
  persona: PersonaMode;
  isAdultProfile: boolean;
  config: AvatarAppearanceConfig;
  voice: AvatarVoiceBinding;
  createdAt: unknown;
  updatedAt: unknown;
}

export const MAX_LENGTHS = {
  killSwitchReason: 300,
  displayName: 80,
  email: 160,
  assistantName: 40,
  memoryFact: 500,
  threadTitle: 140,
  messageContent: 20000,
  deviceContext: 200,
  systemSummary: 4000,
  scriptContent: 10000,
  taskDescription: 1000,
  noteContent: 12000,
  meetingTranscript: 15000,
  offerRationale: 500,
  offerPrompt: 1200,
  customVoiceName: 60,
  voiceStylePrompt: 300,
  voiceDescription: 160,
  avatarLabel: 60,
  avatarDataUrl: 200000,
  userBio: 500,
  customInstructions: 1000,
  savedAvatarName: 60,
} as const;

export interface SystemConfig {
  killSwitchActive: boolean;
  killSwitchReason: string;
  rolloutStage: RolloutStage;
  allowedTestingGrounds: TestingGround[];
  updatedBy: string;
  updatedAt: unknown;
}

export interface CreatorLock {
  creatorUid: string;
  creatorEmail: string;
  boundAt: unknown;
}

export interface KillSwitchLog {
  id: string;
  action: 'engaged' | 'restored';
  triggeredByUid: string;
  triggeredByEmail: string;
  reason: string;
  triggeredAt: unknown;
}

export interface GroupMember {
  id: string;
  email: string;
  displayName: string;
  role: 'admin' | 'member';
  status: 'active' | 'revoked';
  testingDevice: TestingGround;
  memberUid: string;
  addedBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface GroupTask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedToName: string;
  dueDate: string;
  sourceMeetingId: string;
  createdByUid: string;
  createdByName: string;
  memberUids: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface GroupNote {
  id: string;
  title: string;
  category: NoteCategory;
  content: string;
  pinned: boolean;
  createdByUid: string;
  lastEditedByName: string;
  memberUids: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MeetingActionItem {
  title: string;
  assigneeName: string;
  priority: TaskPriority;
  dueDate: string;
}

export interface GroupMeeting {
  id: string;
  title: string;
  executiveSummary: string;
  rawTranscript: string;
  keyDecisions: string[];
  openQuestions: string[];
  actionItems: MeetingActionItem[];
  tasksSynced: boolean;
  createdByUid: string;
  createdByName: string;
  memberUids: string[];
  createdAt: unknown;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  activeTestingGround: TestingGround;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPreferences {
  ownerId: string;
  assistantName: string;
  persona: PersonaMode;
  verbosity: VerbosityLevel;
  voiceName: VoiceProfile;
  voiceAutoSpeak: boolean;
  webGroundingEnabled: boolean;
  adaptiveLearningEnabled: boolean;
  theme: 'light' | 'dark';
  testingGround: TestingGround;
  avatarId?: AvatarPresetId;
  personalityTone?: PersonalityTone;
  outsideAppEnabled?: boolean;
  checkInTimes?: string[];
  checkInFrequencyMinutes?: number;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  voicePitch?: number;
  voiceRate?: number;
  activeCustomVoiceId?: string;
  activeCustomAvatarId?: string;
  activeSavedAvatarId?: string;
  activeUserAvatarId?: string;
  customAvatarCrop?: AvatarImageCrop;
  adultCustomizationEnabled?: boolean;
  reducedMotion?: boolean;
  largeText?: boolean;
  highContrast?: boolean;
  accentColor?: AccentColor;
  userBio?: string;
  customInstructions?: string;
  updatedAt: unknown;
}

export interface CustomVoice {
  id: string;
  ownerId: string;
  name: string;
  baseVoice: VoiceProfile;
  stylePrompt: string;
  pitch: number;
  rate: number;
  description: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CustomAvatar {
  id: string;
  ownerId: string;
  label: string;
  kind: CustomAvatarKind;
  imageDataUrl: string;
  createdAt: unknown;
}

export interface AdaptiveMemory {
  id: string;
  ownerId: string;
  category: MemoryCategory;
  fact: string;
  source: 'learned' | 'manual';
  confidence: number;
  pinned: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProactiveOffer {
  id: string;
  ownerId: string;
  title: string;
  rationale: string;
  category: OfferCategory;
  confidence: number;
  suggestedPrompt: string;
  status: 'pending' | 'accepted' | 'dismissed';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface DialogueThread {
  id: string;
  ownerId: string;
  title: string;
  focusArea: FocusArea;
  deviceOrigin: string;
  messageCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface GroundedSource {
  title: string;
  uri: string;
}

export interface DialogueMessage {
  id: string;
  ownerId: string;
  threadId: string;
  role: 'user' | 'assistant';
  content: string;
  inputMode: 'text' | 'voice';
  deviceContext: string;
  expression?: MelissaExpression;
  sources?: GroundedSource[];
  createdAt: unknown;
}

export interface SyncedDevice {
  id: string;
  ownerId: string;
  deviceName: string;
  platformType: 'laptop' | 'phone' | 'tablet';
  osVersion: string;
  browserInfo: string;
  timezone: string;
  testingGround: boolean;
  lastSyncedAt: unknown;
}

export interface SystemPlan {
  id: string;
  ownerId: string;
  title: string;
  kind: 'file_organization' | 'troubleshooting';
  targetOs: string;
  summary: string;
  scriptContent: string;
  createdAt: unknown;
}

export interface DetectedEnvironment {
  deviceId: string;
  deviceName: string;
  platformType: 'laptop' | 'phone' | 'tablet';
  osVersion: string;
  browserInfo: string;
  timezone: string;
  localTime: string;
  viewportWidth: number;
}
