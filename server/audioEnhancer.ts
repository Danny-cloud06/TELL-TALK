import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const FFMPEG_BIN = '/usr/bin/ffmpeg';
const FFPROBE_BIN = '/usr/bin/ffprobe';
const MAX_UPLOAD_BYTES = 30 * 1024 * 1024; // 30 MB decoded binary limit

export interface NoiseReductionConfig {
  enabled: boolean;
  strength: number; // 0 to 100
  removeHum: boolean;
}

export interface SilenceRemovalConfig {
  enabled: boolean;
  thresholdDb: number; // -55 to -20
  minDurationSec: number; // 0.25 to 2.5
  retainPaddingSec: number; // 0.05 to 0.5
}

export interface EqualizerConfig {
  enabled: boolean;
  presetId: string;
  lowDb: number; // -12 to +12 (100 Hz)
  lowMidDb: number; // -12 to +12 (320 Hz)
  midDb: number; // -12 to +12 (1100 Hz)
  highMidDb: number; // -12 to +12 (3600 Hz)
  highDb: number; // -12 to +12 (8500 Hz)
}

export interface DeEsserConfig {
  enabled: boolean;
  intensity: number; // 0 to 100
}

export interface CompressionConfig {
  enabled: boolean;
  mode: 'simple' | 'advanced';
  simpleAmount: number; // 0 to 100
  thresholdDb: number; // -36 to -6
  ratio: number; // 1.5 to 12
  attackMs: number; // 2 to 80
  releaseMs: number; // 40 to 600
  makeupDb: number; // 0 to 12
}

export interface LoudnessConfig {
  enabled: boolean;
  presetId: string;
  targetLufs: number; // -24 to -10
  truePeakDb: number; // -3.0 to -0.5
}

export interface AudioEnhancementConfig {
  noiseReduction: NoiseReductionConfig;
  silenceRemoval: SilenceRemovalConfig;
  eq: EqualizerConfig;
  deEsser: DeEsserConfig;
  compression: CompressionConfig;
  loudness: LoudnessConfig;
}

export type EnhancementStageKey =
  | 'noiseReduction'
  | 'silenceRemoval'
  | 'eq'
  | 'deEsser'
  | 'compression'
  | 'loudness'
  | 'all';

export interface AudioAnalysisMetrics {
  formatLabel: string;
  codec: string;
  sampleRateHz: number;
  channels: number;
  durationSec: number;
  byteSize: number;
  peakLevel: number; // 0..1
  rmsLevel: number; // 0..1
  clippingRatio: number; // 0..1
  integratedLufs: number | null;
  truePeakDbTp: number | null;
  loudnessRangeLu: number | null;
}

export interface AudioInspectResult {
  metrics: AudioAnalysisMetrics;
  peaks: number[];
  playableBase64: string;
  playableMimeType: string;
  convertedForPlayback: boolean;
}

export interface AudioEnhanceResult {
  wavBase64: string;
  mimeType: string;
  peaks: number[];
  beforeMetrics: AudioAnalysisMetrics;
  afterMetrics: AudioAnalysisMetrics;
  appliedStages: string[];
  processingTimeMs: number;
}

export type ExportFormatOption = 'wav-24k' | 'wav-48k' | 'mp3-128' | 'mp3-192' | 'mp3-320' | 'm4a-192';

export interface AudioExportResult {
  audioBase64: string;
  mimeType: string;
  extension: string;
  byteSize: number;
  formatLabel: string;
}

export class AudioEnhancerError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 400, code = 'AUDIO_ENHANCE_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const SUPPORTED_EXTENSIONS = new Set([
  '.wav',
  '.mp3',
  '.m4a',
  '.aac',
  '.flac',
  '.webm',
  '.ogg',
  '.opus',
  '.mp4',
]);

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function inferSafeExtension(mimeType?: string, fileName?: string): string {
  const ext = path.extname((fileName || '').trim().toLowerCase());
  if (SUPPORTED_EXTENSIONS.has(ext)) {
    return ext === '.mp4' ? '.m4a' : ext === '.opus' ? '.ogg' : ext;
  }
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('wav')) return '.wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3';
  if (mime.includes('m4a') || mime.includes('mp4')) return '.m4a';
  if (mime.includes('aac')) return '.aac';
  if (mime.includes('flac')) return '.flac';
  if (mime.includes('webm')) return '.webm';
  if (mime.includes('ogg')) return '.ogg';
  return '.bin';
}

