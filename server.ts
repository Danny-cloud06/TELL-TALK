import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AudioEnhancerError,
  enhanceAudio,
  exportEnhancedAudio,
  getAudioEngineCapabilities,
  inspectAudioFile,
  type AudioEnhancementConfig,
  type EnhancementStageKey,
  type ExportFormatOption,
} from './server/audioEnhancer.ts';
import { validateAndConvertAudio } from './server/audioProcessor.ts';
import { speechProvider, SpeechProviderError } from './server/ttsProvider.ts';
import {
  deleteProviderCustomVoice,
  designCustomVoice,
  getProviderVoiceStatus,
  listProviderCustomVoices,
  replicatePersonalVoice,
  REQUIRED_ENGLISH_CONSENT_STATEMENT,
} from './server/voicesService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_CHUNK_CHARS = 2500;
const MAX_DIRECTION_CHARS = 400;

interface RateLimitBucket {
  timestamps: number[];
}

function createSlidingWindowRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  scope: string;
}) {
  const buckets = new Map<string, RateLimitBucket>();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const forwarded = req.headers['x-forwarded-for'];
    const rawIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${options.scope}:${rawIp}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      buckets.set(key, bucket);
    }

    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    // Occasional sweep to prevent unbounded map growth
    if (buckets.size > 2000) {
      for (const [k, b] of buckets.entries()) {
        if (b.timestamps.length === 0 || b.timestamps[b.timestamps.length - 1] <= cutoff) {
          buckets.delete(k);
        }
      }
    }

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('RateLimit-Limit', String(options.maxRequests));
      res.setHeader('RateLimit-Remaining', '0');
      res.status(429).json({
        error: `Too many requests to ${options.scope}. Wait ${retryAfterSec}s before retrying.`,
        code: 'RATE_LIMITED',
        retryAfterSec,
      });
      return;
    }

    bucket.timestamps.push(now);
    res.setHeader('RateLimit-Limit', String(options.maxRequests));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, options.maxRequests - bucket.timestamps.length)));
    next();
  };
}

