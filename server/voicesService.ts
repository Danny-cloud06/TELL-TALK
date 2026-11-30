import { GoogleGenAI } from '@google/genai';
import { validateAndConvertAudio, type AudioValidationReport } from './audioProcessor.ts';
import { speechProvider, SpeechProviderError } from './ttsProvider.ts';

export const REQUIRED_ENGLISH_CONSENT_STATEMENT =
  'I am the owner of this voice and have consented to the creation of a synthetic model of my voice through the use of Google Cloud.';

export interface DesignVoiceInput {
  displayName: string;
  prompt: string;
  description?: string;
  gender?: string;
  accent?: string;
  persona?: string;
  pitch?: 'low' | 'medium' | 'high';
  baseVoice?: string;
  languageCode?: string;
  previewText?: string;
}

export interface ReplicateVoiceInput {
  displayName: string;
  description?: string;
  languageCode?: string;
  authorizationConfirmed: boolean;
  sourceAudioBase64: string;
  sourceMimeType?: string;
  sourceFileName?: string;
  consentAudioBase64: string;
  consentMimeType?: string;
  consentFileName?: string;
}

export interface CreatedCustomVoiceResult {
  providerVoiceId: string;
  displayName: string;
  voiceType: 'prompted' | 'replicated';
  description: string;
  provider: string;
  modelId: string;
  expireTime?: string;
  gender?: string;
  accent?: string;
  persona?: string;
  pitch?: string;
  sampleAudioBase64?: string;
  sampleMimeType?: string;
  sourceReport?: AudioValidationReport;
  consentReport?: AudioValidationReport;
}

export interface ProviderVoiceSummary {
  id: string;
  displayName: string;
  type: string;
  description?: string;
  accent?: string;
  gender?: string;
  persona?: string;
  pitch?: string;
  model?: string;
  expireTime?: string;
}

function createVoicesClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new SpeechProviderError(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      503,
      'API_KEY_MISSING'
    );
  }

  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGoogleErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const jsonStart = raw.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        return parsed.error.message;
      }
    } catch {
      // fall through
    }
  }
  return raw;
}

function classifyVoicesApiError(err: unknown, context: string): SpeechProviderError {
  if (err instanceof SpeechProviderError) return err;
  const cleanMsg = extractGoogleErrorMessage(err);
  const lower = cleanMsg.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('401') || lower.includes('unauthenticated')) {
    return new SpeechProviderError(
      'Server API credentials were rejected. Verify GEMINI_API_KEY in Settings > Secrets.',
      403,
      'API_KEY_INVALID'
    );
  }
  if (
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('not enabled') ||
    lower.includes('allowlist') ||
    lower.includes('access') ||
    lower.includes('precondition') ||
    lower.includes('not allowed') ||
    lower.includes('restricted')
  ) {
    return new SpeechProviderError(
      `${context} is restricted for the current API key/project: ${cleanMsg}`,
      403,
      'ACCESS_RESTRICTED'
    );
  }
  if (lower.includes('consent')) {
    return new SpeechProviderError(
      `Speaker consent verification failed: ${cleanMsg}`,
      400,
      'CONSENT_VERIFICATION_FAILED'
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new SpeechProviderError(
      `Voice creation quota or rate limit reached: ${cleanMsg}`,
      429,
      'RATE_LIMITED'
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new SpeechProviderError(
      `Voice resource or endpoint unavailable: ${cleanMsg}`,
      404,
      'VOICE_NOT_FOUND'
    );
  }
  if (lower.includes('invalid_argument') || lower.includes('400')) {
    return new SpeechProviderError(
      `Invalid voice request: ${cleanMsg}`,
      400,
      'INVALID_ARGUMENT'
    );
  }

  return new SpeechProviderError(`${context} failed: ${cleanMsg}`, 502, 'VOICES_API_ERROR');
}

function normalizeSafeLanguageCode(raw?: string): string {
  const clean = (raw || 'en-US').trim();
  if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(clean)) {
    throw new SpeechProviderError('Invalid BCP-47 language code format.', 400, 'INVALID_LANGUAGE');
  }
  return clean;
}