function decodeAudioBase64(audioBase64: string): Buffer {
  const clean = audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!clean) {
    throw new AudioEnhancerError('Audio payload is empty.', 400, 'EMPTY_AUDIO');
  }
  const buf = Buffer.from(clean, 'base64');
  if (buf.length < 128) {
    throw new AudioEnhancerError('Audio file is too small or corrupted.', 400, 'INVALID_AUDIO');
  }
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new AudioEnhancerError(
      'Audio file exceeds the 30 MB processing limit. Trim or compress the file first.',
      413,
      'AUDIO_TOO_LARGE'
    );
  }
  return buf;
}

function parseWavHeaderAndPcm(buf: Buffer): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcmData: Buffer;
} | null {
  if (
    buf.length < 44 ||
    buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buf.subarray(8, 12).toString('ascii') !== 'WAVE'
  ) {
    return null;
  }

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let audioFormat = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buf.readUInt32LE(offset + 4);
    const payloadOffset = offset + 8;

    if (chunkId === 'fmt ' && payloadOffset + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(payloadOffset);
      channels = buf.readUInt16LE(payloadOffset + 2) || 1;
      sampleRate = buf.readUInt32LE(payloadOffset + 4) || 24000;
      bitsPerSample = buf.readUInt16LE(payloadOffset + 14) || 16;
    } else if (chunkId === 'data') {
      dataOffset = payloadOffset;
      dataSize = Math.min(chunkSize, buf.length - payloadOffset);
      break;
    }

    offset = payloadOffset + chunkSize + (chunkSize % 2);
  }

  if (audioFormat !== 1 || dataOffset < 0 || dataSize <= 0) {
    return null;
  }

  return {
    sampleRate,
    channels,
    bitsPerSample,
    pcmData: buf.subarray(dataOffset, dataOffset + dataSize),
  };
}

function analyzePcmAndExtractPeaks(
  pcmData: Buffer,
  channels: number,
  bitsPerSample: number,
  barCount = 72
): {
  peakLevel: number;
  rmsLevel: number;
  clippingRatio: number;
  peaks: number[];
} {
  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const frameBytes = bytesPerSample * Math.max(1, channels);
  const totalFrames = Math.floor(pcmData.length / frameBytes);

  if (totalFrames === 0 || bitsPerSample !== 16) {
    return {
      peakLevel: 0,
      rmsLevel: 0,
      clippingRatio: 0,
      peaks: Array.from({ length: barCount }, () => 0.12),
    };
  }

  let globalPeak = 0;
  let sumSq = 0;
  let clippedSamples = 0;
  let totalChecked = 0;

  const framesPerBar = Math.max(1, Math.floor(totalFrames / barCount));
  const rawPeaks: number[] = [];

  for (let b = 0; b < barCount; b++) {
    const startFrame = b * framesPerBar;
    const endFrame = b === barCount - 1 ? totalFrames : Math.min(totalFrames, startFrame + framesPerBar);
    const stride = Math.max(1, Math.floor((endFrame - startFrame) / 64));
    let barPeak = 0;

    for (let f = startFrame; f < endFrame; f += stride) {
      let frameMax = 0;
      for (let ch = 0; ch < channels; ch++) {
        const idx = f * frameBytes + ch * 2;
        if (idx + 1 < pcmData.length) {
          const norm = Math.abs(pcmData.readInt16LE(idx)) / 32768;
          if (norm > frameMax) frameMax = norm;
          if (norm > globalPeak) globalPeak = norm;
          if (norm >= 0.992) clippedSamples++;
          sumSq += norm * norm;
          totalChecked++;
        }
      }
      if (frameMax > barPeak) barPeak = frameMax;
    }
    rawPeaks.push(barPeak);
  }

  const normMax = Math.max(0.05, ...rawPeaks);
  const peaks = rawPeaks.map((v) => {
    const scaled = Math.pow(v / normMax, 0.72);
    return Math.max(0.1, Math.min(1, Number(scaled.toFixed(3))));
  });

  const rms = totalChecked > 0 ? Math.sqrt(sumSq / totalChecked) : 0;

  return {
    peakLevel: Number(globalPeak.toFixed(4)),
    rmsLevel: Number(rms.toFixed(4)),
    clippingRatio: totalChecked > 0 ? Number((clippedSamples / totalChecked).toFixed(4)) : 0,
    peaks,
  };
}

