import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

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

export interface ProcessedAudioResult {
  wavBuffer: Buffer;
  wavBase64: string;
  report: AudioValidationReport;
}

const TARGET_SAMPLE_RATE = 24000;
const TARGET_CHANNELS = 1;
const TARGET_BITS = 16;
const MAX_REPLICATION_AUDIO_BYTES = 20 * 1024 * 1024;

function readAscii(buf: Buffer, offset: number, length: number): string {
  return buf.subarray(offset, offset + length).toString('ascii');
}

function parseWavPcm(buf: Buffer): {
  isWav: boolean;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcmData: Buffer;
} | null {
  if (buf.length < 44 || readAscii(buf, 0, 4) !== 'RIFF' || readAscii(buf, 8, 4) !== 'WAVE') {
    return null;
  }

  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let audioFormat = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = readAscii(buf, offset, 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const payloadOffset = offset + 8;

    if (chunkId === 'fmt ' && payloadOffset + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(payloadOffset);
      channels = buf.readUInt16LE(payloadOffset + 2);
      sampleRate = buf.readUInt32LE(payloadOffset + 4);
      bitsPerSample = buf.readUInt16LE(payloadOffset + 14);
    } else if (chunkId === 'data') {
      dataOffset = payloadOffset;
      dataSize = Math.min(chunkSize, buf.length - payloadOffset);
      break;
    }

    const padded = chunkSize + (chunkSize % 2);
    offset = payloadOffset + padded;
  }

  if (audioFormat !== 1 || dataOffset < 0 || dataSize <= 0) {
    return null;
  }

  return {
    isWav: true,
    sampleRate,
    channels,
    bitsPerSample,
    pcmData: buf.subarray(dataOffset, dataOffset + dataSize),
  };
}

function analyzePcm16(pcm: Buffer): {
  peakLevel: number;
  rmsLevel: number;
  clippingRatio: number;
} {
  const totalSamples = Math.floor(pcm.length / 2);
  if (totalSamples === 0) {
    return { peakLevel: 0, rmsLevel: 0, clippingRatio: 0 };
  }

  let peak = 0;
  let sumSquares = 0;
  let clippedCount = 0;

  for (let i = 0; i < totalSamples; i++) {
    const sample = pcm.readInt16LE(i * 2);
    const absNorm = Math.abs(sample) / 32768;
    if (absNorm > peak) peak = absNorm;
    if (absNorm >= 0.99) clippedCount++;
    sumSquares += absNorm * absNorm;
  }

  const rms = Math.sqrt(sumSquares / totalSamples);
  return {
    peakLevel: Number(peak.toFixed(4)),
    rmsLevel: Number(rms.toFixed(4)),
    clippingRatio: Number((clippedCount / totalSamples).toFixed(4)),
  };
}

function inferExtension(mimeType?: string, fileName?: string): string {
  const cleanName = (fileName || '').toLowerCase();
  const cleanMime = (mimeType || '').toLowerCase();
  if (cleanMime.includes('webm') || cleanName.endsWith('.webm')) return '.webm';
  if (cleanMime.includes('mp4') || cleanMime.includes('m4a') || cleanName.endsWith('.m4a') || cleanName.endsWith('.mp4')) return '.m4a';
  if (cleanMime.includes('mpeg') || cleanMime.includes('mp3') || cleanName.endsWith('.mp3')) return '.mp3';
  if (cleanMime.includes('ogg') || cleanName.endsWith('.ogg') || cleanName.endsWith('.opus')) return '.ogg';
  if (cleanMime.includes('aac') || cleanName.endsWith('.aac')) return '.aac';
  if (cleanMime.includes('flac') || cleanName.endsWith('.flac')) return '.flac';
  if (cleanMime.includes('wav') || cleanName.endsWith('.wav')) return '.wav';
  return '.bin';
}

function detectFormatLabel(buf: Buffer, mimeType?: string, fileName?: string): string {
  if (buf.length >= 12 && readAscii(buf, 0, 4) === 'RIFF' && readAscii(buf, 8, 4) === 'WAVE') {
    const parsed = parseWavPcm(buf);
    if (parsed) {
      return `WAV (${(parsed.sampleRate / 1000).toFixed(1)} kHz, ${parsed.channels}ch, ${parsed.bitsPerSample}-bit)`;
    }
    return 'WAV (compressed/non-PCM)';
  }
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return 'WebM / Matroska Audio';
  }
  if (buf.length >= 3 && (readAscii(buf, 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0))) {
    return 'MP3 Audio';
  }
  if (buf.length >= 8 && readAscii(buf, 4, 4) === 'ftyp') {
    return 'MP4 / M4A Audio';
  }
  if (buf.length >= 4 && readAscii(buf, 0, 4) === 'OggS') {
    return 'OGG / Opus Audio';
  }
  if (buf.length >= 4 && readAscii(buf, 0, 4) === 'fLaC') {
    return 'FLAC Audio';
  }
  return mimeType || (fileName ? path.extname(fileName) : 'Unknown Audio');
}