export async function designCustomVoice(input: DesignVoiceInput): Promise<CreatedCustomVoiceResult> {
  const prompt = input.prompt.trim();
  const displayName = input.displayName.trim();
  if (!displayName || displayName.length > 80) {
    throw new SpeechProviderError(
      'Display name is required and must be 80 characters or fewer.',
      400,
      'INVALID_NAME'
    );
  }
  if (!prompt || prompt.length < 10 || prompt.length > 1500) {
    throw new SpeechProviderError(
      'Please provide a descriptive voice prompt (10–1500 characters).',
      400,
      'INVALID_PROMPT'
    );
  }
  const languageCode = normalizeSafeLanguageCode(input.languageCode);

  if (input.baseVoice) {
    const cleanBase = input.baseVoice.trim();
    const isPreset = speechProvider.getVoices().some((v) => v.id === cleanBase);
    const isCustom = /^(voice|voicekey)_[A-Za-z0-9_-]{4,160}$/.test(cleanBase);
    if (!isPreset && !isCustom) {
      throw new SpeechProviderError('Invalid baseVoice identifier.', 400, 'INVALID_BASE_VOICE');
    }
  }

  const ai = createVoicesClient();

  try {
    const created = await ai.voices.create({
      api_version: 'v1beta',
      store: true,
      voice: {
        type: 'prompted',
        display_name: displayName,
        description: (input.description || prompt).slice(0, 400),
        gender: input.gender || undefined,
        accent: input.accent || undefined,
        persona: input.persona || undefined,
        pitch: input.pitch || undefined,
        language_code: languageCode,
        model: 'gemini-3.8-flash-tts',
        prompted: {
          input: prompt,
          base_voice: input.baseVoice?.trim() || undefined,
        },
      },
    });

    if (!created?.id) {
      throw new SpeechProviderError(
        'Google Voices API did not return a valid stored voice identifier.',
        502,
        'MISSING_VOICE_ID'
      );
    }

    let sampleAudioBase64 = created.sample_audio?.data;
    let sampleMimeType = created.sample_audio?.mime_type || 'audio/wav';

    if (!sampleAudioBase64) {
      const sampleLine =
        input.previewText?.trim().slice(0, 240) ||
        `Hello, this is ${displayName}, a custom designed voice inside Tell Talk.`;
      const preview = await speechProvider.synthesize({
        text: sampleLine,
        voiceId: created.id,
        modelId: 'gemini-3.8-flash-tts',
      });
      sampleAudioBase64 = preview.audioBase64;
      sampleMimeType = preview.mimeType;
    }

    return {
      providerVoiceId: created.id,
      displayName: created.display_name || displayName,
      voiceType: 'prompted',
      description: created.description || prompt,
      provider: 'google-gemini-voices',
      modelId: created.model || 'gemini-3.8-flash-tts',
      expireTime: created.expire_time,
      gender: created.gender,
      accent: created.accent,
      persona: created.persona,
      pitch: created.pitch,
      sampleAudioBase64,
      sampleMimeType,
    };
  } catch (err: unknown) {
    throw classifyVoicesApiError(err, 'Custom voice design');
  }
}