async function probeAudioMetadata(filePath: string): Promise<{
  formatName: string;
  codec: string;
  sampleRateHz: number;
  channels: number;
  durationSec: number;
}> {
  const { stdout } = await execFileAsync(
    FFPROBE_BIN,
    [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'format=format_name,duration:stream=codec_name,sample_rate,channels',
      '-of',
      'json',
      filePath,
    ],
    { timeout: 15000 }
  );

  const parsed = JSON.parse(stdout) as {
    format?: { format_name?: string; duration?: string };
    streams?: Array<{ codec_name?: string; sample_rate?: string; channels?: number }>;
  };

  const stream = parsed.streams?.[0];
  if (!stream) {
    throw new AudioEnhancerError(
      'No readable audio stream was found in this file. Supported formats: WAV, MP3, M4A, AAC, FLAC, WebM, OGG.',
      400,
      'NO_AUDIO_STREAM'
    );
  }

  const durationSec = Number(parsed.format?.duration || 0);
  if (!Number.isFinite(durationSec) || durationSec <= 0.05) {
    throw new AudioEnhancerError('Audio file has zero duration or appears empty.', 400, 'ZERO_DURATION');
  }
  if (durationSec > 1800) {
    throw new AudioEnhancerError(
      'Audio exceeds the 30-minute maximum processing length.',
      400,
      'AUDIO_TOO_LONG'
    );
  }

  return {
    formatName: (parsed.format?.format_name || 'audio').split(',')[0].toUpperCase(),
    codec: stream.codec_name || 'unknown',
    sampleRateHz: Number(stream.sample_rate || 24000) || 24000,
    channels: Number(stream.channels || 1) || 1,
    durationSec: Number(durationSec.toFixed(2)),
  };
}

async function measureLoudnessEbuR128(filePath: string): Promise<{
  integratedLufs: number | null;
  truePeakDbTp: number | null;
  loudnessRangeLu: number | null;
}> {
  try {
    const { stderr } = await execFileAsync(
      FFMPEG_BIN,
      [
        '-hide_banner',
        '-i',
        filePath,
        '-af',
        'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json',
        '-f',
        'null',
        '-',
      ],
      { timeout: 25000 }
    );

    const jsonMatch = stderr.match(/\{[\s\S]*"input_i"[\s\S]*\}/);
    if (!jsonMatch) {
      return { integratedLufs: null, truePeakDbTp: null, loudnessRangeLu: null };
    }

    const stats = JSON.parse(jsonMatch[0]) as {
      input_i?: string;
      input_tp?: string;
      input_lra?: string;
    };

    const lufs = Number(stats.input_i);
    const tp = Number(stats.input_tp);
    const lra = Number(stats.input_lra);

    return {
      integratedLufs: Number.isFinite(lufs) && lufs > -90 ? Number(lufs.toFixed(1)) : null,
      truePeakDbTp: Number.isFinite(tp) && tp > -90 ? Number(tp.toFixed(1)) : null,
      loudnessRangeLu: Number.isFinite(lra) ? Number(lra.toFixed(1)) : null,
    };
  } catch {
    return { integratedLufs: null, truePeakDbTp: null, loudnessRangeLu: null };
  }
}

export async function getAudioEngineCapabilities(): Promise<{
  available: boolean;
  ffmpegVersion: string;
  supportedInputs: string[];
  supportedExports: Array<{ id: ExportFormatOption; label: string; mimeType: string }>;
  filters: string[];
}> {
  try {
    const { stdout } = await execFileAsync(FFMPEG_BIN, ['-version'], { timeout: 5000 });
    const firstLine = stdout.split('\n')[0] || 'FFmpeg';
    return {
      available: true,
      ffmpegVersion: firstLine.trim(),
      supportedInputs: ['WAV', 'MP3', 'M4A', 'AAC', 'FLAC', 'WebM', 'OGG'],
      supportedExports: [
        { id: 'wav-24k', label: 'WAV · 24 kHz Voice Standard', mimeType: 'audio/wav' },
        { id: 'wav-48k', label: 'WAV · 48 kHz Studio Master', mimeType: 'audio/wav' },
        { id: 'mp3-192', label: 'MP3 · 192 kbps Balanced', mimeType: 'audio/mpeg' },
        { id: 'mp3-320', label: 'MP3 · 320 kbps High Quality', mimeType: 'audio/mpeg' },
        { id: 'mp3-128', label: 'MP3 · 128 kbps Low-Data Mobile', mimeType: 'audio/mpeg' },
        { id: 'm4a-192', label: 'M4A · 192 kbps AAC', mimeType: 'audio/mp4' },
      ],
      filters: ['highpass', 'afftdn', 'silenceremove', 'equalizer', 'deesser', 'acompressor', 'loudnorm', 'alimiter'],
    };
  } catch {
    return {
      available: false,
      ffmpegVersion: 'Unavailable',
      supportedInputs: [],
      supportedExports: [],
      filters: [],
    };
  }
}