function sanitizeServerMessage(msg: string): string {
  return msg
    .replace(/\/tmp\/[^\s'"]+/g, '[temp-audio]')
    .replace(/Command failed:[^\n]*/gi, 'Audio decoder rejected input stream.')
    .slice(0, 140);
}

export async function validateAndConvertAudio(options: {
  audioBase64: string;
  mimeType?: string;
  fileName?: string;
  role: 'source' | 'consent';
}): Promise<ProcessedAudioResult> {
  const cleanBase64 = options.audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64) {
    throw new Error('Audio payload is empty.');
  }

  const estimatedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (estimatedBytes > MAX_REPLICATION_AUDIO_BYTES) {
    throw new Error('Audio clip exceeds the 20 MB maximum validation limit.');
  }

  const inputBuffer = Buffer.from(cleanBase64, 'base64');
  if (inputBuffer.length < 256) {
    throw new Error('Recording is empty or too small to contain valid audio.');
  }
  if (inputBuffer.length > MAX_REPLICATION_AUDIO_BYTES) {
    throw new Error('Audio clip exceeds the 20 MB maximum validation limit.');
  }

  const originalFormat = detectFormatLabel(inputBuffer, options.mimeType, options.fileName);
  const existingWav = parseWavPcm(inputBuffer);

  let wavBuffer: Buffer;
  let pcmData: Buffer;

  if (
    existingWav &&
    existingWav.sampleRate === TARGET_SAMPLE_RATE &&
    existingWav.channels === TARGET_CHANNELS &&
    existingWav.bitsPerSample === TARGET_BITS
  ) {
    wavBuffer = inputBuffer;
    pcmData = existingWav.pcmData;
  } else {
    // Convert via ffmpeg into strict 24 kHz mono 16-bit signed little-endian WAV
    const jobId = crypto.randomUUID();
    const ext = inferExtension(options.mimeType, options.fileName);
    const tmpDir = os.tmpdir();
    const inPath = path.join(tmpDir, `tt-in-${jobId}${ext}`);
    const outPath = path.join(tmpDir, `tt-out-${jobId}.wav`);

    try {
      await fs.writeFile(inPath, inputBuffer);
      await execFileAsync(
        '/usr/bin/ffmpeg',
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          inPath,
          '-vn',
          '-ar',
          String(TARGET_SAMPLE_RATE),
          '-ac',
          String(TARGET_CHANNELS),
          '-c:a',
          'pcm_s16le',
          '-f',
          'wav',
          outPath,
        ],
        { timeout: 30000 }
      );
      wavBuffer = await fs.readFile(outPath);
      const parsedOut = parseWavPcm(wavBuffer);
      if (!parsedOut) {
        throw new Error('Converted audio did not produce a valid 16-bit PCM WAV stream.');
      }
      pcmData = parsedOut.pcmData;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Unsupported or unreadable audio file (${originalFormat}). ${sanitizeServerMessage(msg)}`
      );
    } finally {
      await fs.unlink(inPath).catch(() => undefined);
      await fs.unlink(outPath).catch(() => undefined);
    }
  }

  const bytesPerSec = TARGET_SAMPLE_RATE * TARGET_CHANNELS * (TARGET_BITS / 8);
  const durationSec = Number((pcmData.length / bytesPerSec).toFixed(2));
  const stats = analyzePcm16(pcmData);

  const warnings: string[] = [];
  const errors: string[] = [];

  if (durationSec < 1) {
    errors.push('Recording is shorter than 1 second and appears empty.');
  }

  if (options.role === 'source') {
    if (durationSec < 10) {
      errors.push(
        `Source recording is ${durationSec}s. At least 10 seconds of clear speech is needed (around 30–60s recommended for natural replication).`
      );
    } else if (durationSec < 25) {
      warnings.push(
        `Source recording is ${durationSec}s. Google recommends around 30–60 seconds of continuous speech for optimal voice fidelity.`
      );
    } else if (durationSec > 120) {
      warnings.push(
        `Source recording is ${durationSec}s. Keeping reference recordings around 30–60 seconds reduces upload size and processing time.`
      );
    }
  } else {
    if (durationSec < 2) {
      errors.push(
        `Consent recording is ${durationSec}s. Read the complete English consent statement clearly aloud.`
      );
    }
  }

  if (stats.peakLevel < 0.015 || stats.rmsLevel < 0.002) {
    errors.push(
      'Audio volume is extremely low or silent. Speak closer to the microphone and verify microphone input.'
    );
  } else if (stats.rmsLevel < 0.012) {
    warnings.push('Recording level is quiet. Speaking slightly closer to the microphone may improve voice clarity.');
  }

  if (stats.clippingRatio > 0.02) {
    errors.push(
      `Severe audio clipping detected (${(stats.clippingRatio * 100).toFixed(1)}% of samples saturated). Reduce input gain or hold the phone slightly farther away.`
    );
  } else if (stats.clippingRatio > 0.005) {
    warnings.push('Minor peak clipping detected. Avoid speaking directly into the mic capsule.');
  }

  return {
    wavBuffer,
    wavBase64: wavBuffer.toString('base64'),
    report: {
      valid: errors.length === 0,
      originalFormat,
      convertedFormat: 'WAV (24 kHz, Mono, 16-bit LE PCM)',
      sampleRateHz: TARGET_SAMPLE_RATE,
      channels: TARGET_CHANNELS,
      bitsPerSample: TARGET_BITS,
      durationSec,
      byteSize: wavBuffer.length,
      peakLevel: stats.peakLevel,
      rmsLevel: stats.rmsLevel,
      clippingRatio: stats.clippingRatio,
      warnings,
      errors,
    },
  };
}
