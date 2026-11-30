export interface ParsedWavInfo {
  isWav: boolean;
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmBytes: Uint8Array;
  durationSec: number;
}

const DEFAULT_SAMPLE_RATE = 24000;
const DEFAULT_CHANNELS = 1;
const DEFAULT_BITS_PER_SAMPLE = 16;

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').trim();
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i] ?? 0);
  }
  return out;
}

/**
 * Inspects decoded audio bytes. If the payload is already a RIFF/WAVE file,
 * parses the `fmt ` and `data` chunks accurately. If the payload is raw PCM
 * (LINEAR16 / L16), treats it as 24kHz mono 16-bit signed LE PCM.
 */
export function parseAudioPayload(bytes: Uint8Array, fallbackSampleRate = DEFAULT_SAMPLE_RATE): ParsedWavInfo {
  if (bytes.length >= 44 && readAscii(bytes, 0, 4) === 'RIFF' && readAscii(bytes, 8, 4) === 'WAVE') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let sampleRate = fallbackSampleRate;
    let numChannels = DEFAULT_CHANNELS;
    let bitsPerSample = DEFAULT_BITS_PER_SAMPLE;
    let dataStart = 44;
    let dataLength = bytes.length - 44;

    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const chunkId = readAscii(bytes, offset, 4);
      const chunkSize = view.getUint32(offset + 4, true);
      const payloadOffset = offset + 8;

      if (chunkId === 'fmt ' && payloadOffset + 16 <= bytes.length) {
        numChannels = view.getUint16(payloadOffset + 2, true) || DEFAULT_CHANNELS;
        sampleRate = view.getUint32(payloadOffset + 4, true) || fallbackSampleRate;
        bitsPerSample = view.getUint16(payloadOffset + 14, true) || DEFAULT_BITS_PER_SAMPLE;
      } else if (chunkId === 'data') {
        dataStart = payloadOffset;
        dataLength = Math.min(chunkSize, bytes.length - payloadOffset);
        break;
      }

      const paddedSize = chunkSize + (chunkSize % 2);
      offset = payloadOffset + paddedSize;
    }

    const pcmBytes = bytes.slice(dataStart, dataStart + dataLength);
    const bytesPerSec = sampleRate * numChannels * (bitsPerSample / 8);
    const durationSec = bytesPerSec > 0 ? pcmBytes.length / bytesPerSec : 0;

    return {
      isWav: true,
      sampleRate,
      numChannels,
      bitsPerSample,
      pcmBytes,
      durationSec,
    };
  }

  // Raw PCM (LINEAR16 / L16)
  const bytesPerSec = fallbackSampleRate * DEFAULT_CHANNELS * (DEFAULT_BITS_PER_SAMPLE / 8);
  return {
    isWav: false,
    sampleRate: fallbackSampleRate,
    numChannels: DEFAULT_CHANNELS,
    bitsPerSample: DEFAULT_BITS_PER_SAMPLE,
    pcmBytes: bytes,
    durationSec: bytesPerSec > 0 ? bytes.length / bytesPerSec : 0,
  };
}

/**
 * Builds a valid 44-byte RIFF/WAVE header around raw PCM bytes.
 */
export function buildWavBuffer(
  pcmBytes: Uint8Array,
  sampleRate = DEFAULT_SAMPLE_RATE,
  numChannels = DEFAULT_CHANNELS,
  bitsPerSample = DEFAULT_BITS_PER_SAMPLE
): Uint8Array {
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = pcmBytes.length;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  // RIFF header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');

  // fmt subchunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  // data subchunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const out = new Uint8Array(buffer);
  out.set(pcmBytes, 44);
  return out;
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Merges one or more base64 audio chunks (WAV or raw PCM) in exact order into
 * a single valid WAV Blob, computing real duration and real amplitude peaks.
 */
export function mergeAudioChunksToWav(
  chunksBase64: string[],
  peakCount = 72
): {
  blob: Blob;
  durationSec: number;
  sampleRateHz: number;
  peaks: number[];
} {
  if (chunksBase64.length === 0) {
    throw new Error('Cannot merge empty audio chunk list.');
  }

  const parsedChunks = chunksBase64.map((b64) => parseAudioPayload(base64ToUint8Array(b64)));
  const first = parsedChunks[0];
  const sampleRate = first.sampleRate;
  const numChannels = first.numChannels;
  const bitsPerSample = first.bitsPerSample;

  const totalPcmLength = parsedChunks.reduce((sum, c) => sum + c.pcmBytes.length, 0);
  const mergedPcm = new Uint8Array(totalPcmLength);
  let cursor = 0;
  for (const chunk of parsedChunks) {
    mergedPcm.set(chunk.pcmBytes, cursor);
    cursor += chunk.pcmBytes.length;
  }

  const wavBytes = buildWavBuffer(mergedPcm, sampleRate, numChannels, bitsPerSample);
  const blob = new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
  const bytesPerSec = sampleRate * numChannels * (bitsPerSample / 8);
  const durationSec = bytesPerSec > 0 ? totalPcmLength / bytesPerSec : 0;
  const peaks = extractPcmPeaks(mergedPcm, bitsPerSample, peakCount);

  return {
    blob,
    durationSec,
    sampleRateHz: sampleRate,
    peaks,
  };
}

/**
 * Extracts normalized amplitude envelope peaks directly from the 16-bit PCM bytes
 * so the waveform visualization reflects the true speech signal.
 */
export function extractPcmPeaks(pcmBytes: Uint8Array, bitsPerSample = 16, barCount = 72): number[] {
  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const totalSamples = Math.floor(pcmBytes.length / bytesPerSample);
  if (totalSamples === 0) {
    return Array.from({ length: barCount }, () => 0.12);
  }

  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
  const samplesPerBar = Math.max(1, Math.floor(totalSamples / barCount));
  const rawPeaks: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const startSample = i * samplesPerBar;
    const endSample = Math.min(totalSamples, startSample + samplesPerBar);
    // Stride to stay lightweight on mobile CPUs (Helio G85)
    const stride = Math.max(1, Math.floor((endSample - startSample) / 64));
    let maxAmp = 0;

    for (let s = startSample; s < endSample; s += stride) {
      const byteIdx = s * bytesPerSample;
      if (byteIdx + 1 < pcmBytes.length && bitsPerSample === 16) {
        const val = Math.abs(view.getInt16(byteIdx, true)) / 32768;
        if (val > maxAmp) maxAmp = val;
      }
    }
    rawPeaks.push(maxAmp);
  }

  const globalMax = Math.max(0.05, ...rawPeaks);
  return rawPeaks.map((v) => {
    const normalized = Math.pow(v / globalMax, 0.72);
    return Math.max(0.1, Math.min(1, Number(normalized.toFixed(3))));
  });
}

export function buildDownloadFilename(title: string, extension = 'wav'): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const cleanExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'wav';
  return `${slug || 'tell-talk-narration'}.${cleanExt}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