export async function inspectAudioFile(options: {
  audioBase64: string;
  mimeType?: string;
  fileName?: string;
}): Promise<AudioInspectResult> {
  const inputBuffer = decodeAudioBase64(options.audioBase64);
  const ext = inferSafeExtension(options.mimeType, options.fileName);
  const jobId = crypto.randomUUID();
  const tmpDir = os.tmpdir();
  const inPath = path.join(tmpDir, `tt-insp-in-${jobId}${ext}`);
  const pcmWavPath = path.join(tmpDir, `tt-insp-pcm-${jobId}.wav`);

  try {
    await fs.writeFile(inPath, inputBuffer);
    const meta = await probeAudioMetadata(inPath);

    const isAlreadyPlayableWav =
      ext === '.wav' && Boolean(parseWavHeaderAndPcm(inputBuffer));
    const isBrowserNative =
      isAlreadyPlayableWav || ext === '.mp3' || ext === '.m4a' || ext === '.ogg' || ext === '.webm';

    // Always generate/read 16-bit PCM WAV for exact waveform peaks and metrics
    let wavBufForAnalysis: Buffer;
    if (isAlreadyPlayableWav) {
      wavBufForAnalysis = inputBuffer;
    } else {
      await execFileAsync(
        FFMPEG_BIN,
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          inPath,
          '-vn',
          '-ar',
          String(clamp(meta.sampleRateHz, 16000, 48000)),
          '-ac',
          String(clamp(meta.channels, 1, 2)),
          '-c:a',
          'pcm_s16le',
          '-f',
          'wav',
          pcmWavPath,
        ],
        { timeout: 30000 }
      );
      wavBufForAnalysis = await fs.readFile(pcmWavPath);
    }

    const parsedWav = parseWavHeaderAndPcm(wavBufForAnalysis);
    if (!parsedWav) {
      throw new AudioEnhancerError('Unable to decode PCM waveform data from this audio file.', 400, 'DECODE_ERROR');
    }

    const pcmStats = analyzePcmAndExtractPeaks(
      parsedWav.pcmData,
      parsedWav.channels,
      parsedWav.bitsPerSample,
      72
    );
    const loudness = await measureLoudnessEbuR128(isAlreadyPlayableWav ? inPath : pcmWavPath);

    const playableBuf = isBrowserNative ? inputBuffer : wavBufForAnalysis;
    const playableMime = isBrowserNative
      ? options.mimeType ||
        (ext === '.mp3'
          ? 'audio/mpeg'
          : ext === '.m4a'
          ? 'audio/mp4'
          : ext === '.ogg'
          ? 'audio/ogg'
          : ext === '.webm'
          ? 'audio/webm'
          : 'audio/wav')
      : 'audio/wav';

    return {
      metrics: {
        formatLabel: meta.formatName,
        codec: meta.codec,
        sampleRateHz: meta.sampleRateHz,
        channels: meta.channels,
        durationSec: meta.durationSec,
        byteSize: inputBuffer.length,
        peakLevel: pcmStats.peakLevel,
        rmsLevel: pcmStats.rmsLevel,
        clippingRatio: pcmStats.clippingRatio,
        integratedLufs: loudness.integratedLufs,
        truePeakDbTp: loudness.truePeakDbTp,
        loudnessRangeLu: loudness.loudnessRangeLu,
      },
      peaks: pcmStats.peaks,
      playableBase64: playableBuf.toString('base64'),
      playableMimeType: playableMime,
      convertedForPlayback: !isBrowserNative,
    };
  } catch (err: unknown) {
    if (err instanceof AudioEnhancerError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new AudioEnhancerError(
      `Unsupported or unreadable audio file: ${msg.slice(0, 140)}`,
      400,
      'UNSUPPORTED_AUDIO'
    );
  } finally {
    await fs.unlink(inPath).catch(() => undefined);
    await fs.unlink(pcmWavPath).catch(() => undefined);
  }
}

