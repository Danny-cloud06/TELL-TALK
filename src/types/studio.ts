export type NavTab =
  | 'studio'
  | 'projects'
  | 'scripts'
  | 'voice-lab'
  | 'audio-lab'
  | 'voices'
  | 'library'
  | 'settings'
  | 'help';

export const PROJECT_CATEGORIES = [
  'YouTube Narration',
  'Podcast',
  'Audiobook',
  'Social Media',
  'Advertisements',
  'Storytelling',
  'Education',
  'General Voiceover',
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export type SpeechModelId = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

export interface VoiceProfile {
  id: string;
  name: string;
  character: string;
  tone: string;
  bestFor: string;
  previewLine: string;
}

export type CustomVoiceType = 'prompted' | 'replicated';
export type CustomVoiceStatus = 'active' | 'expired' | 'deleted' | 'restricted';

export interface CustomVoiceProfile {
  id: string;
  displayName: string;
  voiceType: CustomVoiceType;
  description: string;
  provider: string;
  providerVoiceId: string;
  modelId: string;
  createdAt: number;
  lastUsedAt?: number;
  expireTime?: string;
  status: CustomVoiceStatus;
  gender?: string;
  accent?: string;
  persona?: string;
  pitch?: 'low' | 'medium' | 'high';
  baseVoice?: string;
  previewBlob?: Blob;
  previewDurationSec?: number;
}

export interface AudioValidationReport {
  valid: boolean;
  originalFormat: string;
  convertedFormat: string;
  sampleRateHz: number;
  channels: number;
  bitsPerSample: number;
  durationSec: number;
  byteSize: number;
  peakLevel: number;
  rmsLevel: number;
  clippingRatio: number;
  warnings: string[];
  errors: string[];
}

export interface SpeechModelInfo {
  id: SpeechModelId;
  label: string;
  description: string;
  supportsVoiceDesign: boolean;
}

export type ChunkStatus = 'pending' | 'generating' | 'completed' | 'failed';

export interface ScriptChunkState {
  index: number;
  text: string;
  status: ChunkStatus;
  error?: string;
  audioBase64?: string;
  mimeType?: string;
  durationSec?: number;
}

export type GenerationStage =
  | 'idle'
  | 'preparing'
  | 'synthesizing'
  | 'decoding'
  | 'completed'
  | 'partial'
  | 'cancelled'
  | 'error';

export type ProjectGenerationStatus =
  | 'draft'
  | 'partial'
  | 'completed'
  | 'failed';

export type ProjectLifecycleStatus = 'active' | 'archived';

export interface ProjectRecord {
  id: string;
  title: string;
  description?: string;
  category?: ProjectCategory;
  notes?: string;
  status?: ProjectLifecycleStatus;
  isFavorite?: boolean;
  scriptId?: string;
  script: string;
  voiceId: string;
  voiceDirection: string;
  modelId: SpeechModelId;
  createdAt: number;
  updatedAt: number;
  generationStatus: ProjectGenerationStatus;
  chunks: ScriptChunkState[];
  audioAssetId?: string;
  audioAssetIds?: string[];
}

export interface ScriptRecord {
  id: string;
  title: string;
  content: string;
  category: string;
  projectId?: string;
  isFavorite: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AudioAssetRecord {
  id: string;
  projectId: string;
  title: string;
  voiceId: string;
  voiceName?: string;
  voiceDirection?: string;
  scriptId?: string;
  scriptSnapshot?: string;
  modelId: SpeechModelId;
  durationSec: number;
  format: 'WAV';
  mimeType: string;
  sampleRateHz: number;
  byteSize: number;
  blob: Blob;
  peaks: number[];
  isFavorite?: boolean;
  generationStatus?: 'completed' | 'partial';
  createdAt: number;
}

export interface StudioSettings {
  id: 'preferences';
  onboardingCompleted: boolean;
  lowDataMode: boolean;
  reducedMotion: boolean;
  preferredModel: SpeechModelId;
  defaultVoiceId: string;
  creatorName: string;
  favoriteVoiceIds?: string[];
}

// M3 Audio Enhancement & Voice Processing Types
export type EnhancementStageKey =
  | 'noiseReduction'
  | 'silenceRemoval'
  | 'eq'
  | 'deEsser'
  | 'compression'
  | 'loudness'
  | 'all';

export type ExportFormatOption =
  | 'wav-24k'
  | 'wav-48k'
  | 'mp3-128'
  | 'mp3-192'
  | 'mp3-320'
  | 'm4a-192';

export interface AudioEnhancementConfig {
  noiseReduction: {
    enabled: boolean;
    strength: number;
    removeHum: boolean;
  };
  silenceRemoval: {
    enabled: boolean;
    thresholdDb: number;
    minDurationSec: number;
    retainPaddingSec: number;
  };
  eq: {
    enabled: boolean;
    presetId: string;
    lowDb: number;
    lowMidDb: number;
    midDb: number;
    highMidDb: number;
    highDb: number;
  };
  deEsser: {
    enabled: boolean;
    intensity: number;
  };
  compression: {
    enabled: boolean;
    mode: 'simple' | 'advanced';
    simpleAmount: number;
    thresholdDb: number;
    ratio: number;
    attackMs: number;
    releaseMs: number;
    makeupDb: number;
  };
  loudness: {
    enabled: boolean;
    presetId: string;
    targetLufs: number;
    truePeakDb: number;
  };
}

export interface AudioAnalysisMetrics {
  formatLabel: string;
  codec: string;
  sampleRateHz: number;
  channels: number;
  durationSec: number;
  byteSize: number;
  peakLevel: number;
  rmsLevel: number;
  clippingRatio: number;
  integratedLufs: number | null;
  truePeakDbTp: number | null;
  loudnessRangeLu: number | null;
}

export interface EnhancedAudioRecord {
  id: string;
  title: string;
  sourceLabel: string;
  sourceAssetId?: string;
  sourceProjectId?: string;
  durationSec: number;
  originalDurationSec: number;
  format: 'WAV';
  sampleRateHz: number;
  channels: number;
  byteSize: number;
  blob: Blob;
  peaks: number[];
  appliedStages: string[];
  configSnapshot: AudioEnhancementConfig;
  beforeMetrics: AudioAnalysisMetrics;
  afterMetrics: AudioAnalysisMetrics;
  isFavorite?: boolean;
  createdAt: number;
}

export interface ExportRecord {
  id: string;
  fileName: string;
  title: string;
  format: 'WAV' | 'MP3' | 'M4A';
  formatOption: ExportFormatOption | 'wav-original';
  formatLabel: string;
  mimeType: string;
  byteSize: number;
  durationSec: number;
  projectId?: string;
  sourceAssetId?: string;
  enhancedAssetId?: string;
  isEnhanced: boolean;
  isFavorite?: boolean;
  /** Stored only for compact compressed encodes (MP3/M4A) so multi-MB WAV blobs are never duplicated */
  blob?: Blob;
  createdAt: number;
}

export interface VoiceDirectionPreset {
  id: string;
  label: string;
  instruction: string;
}

export const REQUIRED_ENGLISH_CONSENT_STATEMENT =
  'I am the owner of this voice and have consented to the creation of a synthetic model of my voice through the use of Google Cloud.';

export const VOCAL_CHARACTER_OPTIONS = [
  { id: 'male', label: 'Masculine', description: 'Masculine vocal timbre and resonance' },
  { id: 'female', label: 'Feminine', description: 'Feminine vocal timbre and resonance' },
  { id: 'neutral', label: 'Androgynous', description: 'Balanced gender-neutral register' },
  { id: 'character', label: 'Character voice', description: 'Expressive stylized persona voice' },
] as const;

export const VOCAL_TEXTURE_OPTIONS = [
  'Warm',
  'Smooth',
  'Deep',
  'Bright',
  'Rich',
  'Airy',
  'Crisp',
  'Soft',
  'Raspy',
] as const;

export const ACCENT_OPTIONS = [
  { id: 'Nigerian English', label: 'Nigerian English', languageCode: 'en-NG' },
  { id: 'British English', label: 'British English', languageCode: 'en-GB' },
  { id: 'American English', label: 'American English', languageCode: 'en-US' },
  { id: 'Australian English', label: 'Australian English', languageCode: 'en-AU' },
  { id: 'Indian English', label: 'Indian English', languageCode: 'en-IN' },
  { id: 'Other', label: 'Other / Custom (describe in prompt)', languageCode: 'en-US' },
] as const;

export const VOICE_DESIGN_EXAMPLES = [
  {
    name: 'Lagos Creator Host',
    character: 'male',
    textures: ['Warm', 'Rich', 'Crisp'],
    accent: 'Nigerian English',
    pitch: 'medium' as const,
    prompt:
      'Create a warm, youthful masculine voice with a rich mid-range tone, natural Nigerian English pronunciation, relaxed conversational delivery and a confident personality. The voice should sound engaging rather than robotic.',
  },
  {
    name: 'Midnight Documentary',
    character: 'female',
    textures: ['Warm', 'Deep', 'Smooth'],
    accent: 'British English',
    pitch: 'low' as const,
    prompt:
      'Create a sophisticated female documentary narrator with a warm, slightly deep voice, excellent articulation and a calm storytelling personality.',
  },
];

export const VOICE_DIRECTION_PRESETS: VoiceDirectionPreset[] = [
  {
    id: 'natural-conversation',
    label: 'Natural conversation',
    instruction: 'Speak naturally with a warm, confident, conversational tone and unhurried pacing.',
  },
  {
    id: 'storytelling',
    label: 'Storytelling',
    instruction: 'Deliver like an engaging storyteller with vivid inflection, gentle pauses, and emotional warmth.',
  },
  {
    id: 'energetic-commentary',
    label: 'Energetic commentary',
    instruction: 'Speak with crisp, upbeat energy like a modern creator recording high-retention commentary.',
  },
  {
    id: 'documentary-narration',
    label: 'Documentary narration',
    instruction: 'Use an authoritative, grounded documentary voice with deliberate phrasing and clear articulation.',
  },
  {
    id: 'professional-explanation',
    label: 'Professional explanation',
    instruction: 'Present clearly and articulately with balanced authority, ideal for walkthroughs and briefings.',
  },
  {
    id: 'calm-narration',
    label: 'Calm narration',
    instruction: 'Speak softly and steadily with relaxed breathing and soothing, unhurried cadence.',
  },
  {
    id: 'dramatic-storytelling',
    label: 'Dramatic storytelling',
    instruction: 'Build tension with expressive contrast, intentional silences, and rich vocal resonance.',
  },
];

export const DEFAULT_VOICES: VoiceProfile[] = [
  {
    id: 'Kore',
    name: 'Kore',
    character: 'Firm & Clear',
    tone: 'Warm mezzo-alto with poised articulation',
    bestFor: 'Documentaries, explainers, editorial essays',
    previewLine: 'Welcome to Tell Talk. Every script carries its own cadence when the right voice brings it to life.',
  },
  {
    id: 'Puck',
    name: 'Puck',
    character: 'Upbeat & Conversational',
    tone: 'Bright, agile mid-register with natural energy',
    bestFor: 'YouTube commentary, creator intros, upbeat briefs',
    previewLine: 'Hey, welcome back to the studio. Let us turn this draft into something people actually want to hear.',
  },
  {
    id: 'Charon',
    name: 'Charon',
    character: 'Informative & Grounded',
    tone: 'Deep, steady baritone with broadcast weight',
    bestFor: 'Investigative narration, trailers, formal briefings',
    previewLine: 'In the quiet hours before broadcast, every single word is weighed for clarity, rhythm, and presence.',
  },
  {
    id: 'Fenrir',
    name: 'Fenrir',
    character: 'Excitable & Dynamic',
    tone: 'Punchy, expressive tenor with strong momentum',
    bestFor: 'Sports recaps, product launches, dramatic hooks',
    previewLine: 'Three, two, one—we are live. Listen closely as the story shifts into high gear.',
  },
  {
    id: 'Zephyr',
    name: 'Zephyr',
    character: 'Bright & Smooth',
    tone: 'Airy, modern neutral with effortless pacing',
    bestFor: 'Tutorials, calm walkthroughs, lifestyle audio',
    previewLine: 'Take a breath and settle in. Good narration feels less like reading and more like a real conversation.',
  },
  {
    id: 'Aoede',
    name: 'Aoede',
    character: 'Breezy & Melodic',
    tone: 'Lyrical, inviting alto with gentle warmth',
    bestFor: 'Fiction storytelling, audiobooks, cultural features',
    previewLine: 'By late afternoon, the city lights began to shimmer across the avenue, quiet and unhurried.',
  },
  {
    id: 'Leda',
    name: 'Leda',
    character: 'Youthful & Crisp',
    tone: 'Focused, articulate voice with contemporary clarity',
    bestFor: 'Short-form narration, social reels, educational clips',
    previewLine: 'Here are three ideas that will change how you write scripts for voice from this day forward.',
  },
  {
    id: 'Orus',
    name: 'Orus',
    character: 'Resonant & Measured',
    tone: 'Rich, composed timbre with deliberate pauses',
    bestFor: 'Biographies, meditative scripts, executive summaries',
    previewLine: 'Great ideas deserve patience. Give every sentence space to land with intention.',
  },
];

export const DEFAULT_MODELS: SpeechModelInfo[] = [
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash Lite TTS',
    description: 'Low-latency, cost-efficient engine for crisp narration and long scripts.',
    supportsVoiceDesign: false,
  },
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS',
    description: 'Expressive studio engine with nuanced delivery and custom voice support.',
    supportsVoiceDesign: true,
  },
];