async function createServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security headers compatible with AI Studio iframe embedding & PWA media playback
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });

  const apiGeneralLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 90,
    scope: 'studio API',
  });
  const ttsAndVoiceLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 35,
    scope: 'speech & voice synthesis',
  });
  const audioDspLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 45,
    scope: 'audio processing',
  });

  app.use('/api', apiGeneralLimiter);
  app.use('/api/tts', ttsAndVoiceLimiter);
  app.use('/api/voices/design', ttsAndVoiceLimiter);
  app.use('/api/voices/replicate', ttsAndVoiceLimiter);
  app.use('/api/voices/preview', ttsAndVoiceLimiter);
  app.use('/api/audio', audioDspLimiter);

  const standardJson = express.json({ limit: '64kb' });
  const audioUploadJson = express.json({ limit: '25mb' });
  const audioEnhanceJson = express.json({ limit: '45mb' });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'tell-talk-studio',
      version: '5.0.0',
      provider: speechProvider.id,
      configured: speechProvider.isConfigured(),
    });
  });

  app.get('/api/voices', (_req, res) => {
    res.json({
      provider: {
        id: speechProvider.id,
        name: speechProvider.name,
        configured: speechProvider.isConfigured(),
      },
      models: speechProvider.getModels(),
      voices: speechProvider.getVoices(),
      requiredEnglishConsentStatement: REQUIRED_ENGLISH_CONSENT_STATEMENT,
    });
  });

  // M1 + M2 TTS Synthesis (supports both preset speakers and custom voice IDs)
  app.post('/api/tts/generate', standardJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      const voiceId = typeof body.voiceId === 'string' ? body.voiceId.trim() : '';
      const direction = typeof body.direction === 'string' ? body.direction.trim() : '';
      const modelId = typeof body.modelId === 'string' ? body.modelId.trim() : undefined;

      if (!text) {
        res.status(400).json({ error: 'Script chunk text is required.', code: 'EMPTY_TEXT' });
        return;
      }
      if (text.length > MAX_CHUNK_CHARS) {
        res.status(400).json({
          error: `Chunk exceeds ${MAX_CHUNK_CHARS} character safety limit (${text.length} chars).`,
          code: 'CHUNK_TOO_LARGE',
        });
        return;
      }
      if (!voiceId) {
        res.status(400).json({ error: 'Voice speaker selection is required.', code: 'MISSING_VOICE' });
        return;
      }
      if (direction.length > MAX_DIRECTION_CHARS) {
        res.status(400).json({
          error: `Voice direction exceeds ${MAX_DIRECTION_CHARS} characters.`,
          code: 'DIRECTION_TOO_LARGE',
        });
        return;
      }

      const result = await speechProvider.synthesize({
        text,
        voiceId,
        direction,
        modelId,
      });

      res.json(result);
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        error: 'Unexpected server error during speech synthesis.',
        code: 'INTERNAL_ERROR',
      });
    }
  });

  // M1 Preset Voice Preview
  app.post('/api/tts/preview', standardJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const voiceId = typeof body.voiceId === 'string' ? body.voiceId.trim() : '';
      const direction =
        typeof body.direction === 'string' ? body.direction.trim().slice(0, MAX_DIRECTION_CHARS) : '';
      const modelId = typeof body.modelId === 'string' ? body.modelId.trim() : undefined;

      const voice = speechProvider.getVoices().find((v) => v.id === voiceId);
      if (!voice) {
        res.status(400).json({ error: 'Unknown speaker voice requested.', code: 'INVALID_VOICE' });
        return;
      }

      const result = await speechProvider.synthesize({
        text: voice.previewLine,
        voiceId: voice.id,
        direction: direction || 'Natural, clear studio delivery.',
        modelId,
      });

      res.json(result);
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        error: 'Unexpected server error generating voice preview.',
        code: 'INTERNAL_ERROR',
      });
    }
  });

  // M2: List Google-stored custom voices
  app.get('/api/voices/custom', async (_req, res) => {
    try {
      const customVoices = await listProviderCustomVoices();
      res.json({ voices: customVoices });
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to fetch custom voices.', code: 'INTERNAL_ERROR' });
    }
  });

  // M2: Get custom voice status from provider
  app.get('/api/voices/custom/:id', async (req, res) => {
    try {
      const voiceId = String(req.params.id || '').trim();
      if (!/^(voice|voicekey)_[A-Za-z0-9_-]{4,160}$/.test(voiceId)) {
        res.status(400).json({ error: 'Invalid provider voice identifier.', code: 'INVALID_VOICE_ID' });
        return;
      }
      const details = await getProviderVoiceStatus(voiceId);
      res.json(details);
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to retrieve custom voice.', code: 'INTERNAL_ERROR' });
    }
  });

  // M2: Delete custom stored voice from provider
  app.delete('/api/voices/custom/:id', async (req, res) => {
    try {
      const voiceId = String(req.params.id || '').trim();
      if (!/^voice_[A-Za-z0-9_-]{4,160}$/.test(voiceId)) {
        res.status(400).json({
          error: 'Only stored Google custom voices (voice_*) can be deleted from the provider.',
          code: 'INVALID_VOICE_ID',
        });
        return;
      }
      const result = await deleteProviderCustomVoice(voiceId);
      res.json(result);
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to delete custom voice.', code: 'INTERNAL_ERROR' });
    }
  });

  // M2 Feature A: Custom Voice Design (VOICE_TYPE_PROMPTED)
  app.post('/api/voices/design', standardJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const displayName = typeof body.displayName === 'string' ? body.displayName : '';
      const prompt = typeof body.prompt === 'string' ? body.prompt : '';
      const description = typeof body.description === 'string' ? body.description : undefined;
      const gender = typeof body.gender === 'string' ? body.gender : undefined;
      const accent = typeof body.accent === 'string' ? body.accent : undefined;
      const persona = typeof body.persona === 'string' ? body.persona : undefined;
      const pitch =
        body.pitch === 'low' || body.pitch === 'medium' || body.pitch === 'high'
          ? body.pitch
          : undefined;
      const baseVoice = typeof body.baseVoice === 'string' ? body.baseVoice : undefined;
      const languageCode = typeof body.languageCode === 'string' ? body.languageCode : undefined;
      const previewText = typeof body.previewText === 'string' ? body.previewText : undefined;

      if (prompt.length > 1500) {
        res.status(400).json({ error: 'Voice prompt exceeds 1500 character limit.', code: 'PROMPT_TOO_LONG' });
        return;
      }

      const result = await designCustomVoice({
        displayName,
        prompt,
        description,
        gender,
        accent,
        persona,
        pitch,
        baseVoice,
        languageCode,
        previewText,
      });

      res.json(result);
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unexpected error designing custom voice.', code: 'INTERNAL_ERROR' });
    }
  });

  // M2 Feature B Step 3: Audio Validation & Server Conversion to 24kHz Mono 16-bit LE WAV
  app.post('/api/audio/validate', audioUploadJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : undefined;
      const fileName = typeof body.fileName === 'string' ? body.fileName : undefined;
      const role = body.role === 'consent' ? 'consent' : 'source';

      if (!audioBase64) {
        res.status(400).json({ error: 'Audio recording data is required.', code: 'EMPTY_AUDIO' });
        return;
      }

      const processed = await validateAndConvertAudio({
        audioBase64,
        mimeType,
        fileName,
        role,
      });

      res.json({
        report: processed.report,
        convertedWavBase64: processed.wavBase64,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Audio validation failed.';
      res.status(400).json({ error: msg, code: 'AUDIO_VALIDATION_FAILED' });
    }
  });

  // M2 Feature B Step 5: Authorized Voice Replication (VOICE_TYPE_REPLICATED)
  app.post('/api/voices/replicate', audioUploadJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await replicatePersonalVoice({
        displayName: typeof body.displayName === 'string' ? body.displayName : '',
        description: typeof body.description === 'string' ? body.description : undefined,
        languageCode: typeof body.languageCode === 'string' ? body.languageCode : 'en-US',
        authorizationConfirmed: body.authorizationConfirmed === true,
        sourceAudioBase64: typeof body.sourceAudioBase64 === 'string' ? body.sourceAudioBase64 : '',
        sourceMimeType: typeof body.sourceMimeType === 'string' ? body.sourceMimeType : undefined,
        sourceFileName: typeof body.sourceFileName === 'string' ? body.sourceFileName : undefined,
        consentAudioBase64: typeof body.consentAudioBase64 === 'string' ? body.consentAudioBase64 : '',
        consentMimeType: typeof body.consentMimeType === 'string' ? body.consentMimeType : undefined,
        consentFileName: typeof body.consentFileName === 'string' ? body.consentFileName : undefined,
      });

      res.json(result);
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({
        error: 'Unexpected error during voice replication.',
        code: 'INTERNAL_ERROR',
      });
    }
  });

  // M2 Feature 7: Explicit Custom Voice Preview Generator
  app.post('/api/voices/preview', standardJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const voiceId = typeof body.voiceId === 'string' ? body.voiceId.trim() : '';
      const text =
        typeof body.text === 'string' && body.text.trim()
          ? body.text.trim().slice(0, 400)
          : 'Welcome to Tell Talk. This is a live preview of your custom voice profile.';
      const direction =
        typeof body.direction === 'string' ? body.direction.trim().slice(0, MAX_DIRECTION_CHARS) : '';
      const modelId = typeof body.modelId === 'string' ? body.modelId.trim() : 'gemini-3.8-flash-tts';

      if (!voiceId) {
        res.status(400).json({ error: 'Provider voice ID is required.', code: 'MISSING_VOICE' });
        return;
      }

      const result = await speechProvider.synthesize({
        text,
        voiceId,
        direction,
        modelId,
      });

      res.json(result);
    } catch (err: unknown) {
      if (err instanceof SpeechProviderError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to generate custom voice preview.', code: 'INTERNAL_ERROR' });
    }
  });

  // M3 Audio Lab: Engine Capabilities
  app.get('/api/audio/capabilities', async (_req, res) => {
    const caps = await getAudioEngineCapabilities();
    res.json(caps);
  });

  // M3 Audio Lab: Inspect uploaded or imported audio (metrics, LUFS, true waveform peaks)
  app.post('/api/audio/inspect', audioEnhanceJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : undefined;
      const fileName = typeof body.fileName === 'string' ? body.fileName : undefined;

      const result = await inspectAudioFile({ audioBase64, mimeType, fileName });
      res.json(result);
    } catch (err: unknown) {
      if (err instanceof AudioEnhancerError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unexpected error inspecting audio file.', code: 'INSPECT_FAILED' });
    }
  });

  // M3 Audio Lab: Process audio through FFmpeg signal pipeline (single stage preview or full polish)
  app.post('/api/audio/enhance', audioEnhanceJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : undefined;
      const fileName = typeof body.fileName === 'string' ? body.fileName : undefined;
      const config = body.config as AudioEnhancementConfig | undefined;
      const stageOnly = (typeof body.stageOnly === 'string' ? body.stageOnly : 'all') as EnhancementStageKey;

      if (!config || typeof config !== 'object') {
        res.status(400).json({ error: 'Enhancement configuration is required.', code: 'INVALID_CONFIG' });
        return;
      }

      const result = await enhanceAudio({
        audioBase64,
        mimeType,
        fileName,
        config,
        stageOnly,
      });
      res.json(result);
    } catch (err: unknown) {
      if (err instanceof AudioEnhancerError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unexpected error during audio processing.', code: 'ENHANCE_FAILED' });
    }
  });

  // M3 Audio Lab: Export processed audio as WAV (24k/48k), MP3 (128/192/320k), or M4A (192k AAC)
  app.post('/api/audio/export', audioEnhanceJson, async (req, res) => {
    try {
      const body = req.body ?? {};
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64 : '';
      const format = (typeof body.format === 'string' ? body.format : 'wav-24k') as ExportFormatOption;

      const result = await exportEnhancedAudio({ audioBase64, format });
      res.json(result);
    } catch (err: unknown) {
      if (err instanceof AudioEnhancerError) {
        res.status(err.statusCode).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unexpected error exporting audio.', code: 'EXPORT_FAILED' });
    }
  });

  // Structured JSON error handler for malformed JSON or oversized payloads on /api/*
  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (!err) {
        next();
        return;
      }
      const typedErr = err as { type?: string; status?: number };
      if (typedErr.type === 'entity.too.large' || typedErr.status === 413) {
        res.status(413).json({
          error: 'Request payload exceeds the maximum upload limit.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }
      if (err instanceof SyntaxError && (typedErr.status === 400 || 'body' in err)) {
        res.status(400).json({
          error: 'Malformed JSON request body.',
          code: 'INVALID_JSON',
        });
        return;
      }
      res.status(500).json({
        error: 'Unexpected server error.',
        code: 'INTERNAL_ERROR',
      });
    }
  );

  if (!isProd) {
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {
  close() { this.remove(); }
}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`TELL TALK Studio v5.0.0 listening on http://0.0.0.0:${port}`);
  });
}

createServer();