export async function replicatePersonalVoice(
  input: ReplicateVoiceInput
): Promise<CreatedCustomVoiceResult> {
  if (!input.authorizationConfirmed) {
    throw new SpeechProviderError(
      'Explicit speaker ownership or authorization confirmation is required before replicating a voice.',
      400,
      'AUTHORIZATION_REQUIRED'
    );
  }

  const displayName = input.displayName.trim();
  if (!displayName || displayName.length > 80) {
    throw new SpeechProviderError(
      'Display name is required and must be 80 characters or fewer.',
      400,
      'INVALID_NAME'
    );
  }
  const languageCode = normalizeSafeLanguageCode(input.languageCode);

  if (!input.sourceAudioBase64 || !input.consentAudioBase64) {
    throw new SpeechProviderError(
      'Both a reference voice recording and a separate spoken consent recording are required.',
      400,
      'MISSING_AUDIO'
    );
  }

  // Convert and validate both recordings server-side into 24 kHz mono 16-bit LE WAV
  const [sourceProcessed, consentProcessed] = await Promise.all([
    validateAndConvertAudio({
      audioBase64: input.sourceAudioBase64,
      mimeType: input.sourceMimeType,
      fileName: input.sourceFileName,
      role: 'source',
    }),
    validateAndConvertAudio({
      audioBase64: input.consentAudioBase64,
      mimeType: input.consentMimeType,
      fileName: input.consentFileName,
      role: 'consent',
    }),
  ]);

  if (!sourceProcessed.report.valid) {
    throw new SpeechProviderError(
      sourceProcessed.report.errors[0] || 'Source voice recording failed quality validation.',
      400,
      'INVALID_SOURCE_AUDIO'
    );
  }
  if (!consentProcessed.report.valid) {
    throw new SpeechProviderError(
      consentProcessed.report.errors[0] || 'Consent audio recording failed quality validation.',
      400,
      'INVALID_CONSENT_AUDIO'
    );
  }

  const ai = createVoicesClient();

  try {
    const created = await ai.voices.create({
      api_version: 'v1beta',
      store: true,
      voice: {
        type: 'replicated',
        display_name: displayName,
        description:
          input.description?.trim().slice(0, 400) ||
          `Authorized replicated voice profile for ${displayName}`,
        language_code: languageCode,
        replicated: {
          source_audio: {
            data: sourceProcessed.wavBase64,
            mime_type: 'audio/wav',
          },
          consent_audio: {
            data: consentProcessed.wavBase64,
            mime_type: 'audio/wav',
          },
        },
      },
    });

    if (!created?.id) {
      throw new SpeechProviderError(
        'Google Voices API did not return a replicated voice identifier.',
        502,
        'MISSING_VOICE_ID'
      );
    }

    let sampleAudioBase64 = created.sample_audio?.data;
    let sampleMimeType = created.sample_audio?.mime_type || 'audio/wav';

    if (!sampleAudioBase64) {
      const preview = await speechProvider.synthesize({
        text: `Hello, this is ${displayName}, created with Tell Talk Voice Intelligence.`,
        voiceId: created.id,
        modelId: 'gemini-3.8-flash-tts',
      });
      sampleAudioBase64 = preview.audioBase64;
      sampleMimeType = preview.mimeType;
    }

    return {
      providerVoiceId: created.id,
      displayName: created.display_name || displayName,
      voiceType: 'replicated',
      description:
        created.description ||
        input.description?.trim() ||
        `Authorized replicated voice profile for ${displayName}`,
      provider: 'google-gemini-voices',
      modelId: created.model || 'gemini-3.8-flash-tts',
      expireTime: created.expire_time,
      sampleAudioBase64,
      sampleMimeType,
      sourceReport: sourceProcessed.report,
      consentReport: consentProcessed.report,
    };
  } catch (err: unknown) {
    throw classifyVoicesApiError(err, 'Authorized voice replication');
  }
}

export async function listProviderCustomVoices(): Promise<ProviderVoiceSummary[]> {
  const ai = createVoicesClient();
  try {
    const res = await ai.voices.list({ api_version: 'v1beta', page_size: 50 });
    const list = res.voices || [];
    return list
      .filter((v) => v.type !== 'prebuilt' && v.id)
      .map((v) => ({
        id: v.id || '',
        displayName: v.display_name || v.id || 'Custom Voice',
        type: String(v.type || 'custom'),
        description: v.description,
        accent: v.accent,
        gender: v.gender,
        persona: v.persona,
        pitch: v.pitch,
        model: v.model,
        expireTime: v.expire_time,
      }));
  } catch (err: unknown) {
    throw classifyVoicesApiError(err, 'Listing stored custom voices');
  }
}

export async function getProviderVoiceStatus(voiceId: string): Promise<ProviderVoiceSummary> {
  const ai = createVoicesClient();
  try {
    const v = await ai.voices.get(voiceId, { api_version: 'v1beta' });
    return {
      id: v.id || voiceId,
      displayName: v.display_name || voiceId,
      type: String(v.type || 'custom'),
      description: v.description,
      accent: v.accent,
      gender: v.gender,
      persona: v.persona,
      pitch: v.pitch,
      model: v.model,
      expireTime: v.expire_time,
    };
  } catch (err: unknown) {
    throw classifyVoicesApiError(err, 'Fetching custom voice details');
  }
}

export async function deleteProviderCustomVoice(voiceId: string): Promise<{ deleted: boolean }> {
  const ai = createVoicesClient();
  try {
    await ai.voices.delete(voiceId, { api_version: 'v1beta' });
    return { deleted: true };
  } catch (err: unknown) {
    throw classifyVoicesApiError(err, 'Deleting custom voice from provider');
  }
}