export interface VoiceEqPreset {
  id: string;
  label: string;
  description: string;
  lowDb: number;
  lowMidDb: number;
  midDb: number;
  highMidDb: number;
  highDb: number;
}

export const VOICE_EQ_PRESETS: VoiceEqPreset[] = [
  {
    id: 'natural',
    label: 'Natural Voice',
    description: 'Transparent flat response preserving original vocal tone',
    lowDb: 0,
    lowMidDb: 0,
    midDb: 0,
    highMidDb: 0,
    highDb: 0,
  },
  {
    id: 'warm',
    label: 'Warm Voice',
    description: 'Gentle low resonance with smoothed upper brightness',
    lowDb: 3.0,
    lowMidDb: 2.0,
    midDb: -0.5,
    highMidDb: -1.0,
    highDb: -1.5,
  },
  {
    id: 'deep',
    label: 'Deep Voice',
    description: 'Rich chest weight and authoritative low-end presence',
    lowDb: 4.5,
    lowMidDb: 1.5,
    midDb: -1.0,
    highMidDb: 0.5,
    highDb: -1.0,
  },
  {
    id: 'bright',
    label: 'Bright Voice',
    description: 'Crisp vocal clarity and lifted air articulation',
    lowDb: -1.5,
    lowMidDb: -1.0,
    midDb: 1.5,
    highMidDb: 3.5,
    highDb: 4.0,
  },
  {
    id: 'radio',
    label: 'Radio Voice',
    description: 'Punchy broadcast presence with reduced room boxiness',
    lowDb: 2.5,
    lowMidDb: -2.5,
    midDb: 2.0,
    highMidDb: 3.5,
    highDb: 1.0,
  },
  {
    id: 'podcast',
    label: 'Podcast Voice',
    description: 'Balanced studio clarity tailored for long listening',
    lowDb: 2.0,
    lowMidDb: -1.5,
    midDb: 1.0,
    highMidDb: 2.5,
    highDb: 1.5,
  },
  {
    id: 'narration',
    label: 'Narration Voice',
    description: 'Composed editorial intelligibility for audiobooks and essays',
    lowDb: 1.5,
    lowMidDb: -1.0,
    midDb: 1.5,
    highMidDb: 2.0,
    highDb: 0.5,
  },
];

