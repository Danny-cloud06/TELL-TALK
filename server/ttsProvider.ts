import { GoogleGenAI } from '@google/genai';

export interface VoiceDefinition {
  id: string;
  name: string;
  character: string;
  tone: string;
  bestFor: string;
  previewLine: string;
}

export interface SpeechModelDefinition {
  id: string;
  label: string;
  description: string;
  supportsVoiceDesign: boolean;
}

export interface SynthesizeRequest {
  text: string;
  voiceId: string;
  direction?: string;
  modelId?: string;
}

export interface SynthesizeResult {
  audioBase64: string;
  mimeType: string;
  voiceId: string;
  modelId: string;
  sampleRateHz: number;
}

export interface SpeechProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  getModels(): SpeechModelDefinition[];
  getVoices(): VoiceDefinition[];
  synthesize(request: SynthesizeRequest): Promise<SynthesizeResult>;
}

export const SUPPORTED_MODELS: SpeechModelDefinition[] = [
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash Lite TTS',
    description: 'Low-latency, cost-efficient engine for crisp narration and long scripts.',
    supportsVoiceDesign: false,
  },
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS',
    description: 'Expressive studio engine with nuanced delivery and style control.',
    supportsVoiceDesign: true,
  },
];

export const SUPPORTED_VOICES: VoiceDefinition[] = [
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

export class SpeechProviderError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'SpeechProviderError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class GeminiSpeechProvider implements SpeechProvider {
  readonly id = 'google-gemini-tts';
  readonly name = 'Google Gemini Speech Engine';

  private getApiKey(): string {
    return (process.env.GEMINI_API_KEY || '').trim();
  }

  isConfigured(): boolean {
    return this.getApiKey().length > 0;
  }

  getModels(): SpeechModelDefinition[] {
    return SUPPORTED_MODELS;
  }

  getVoices(): VoiceDefinition[] {
    return SUPPORTED_VOICES;
  }

  async synthesize(request: SynthesizeRequest): Promise<SynthesizeResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new SpeechProviderError(
        'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to synthesize speech.',
        503,
        'API_KEY_MISSING'
      );
    }

    const validModel = SUPPORTED_MODELS.find((m) => m.id === request.modelId) ?? SUPPORTED_MODELS[0];
    const presetVoice = SUPPORTED_VOICES.find((v) => v.id === request.voiceId);
    const normalizedCustomId = request.voiceId.replace(/^voices\//, '');
    const isCustomVoice =
      !presetVoice && /^(voice|voicekey)_[A-Za-z0-9_-]{4,160}$/.test(normalizedCustomId);

    if (!presetVoice && !isCustomVoice) {
      throw new SpeechProviderError(`Unsupported or invalid speaker voice ID: ${request.voiceId}`, 400, 'INVALID_VOICE');
    }

    const cleanText = request.text.trim();
    if (!cleanText) {
      throw new SpeechProviderError('Text input cannot be empty.', 400, 'EMPTY_TEXT');
    }

    const direction = (request.direction || '').trim();

    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const userPart: { text: string; speechMetadata?: { style?: string } } = {
      text: cleanText,
    };
    if (direction) {
      userPart.speechMetadata = { style: direction };
    }

    const voiceConfigPayload = presetVoice
      ? {
          prebuiltVoiceConfig: {
            voiceName: presetVoice.id,
          },
        }
      : {
          voice: normalizedCustomId,
        };

    const callGenerate = () =>
      ai.models.generateContent({
        model: validModel.id,
        contents: [
          {
            role: 'user',
            parts: [userPart],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: voiceConfigPayload,
          },
        },
      });

    try {
      let response;
      try {
        response = await callGenerate();
      } catch (firstErr: unknown) {
        const msg = (firstErr instanceof Error ? firstErr.message : String(firstErr)).toLowerCase();
        const isTransient =
          msg.includes('503') ||
          msg.includes('502') ||
          msg.includes('504') ||
          msg.includes('unavailable') ||
          msg.includes('fetch failed') ||
          msg.includes('econnreset') ||
          msg.includes('etimedout');
        if (!isTransient) throw firstErr;
        await new Promise((r) => setTimeout(r, 450));
        response = await callGenerate();
      }

      const inlineData = response.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!inlineData?.data) {
        throw new SpeechProviderError(
          'Google speech engine returned an empty audio payload. Please retry this chunk.',
          502,
          'EMPTY_AUDIO_RESPONSE'
        );
      }

      return {
        audioBase64: inlineData.data,
        mimeType: inlineData.mimeType || 'audio/wav',
        voiceId: presetVoice ? presetVoice.id : normalizedCustomId,
        modelId: validModel.id,
        sampleRateHz: 24000,
      };
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        throw err;
      }

      const rawMessage = err instanceof Error ? err.message : String(err);
      const lower = rawMessage.toLowerCase();

      if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
        throw new SpeechProviderError(
          'Server Gemini API key was rejected or lacks access to this voice. Check Settings > Secrets.',
          403,
          'API_KEY_INVALID'
        );
      }
      if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
        throw new SpeechProviderError(
          'Rate limit or quota reached on the Gemini speech service. Wait briefly and retry this chunk.',
          429,
          'RATE_LIMITED'
        );
      }
      if (isCustomVoice && (lower.includes('not_found') || lower.includes('404') || lower.includes('expired') || lower.includes('voice'))) {
        throw new SpeechProviderError(
          `Custom voice "${normalizedCustomId}" could not be resolved by Google Voices API (it may have expired or been deleted).`,
          404,
          'CUSTOM_VOICE_UNAVAILABLE'
        );
      }
      if (lower.includes('not_found') || lower.includes('404')) {
        throw new SpeechProviderError(
          `Speech model "${validModel.id}" was not available for this key. Switch engine in Settings or verify model access.`,
          404,
          'MODEL_UNAVAILABLE'
        );
      }

      throw new SpeechProviderError(
        `Speech synthesis failed: ${rawMessage.slice(0, 220)}`,
        502,
        'SYNTHESIS_FAILED'
      );
    }
  }
}

export const speechProvider: SpeechProvider = new GeminiSpeechProvider();