const VALID_STAGES = new Set<EnhancementStageKey>([
  'all',
  'noiseReduction',
  'silenceRemoval',
  'eq',
  'deEsser',
  'compression',
  'loudness',
]);

function normalizeEnhancementConfig(raw: Partial<AudioEnhancementConfig> | undefined): AudioEnhancementConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const nr = (src.noiseReduction && typeof src.noiseReduction === 'object' ? src.noiseReduction : {}) as Partial<NoiseReductionConfig>;
  const sr = (src.silenceRemoval && typeof src.silenceRemoval === 'object' ? src.silenceRemoval : {}) as Partial<SilenceRemovalConfig>;
  const eq = (src.eq && typeof src.eq === 'object' ? src.eq : {}) as Partial<EqualizerConfig>;
  const de = (src.deEsser && typeof src.deEsser === 'object' ? src.deEsser : {}) as Partial<DeEsserConfig>;
  const comp = (src.compression && typeof src.compression === 'object' ? src.compression : {}) as Partial<CompressionConfig>;
  const loud = (src.loudness && typeof src.loudness === 'object' ? src.loudness : {}) as Partial<LoudnessConfig>;

  return {
    noiseReduction: {
      enabled: Boolean(nr.enabled),
      strength: Number(nr.strength ?? 35),
      removeHum: Boolean(nr.removeHum ?? true),
    },
    silenceRemoval: {
      enabled: Boolean(sr.enabled),
      thresholdDb: Number(sr.thresholdDb ?? -42),
      minDurationSec: Number(sr.minDurationSec ?? 0.6),
      retainPaddingSec: Number(sr.retainPaddingSec ?? 0.16),
    },
    eq: {
      enabled: Boolean(eq.enabled),
      presetId: String(eq.presetId || 'Custom').replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 32) || 'Custom',
      lowDb: Number(eq.lowDb ?? 0),
      lowMidDb: Number(eq.lowMidDb ?? 0),
      midDb: Number(eq.midDb ?? 0),
      highMidDb: Number(eq.highMidDb ?? 0),
      highDb: Number(eq.highDb ?? 0),
    },
    deEsser: {
      enabled: Boolean(de.enabled),
      intensity: Number(de.intensity ?? 40),
    },
    compression: {
      enabled: Boolean(comp.enabled),
      mode: comp.mode === 'advanced' ? 'advanced' : 'simple',
      simpleAmount: Number(comp.simpleAmount ?? 35),
      thresholdDb: Number(comp.thresholdDb ?? -18),
      ratio: Number(comp.ratio ?? 3),
      attackMs: Number(comp.attackMs ?? 15),
      releaseMs: Number(comp.releaseMs ?? 160),
      makeupDb: Number(comp.makeupDb ?? 2),
    },
    loudness: {
      enabled: Boolean(loud.enabled),
      presetId: String(loud.presetId || 'broadcast-16').replace(/[^a-zA-Z0-9 _-]/g, '').slice(0, 32) || 'broadcast-16',
      targetLufs: Number(loud.targetLufs ?? -16),
      truePeakDb: Number(loud.truePeakDb ?? -1.5),
    },
  };
}