export const LOUDNESS_PRESETS = [
  {
    id: 'narration',
    label: 'General Narration',
    targetLufs: -18,
    truePeakDb: -1.5,
    note: 'Dynamic, natural storytelling level (-18 LUFS)',
  },
  {
    id: 'podcast',
    label: 'Podcast Speech',
    targetLufs: -16,
    truePeakDb: -1.5,
    note: 'AES/Apple spoken-word standard (-16 LUFS)',
  },
  {
    id: 'youtube',
    label: 'YouTube Voiceovers',
    targetLufs: -14,
    truePeakDb: -1.0,
    note: 'Modern streaming loudness (-14 LUFS)',
  },
  {
    id: 'social',
    label: 'Social Media Videos',
    targetLufs: -13,
    truePeakDb: -1.0,
    note: 'Punchy level for phone speakers (-13 LUFS)',
  },
] as const;

export const DEFAULT_ENHANCEMENT_CONFIG: AudioEnhancementConfig = {
  noiseReduction: {
    enabled: true,
    strength: 35,
    removeHum: true,
  },
  silenceRemoval: {
    enabled: false,
    thresholdDb: -40,
    minDurationSec: 0.75,
    retainPaddingSec: 0.22,
  },
  eq: {
    enabled: true,
    presetId: 'natural',
    lowDb: 0,
    lowMidDb: 0,
    midDb: 0,
    highMidDb: 0,
    highDb: 0,
  },
  deEsser: {
    enabled: false,
    intensity: 40,
  },
  compression: {
    enabled: true,
    mode: 'simple',
    simpleAmount: 30,
    thresholdDb: -18,
    ratio: 3.0,
    attackMs: 15,
    releaseMs: 160,
    makeupDb: 2.0,
  },
  loudness: {
    enabled: true,
    presetId: 'narration',
    targetLufs: -18,
    truePeakDb: -1.5,
  },
};