function buildFilterGraph(
  config: AudioEnhancementConfig,
  stageOnly: EnhancementStageKey
): { filters: string[]; appliedStages: string[] } {
  const filters: string[] = [];
  const appliedStages: string[] = [];

  const shouldRun = (key: Exclude<EnhancementStageKey, 'all'>, enabled: boolean): boolean =>
    stageOnly === key || (stageOnly === 'all' && enabled);

  // 1. Noise Reduction (Gentle natural FFT denoise + optional sub-hum highpass)
  if (shouldRun('noiseReduction', config.noiseReduction.enabled)) {
    const strength = clamp(config.noiseReduction.strength, 0, 100);
    if (config.noiseReduction.removeHum) {
      filters.push('highpass=f=68');
    }
    if (strength > 0) {
      // Scale nr between 4 dB and 21 dB so voices stay clean without metallic ringing
      const nr = (4 + (strength / 100) * 17).toFixed(1);
      const nf = (-54 + (strength / 100) * 18).toFixed(1);
      filters.push(`afftdn=nr=${nr}:nf=${nf}:tn=1`);
    }
    appliedStages.push('Noise Reduction');
  }

  // 2. Silence Removal (Preserve pre/post speech breathing room)
  if (shouldRun('silenceRemoval', config.silenceRemoval.enabled)) {
    const thresholdDb = clamp(config.silenceRemoval.thresholdDb, -55, -20);
    const minDuration = clamp(config.silenceRemoval.minDurationSec, 0.25, 2.5);
    const padSec = clamp(config.silenceRemoval.retainPaddingSec, 0.05, 0.5);
    filters.push(
      `silenceremove=start_periods=1:start_duration=0.05:start_threshold=${thresholdDb}dB:start_silence=${padSec}:stop_periods=-1:stop_duration=${minDuration}:stop_threshold=${thresholdDb}dB:stop_silence=${padSec}:detection=rms`
    );
    appliedStages.push('Silence Trimming');
  }

  // 3. 5-Band Voice Equalizer
  if (shouldRun('eq', config.eq.enabled)) {
    const bands: Array<[number, number]> = [
      [100, clamp(config.eq.lowDb, -12, 12)],
      [320, clamp(config.eq.lowMidDb, -12, 12)],
      [1100, clamp(config.eq.midDb, -12, 12)],
      [3600, clamp(config.eq.highMidDb, -12, 12)],
      [8500, clamp(config.eq.highDb, -12, 12)],
    ];
    let eqAdded = false;
    for (const [freq, gain] of bands) {
      if (Math.abs(gain) >= 0.15) {
        filters.push(`equalizer=f=${freq}:t=q:width=1.15:g=${gain.toFixed(1)}`);
        eqAdded = true;
      }
    }
    if (eqAdded || stageOnly === 'eq') {
      appliedStages.push(`Equalizer (${config.eq.presetId || 'Custom'})`);
    }
  }

  // 4. De-essing
  if (shouldRun('deEsser', config.deEsser.enabled)) {
    const intensityNorm = clamp(config.deEsser.intensity, 5, 100) / 100;
    const iVal = (0.15 + intensityNorm * 0.7).toFixed(2);
    const mVal = (0.3 + intensityNorm * 0.35).toFixed(2);
    filters.push(`deesser=i=${iVal}:m=${mVal}:f=0.5:s=o`);
    appliedStages.push('De-essing');
  }

  // 5. Voice Compression
  if (shouldRun('compression', config.compression.enabled)) {
    let thresholdDb: number;
    let ratio: number;
    let attackMs: number;
    let releaseMs: number;
    let makeupDb: number;

    if (config.compression.mode === 'simple') {
      const amt = clamp(config.compression.simpleAmount, 0, 100) / 100;
      thresholdDb = -14 - amt * 12; // -14 dB to -26 dB
      ratio = 2 + amt * 3; // 2:1 to 5:1
      attackMs = 15;
      releaseMs = 160;
      makeupDb = amt * 4.5; // 0 to +4.5 dB
    } else {
      thresholdDb = clamp(config.compression.thresholdDb, -36, -6);
      ratio = clamp(config.compression.ratio, 1.5, 12);
      attackMs = clamp(config.compression.attackMs, 2, 80);
      releaseMs = clamp(config.compression.releaseMs, 40, 600);
      makeupDb = clamp(config.compression.makeupDb, 0, 12);
    }

    const thresholdLin = clamp(Math.pow(10, thresholdDb / 20), 0.001, 0.99).toFixed(4);
    const makeupLin = clamp(Math.pow(10, makeupDb / 20), 1, 8).toFixed(3);
    filters.push(
      `acompressor=threshold=${thresholdLin}:ratio=${ratio.toFixed(1)}:attack=${attackMs.toFixed(1)}:release=${releaseMs.toFixed(1)}:makeup=${makeupLin}:detection=rms`
    );
    appliedStages.push('Compression');
  }

  // 6. Loudness Normalization + True Peak Headroom Safety
  if (shouldRun('loudness', config.loudness.enabled)) {
    const targetI = clamp(config.loudness.targetLufs, -24, -10).toFixed(1);
    const targetTp = clamp(config.loudness.truePeakDb, -3.0, -0.5).toFixed(1);
    filters.push(`loudnorm=I=${targetI}:TP=${targetTp}:LRA=11`);
    appliedStages.push(`Loudness (${targetI} LUFS)`);
  } else if (filters.length > 0) {
    // Always protect headroom against clipping even when loudnorm is off
    filters.push('alimiter=limit=0.95:attack=5:release=50');
  }

  return { filters, appliedStages };
}

export async function enhanceAudio(options: {
  audioBase64: string;
  mimeType?: string;
  fileName?: string;
  config: AudioEnhancementConfig;
  stageOnly?: EnhancementStageKey;
}): Promise<AudioEnhanceResult> {
  const startedAt = Date.now();
  const inputBuffer = decodeAudioBase64(options.audioBase64);
  const ext = inferSafeExtension(options.mimeType, options.fileName);
  const stageOnly = options.stageOnly || 'all';
  if (!VALID_STAGES.has(stageOnly)) {
    throw new AudioEnhancerError('Unsupported enhancement stage.', 400, 'INVALID_STAGE');
  }

  const safeConfig = normalizeEnhancementConfig(options.config);
  const { filters, appliedStages } = buildFilterGraph(safeConfig, stageOnly);
  if (filters.length === 0) {
    throw new AudioEnhancerError(
      'Enable at least one audio enhancement stage or adjust an EQ band before processing.',
      400,
      'NO_STAGES_ENABLED'
    );
  }

  const jobId = crypto.randomUUID();
  const tmpDir = os.tmpdir();
  const inPath = path.join(tmpDir, `tt-enh-in-${jobId}${ext}`);
  const preWavPath = path.join(tmpDir, `tt-enh-pre-${jobId}.wav`);
  const outWavPath = path.join(tmpDir, `tt-enh-out-${jobId}.wav`);

  try {
    await fs.writeFile(inPath, inputBuffer);
    const inMeta = await probeAudioMetadata(inPath);
    const targetSr = clamp(inMeta.sampleRateHz, 24000, 48000);
    const targetCh = clamp(inMeta.channels, 1, 2);

    // Measure input baseline accurately
    let beforeWavBuf: Buffer;
    if (ext === '.wav' && parseWavHeaderAndPcm(inputBuffer)) {
      beforeWavBuf = inputBuffer;
      await fs.copyFile(inPath, preWavPath);
    } else {
      await execFileAsync(
        FFMPEG_BIN,
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          inPath,
          '-vn',
          '-ar',
          String(targetSr),
          '-ac',
          String(targetCh),
          '-c:a',
          'pcm_s16le',
          '-f',
          'wav',
          preWavPath,
        ],
        { timeout: 30000 }
      );
      beforeWavBuf = await fs.readFile(preWavPath);
    }

    const beforeParsed = parseWavHeaderAndPcm(beforeWavBuf);
    if (!beforeParsed) {
      throw new AudioEnhancerError('Unable to decode source audio into 16-bit PCM.', 400, 'DECODE_FAILED');
    }
    const beforePcmStats = analyzePcmAndExtractPeaks(
      beforeParsed.pcmData,
      beforeParsed.channels,
      beforeParsed.bitsPerSample,
      72
    );
    const beforeLoudness = await measureLoudnessEbuR128(preWavPath);

    // Execute real FFmpeg processing chain
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        preWavPath,
        '-af',
        filters.join(','),
        '-ar',
        String(targetSr),
        '-ac',
        String(targetCh),
        '-c:a',
        'pcm_s16le',
        '-f',
        'wav',
        outWavPath,
      ],
      { timeout: 60000 }
    );

    const outMeta = await probeAudioMetadata(outWavPath);
    const outBuffer = await fs.readFile(outWavPath);
    const afterParsed = parseWavHeaderAndPcm(outBuffer);
    if (!afterParsed) {
      throw new AudioEnhancerError('Processed output failed WAV validation.', 500, 'OUTPUT_INVALID');
    }

    const afterPcmStats = analyzePcmAndExtractPeaks(
      afterParsed.pcmData,
      afterParsed.channels,
      afterParsed.bitsPerSample,
      72
    );
    const afterLoudness = await measureLoudnessEbuR128(outWavPath);

    return {
      wavBase64: outBuffer.toString('base64'),
      mimeType: 'audio/wav',
      peaks: afterPcmStats.peaks,
      beforeMetrics: {
        formatLabel: inMeta.formatName,
        codec: inMeta.codec,
        sampleRateHz: inMeta.sampleRateHz,
        channels: inMeta.channels,
        durationSec: inMeta.durationSec,
        byteSize: inputBuffer.length,
        peakLevel: beforePcmStats.peakLevel,
        rmsLevel: beforePcmStats.rmsLevel,
        clippingRatio: beforePcmStats.clippingRatio,
        integratedLufs: beforeLoudness.integratedLufs,
        truePeakDbTp: beforeLoudness.truePeakDbTp,
        loudnessRangeLu: beforeLoudness.loudnessRangeLu,
      },
      afterMetrics: {
        formatLabel: 'WAV',
        codec: 'pcm_s16le',
        sampleRateHz: outMeta.sampleRateHz,
        channels: outMeta.channels,
        durationSec: outMeta.durationSec,
        byteSize: outBuffer.length,
        peakLevel: afterPcmStats.peakLevel,
        rmsLevel: afterPcmStats.rmsLevel,
        clippingRatio: afterPcmStats.clippingRatio,
        integratedLufs: afterLoudness.integratedLufs,
        truePeakDbTp: afterLoudness.truePeakDbTp,
        loudnessRangeLu: afterLoudness.loudnessRangeLu,
      },
      appliedStages,
      processingTimeMs: Date.now() - startedAt,
    };
  } catch (err: unknown) {
    if (err instanceof AudioEnhancerError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new AudioEnhancerError(`Audio processing failed: ${msg.slice(0, 160)}`, 500, 'FFMPEG_FAILED');
  } finally {
    await fs.unlink(inPath).catch(() => undefined);
    await fs.unlink(preWavPath).catch(() => undefined);
    await fs.unlink(outWavPath).catch(() => undefined);
  }
}

export async function exportEnhancedAudio(options: {
  audioBase64: string;
  format: ExportFormatOption;
}): Promise<AudioExportResult> {
  const inputBuffer = decodeAudioBase64(options.audioBase64);
  const jobId = crypto.randomUUID();
  const tmpDir = os.tmpdir();
  const inPath = path.join(tmpDir, `tt-exp-in-${jobId}.wav`);

  const targetConfig: Record<
    ExportFormatOption,
    { ext: string; mimeType: string; args: string[]; label: string }
  > = {
    'wav-24k': {
      ext: 'wav',
      mimeType: 'audio/wav',
      args: ['-ar', '24000', '-c:a', 'pcm_s16le', '-f', 'wav'],
      label: 'WAV 24 kHz',
    },
    'wav-48k': {
      ext: 'wav',
      mimeType: 'audio/wav',
      args: ['-ar', '48000', '-c:a', 'pcm_s16le', '-f', 'wav'],
      label: 'WAV 48 kHz',
    },
    'mp3-128': {
      ext: 'mp3',
      mimeType: 'audio/mpeg',
      args: ['-c:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3'],
      label: 'MP3 128 kbps',
    },
    'mp3-192': {
      ext: 'mp3',
      mimeType: 'audio/mpeg',
      args: ['-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3'],
      label: 'MP3 192 kbps',
    },
    'mp3-320': {
      ext: 'mp3',
      mimeType: 'audio/mpeg',
      args: ['-c:a', 'libmp3lame', '-b:a', '320k', '-f', 'mp3'],
      label: 'MP3 320 kbps',
    },
    'm4a-192': {
      ext: 'm4a',
      mimeType: 'audio/mp4',
      args: ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-f', 'ipod'],
      label: 'M4A 192 kbps AAC',
    },
  };

  const chosen = targetConfig[options.format] || targetConfig['wav-24k'];
  const outPath = path.join(tmpDir, `tt-exp-out-${jobId}.${chosen.ext}`);

  try {
    await fs.writeFile(inPath, inputBuffer);
    await execFileAsync(
      FFMPEG_BIN,
      ['-y', '-hide_banner', '-loglevel', 'error', '-i', inPath, '-vn', ...chosen.args, outPath],
      { timeout: 45000 }
    );

    const outBuf = await fs.readFile(outPath);
    return {
      audioBase64: outBuf.toString('base64'),
      mimeType: chosen.mimeType,
      extension: chosen.ext,
      byteSize: outBuf.length,
      formatLabel: chosen.label,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new AudioEnhancerError(`Export conversion failed: ${msg.slice(0, 140)}`, 500, 'EXPORT_FAILED');
  } finally {
    await fs.unlink(inPath).catch(() => undefined);
    await fs.unlink(outPath).catch(() => undefined);
  }
}
